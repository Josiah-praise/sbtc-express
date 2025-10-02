import crypto from "crypto";
import { WebhookLogModel } from "../models/WebhookLog";
import { WebhookEvent, Payment } from "../types";

export interface WebhookSignature {
  timestamp: number;
  signatures: string[];
}

export enum WebhookEventType {
  // Payment events
  PAYMENT_CREATED = "payment.created",
  PAYMENT_DETECTED = "payment.detected",
  PAYMENT_CONFIRMED = "payment.confirmed",
  PAYMENT_FAILED = "payment.failed",
  PAYMENT_EXPIRED = "payment.expired",

  // Payment Link events
  PAYMENT_LINK_CREATED = "payment_link.created",
  PAYMENT_LINK_UPDATED = "payment_link.updated",
  PAYMENT_LINK_DELETED = "payment_link.deleted",
}

export class WebhookService {
  private webhookLogModel = new WebhookLogModel();
  private readonly WEBHOOK_TOLERANCE = 300; // 5 minutes in seconds
  private readonly MAX_RETRY_ATTEMPTS = 5;
  // Exponential backoff: 1min, 5min, 15min, 1hr, 2hr
  private readonly retryDelays = [60, 300, 900, 3600, 7200];

  /**
   * Generate webhook signature following Stripe's format
   * Format: "t=timestamp,v1=signature"
   */
  private generateSignature(
    payload: string,
    secret: string,
    timestamp?: number
  ): string {
    const ts = timestamp || Math.floor(Date.now() / 1000);
    const signedPayload = `${ts}.${payload}`;

    const signature = crypto
      .createHmac("sha256", secret)
      .update(signedPayload, "utf8")
      .digest("hex");

    return `t=${ts},v1=${signature}`;
  }

  /**
   * Verify webhook signature using timing-safe comparison
   */
  public static verifySignature(
    payload: string,
    signatureHeader: string,
    secret: string,
    tolerance: number = 300
  ): boolean {
    try {
      const details = WebhookService.parseSignatureHeader(signatureHeader);

      if (!details.timestamp || !details.signatures.length) {
        return false;
      }

      // Check timestamp tolerance to prevent replay attacks
      const now = Math.floor(Date.now() / 1000);
      if (tolerance > 0 && details.timestamp < now - tolerance) {
        console.warn(
          `Webhook timestamp too old. Current: ${now}, webhook: ${details.timestamp}`
        );
        return false;
      }

      // Construct the signed payload string
      const signedPayload = `${details.timestamp}.${payload}`;

      // Compute expected signature using HMAC-SHA256
      const expectedSignature = crypto
        .createHmac("sha256", secret)
        .update(signedPayload, "utf8")
        .digest("hex");

      // Verify at least one signature matches using timing-safe comparison
      return details.signatures.some((signature) =>
        crypto.timingSafeEqual(
          Buffer.from(expectedSignature, "hex"),
          Buffer.from(signature, "hex")
        )
      );
    } catch (error) {
      console.error("Webhook signature verification failed:", error);
      return false;
    }
  }

  /**
   * Parse Stripe-format webhook signature header
   * Format: "t=1234567890,v1=signature1,v1=signature2"
   */
  private static parseSignatureHeader(header: string): WebhookSignature {
    const items = header.split(",");
    let timestamp = 0;
    const signatures: string[] = [];

    for (const item of items) {
      const [key, value] = item.split("=", 2);

      if (key === "t") {
        timestamp = parseInt(value, 10);
      } else if (key === "v1") {
        signatures.push(value);
      }
    }

    return { timestamp, signatures };
  }

  async sendWebhook(
    merchantId: string,
    webhookUrl: string,
    webhookSecret: string,
    event: WebhookEvent,
    attempt: number = 1
  ): Promise<boolean> {
    try {
      const payload = JSON.stringify(event);
      const signature = this.generateSignature(payload, webhookSecret);

      const response = await fetch(webhookUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "sbtc-signature": signature,
          "sbtc-webhook-attempt": attempt.toString(),
          "sbtc-webhook-id": event.id,
          "User-Agent": "sBTC-Express/1.0",
        },
        body: payload,
        signal: AbortSignal.timeout(30000), // 30 second timeout
      });

      const responseBody = await response.text();
      const success = response.ok;

      // Log webhook attempt with comprehensive details
      await this.webhookLogModel.create({
        merchantId,
        paymentId: event.data.payment?.id || "unknown",
        url: webhookUrl,
        payload: event,
        responseStatus: response.status,
        responseBody,
        attempts: attempt,
        success,
      });

      // If failed and we have retries left, schedule retry with exponential backoff
      if (!success && attempt < this.MAX_RETRY_ATTEMPTS) {
        const delaySeconds = this.retryDelays[attempt - 1];
        console.log(
          `Webhook ${event.id} failed (attempt ${attempt}), retrying in ${delaySeconds}s`
        );

        setTimeout(() => {
          this.sendWebhook(
            merchantId,
            webhookUrl,
            webhookSecret,
            event,
            attempt + 1
          );
        }, delaySeconds * 1000);
      } else if (!success) {
        console.error(
          `Webhook ${event.id} failed permanently after ${attempt} attempts`
        );
      }

      return success;
    } catch (error) {
      console.error("Webhook delivery failed:", error);

      // Log failed webhook with error details
      await this.webhookLogModel.create({
        merchantId,
        paymentId: event.data.payment?.id || "unknown",
        url: webhookUrl,
        payload: event,
        responseStatus: 0,
        responseBody: error instanceof Error ? error.message : "Network error",
        attempts: attempt,
        success: false,
      });

      // Retry logic for network errors
      if (attempt < this.MAX_RETRY_ATTEMPTS) {
        const delaySeconds = this.retryDelays[attempt - 1];
        console.log(
          `Webhook ${event.id} network error (attempt ${attempt}), retrying in ${delaySeconds}s`
        );

        setTimeout(() => {
          this.sendWebhook(
            merchantId,
            webhookUrl,
            webhookSecret,
            event,
            attempt + 1
          );
        }, delaySeconds * 1000);
      }

      return false;
    }
  }

  async sendPaymentDetectedWebhook(
    merchantId: string,
    webhookUrl: string,
    webhookSecret: string,
    payment: Payment
  ): Promise<boolean> {
    const event: WebhookEvent = {
      id: `evt_${crypto.randomBytes(16).toString("hex")}`,
      type: WebhookEventType.PAYMENT_DETECTED,
      data: {
        payment: this.formatPaymentForWebhook(payment),
      },
      created: Math.floor(Date.now() / 1000),
    };

    return this.sendWebhook(merchantId, webhookUrl, webhookSecret, event);
  }

  async sendPaymentConfirmedWebhook(
    merchantId: string,
    webhookUrl: string,
    webhookSecret: string,
    payment: Payment
  ): Promise<boolean> {
    const event: WebhookEvent = {
      id: `evt_${crypto.randomBytes(16).toString("hex")}`,
      type: WebhookEventType.PAYMENT_CONFIRMED,
      data: {
        payment: this.formatPaymentForWebhook(payment),
      },
      created: Math.floor(Date.now() / 1000),
    };

    return this.sendWebhook(merchantId, webhookUrl, webhookSecret, event);
  }

  async sendPaymentFailedWebhook(
    merchantId: string,
    webhookUrl: string,
    webhookSecret: string,
    payment: Payment,
    failureReason?: string
  ): Promise<boolean> {
    const formattedPayment = this.formatPaymentForWebhook(payment);

    // Add failure reason to webhook data for better debugging
    const event: WebhookEvent = {
      id: `evt_${crypto.randomBytes(16).toString("hex")}`,
      type: WebhookEventType.PAYMENT_FAILED,
      data: {
        payment: {
          ...formattedPayment,
          failure_reason:
            failureReason ||
            (payment.received_amount &&
            payment.expected_amount &&
            payment.received_amount < payment.expected_amount
              ? `Underpayment: received ${payment.received_amount} sats, expected ${payment.expected_amount} sats`
              : "Payment expired or failed"),
        },
      },
      created: Math.floor(Date.now() / 1000),
    };

    return this.sendWebhook(merchantId, webhookUrl, webhookSecret, event);
  }

  async sendPaymentExpiredWebhook(
    merchantId: string,
    webhookUrl: string,
    webhookSecret: string,
    payment: Payment
  ): Promise<boolean> {
    const event: WebhookEvent = {
      id: `evt_${crypto.randomBytes(16).toString("hex")}`,
      type: WebhookEventType.PAYMENT_EXPIRED,
      data: {
        payment: this.formatPaymentForWebhook(payment),
      },
      created: Math.floor(Date.now() / 1000),
    };

    return this.sendWebhook(merchantId, webhookUrl, webhookSecret, event);
  }

  async sendPaymentCreatedWebhook(
    merchantId: string,
    webhookUrl: string,
    webhookSecret: string,
    payment: Payment
  ): Promise<boolean> {
    const event: WebhookEvent = {
      id: `evt_${crypto.randomBytes(16).toString("hex")}`,
      type: WebhookEventType.PAYMENT_CREATED,
      data: {
        payment: this.formatPaymentForWebhook(payment),
      },
      created: Math.floor(Date.now() / 1000),
    };

    return this.sendWebhook(merchantId, webhookUrl, webhookSecret, event);
  }

  /**
   * Enhanced retry mechanism for failed webhooks
   */
  async retryFailedWebhooks(maxAttempts: number = 5): Promise<void> {
    try {
      const failedWebhooks = await this.webhookLogModel.findFailedWebhooks(
        maxAttempts
      );

      console.log(`Found ${failedWebhooks.length} failed webhooks to retry`);

      for (const webhook of failedWebhooks) {
        const nextAttempt = webhook.attempts + 1;
        console.log(`Retrying webhook ${webhook.id} (attempt ${nextAttempt})`);

        try {
          const payloadString = JSON.stringify(webhook.payload);
          const signature = this.generateSignature(
            payloadString,
            "webhook-secret"
          ); // TODO: Get actual secret

          const response = await fetch(webhook.url, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "sbtc-signature": signature,
              "sbtc-webhook-attempt": nextAttempt.toString(),
              "sbtc-webhook-id": webhook.payload.id,
              "User-Agent": "sBTC-Express/1.0",
            },
            body: payloadString,
            signal: AbortSignal.timeout(30000),
          });

          const responseBody = await response.text();
          const success = response.ok;

          await this.webhookLogModel.updateResult(webhook.id, {
            responseStatus: response.status,
            responseBody,
            success,
            attempts: nextAttempt,
          });

          if (success) {
            console.log(
              `Webhook ${webhook.id} succeeded on retry attempt ${nextAttempt}`
            );
          } else {
            console.warn(
              `Webhook ${webhook.id} failed retry attempt ${nextAttempt}: ${response.status}`
            );
          }
        } catch (error) {
          console.error(`Webhook retry failed for ${webhook.id}:`, error);

          await this.webhookLogModel.updateResult(webhook.id, {
            responseStatus: 0,
            responseBody:
              error instanceof Error ? error.message : "Network error",
            success: false,
            attempts: nextAttempt,
          });
        }

        // Small delay between retries to avoid overwhelming endpoints
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    } catch (error) {
      console.error("Error retrying failed webhooks:", error);
    }
  }

  private formatPaymentForWebhook(payment: Payment) {
    return {
      id: payment.id,
      amount: payment.amount, // Backward compatibility
      expected_amount: payment.expected_amount || payment.amount,
      received_amount: payment.received_amount,
      currency: payment.currency,
      status: payment.status,
      description: payment.description,
      metadata: payment.metadata,
      payment_address: payment.payment_address,
      expires_at: payment.expires_at.toISOString(),
      confirmed_at: payment.confirmed_at?.toISOString(),
      created_at: payment.created_at.toISOString(),
      updated_at: payment.updated_at.toISOString(),
    };
  }
}
