import { PaymentModel } from "../models/Payment";
import { TransactionModel } from "../models/Transaction";
import { MerchantModel } from "../models/Merchant";
import { WebhookEndpointModel } from "../models/WebhookEndpoint";
import { SbtcService } from "./SbtcService";
import { WebhookService, WebhookEventType } from "./WebhookService";
import { BalanceService } from "./BalanceService";
import WebSocketService, { PaymentStatusUpdate } from "./WebSocketService";
import { PaymentStatus } from "../types";
import { formatSatoshis, formatPaymentAmount } from "../utils/formatting";

export class PaymentMonitoringService {
  private paymentModel = new PaymentModel();
  private transactionModel = new TransactionModel();
  private merchantModel = new MerchantModel();
  private webhookEndpointModel = new WebhookEndpointModel();
  private sbtcService = new SbtcService();
  private webhookService = new WebhookService();
  private balanceService = new BalanceService();
  private webSocketService = WebSocketService.getInstance();
  private isRunning = false;
  private intervalId: NodeJS.Timeout | null = null;

  // Start monitoring payments
  start(intervalMs: number = 30000): void {
    if (this.isRunning) {
      console.log("Payment monitoring is already running");
      return;
    }

    console.log("Starting payment monitoring service...");
    this.isRunning = true;

    // Run immediately
    this.monitorPayments();

    // Schedule regular monitoring
    this.intervalId = setInterval(() => {
      this.monitorPayments();
    }, intervalMs);
  }

  // Stop monitoring payments
  stop(): void {
    if (!this.isRunning) {
      console.log("Payment monitoring is not running");
      return;
    }

    console.log("Stopping payment monitoring service...");
    this.isRunning = false;

    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  // Monitor all pending payments
  private async monitorPayments(): Promise<void> {
    try {
      console.log("Checking for payment updates...");

      // Process expired payments
      await this.processExpiredPayments();

      // Monitor pending transactions (outgoing)
      await this.monitorPendingTransactions();

      // Monitor pending payments for incoming transactions
      await this.monitorPendingPayments();

      // Retry failed webhooks
      await this.webhookService.retryFailedWebhooks();

      console.log("Payment monitoring cycle completed");
    } catch (error) {
      console.error("Error during payment monitoring:", error);
    }
  }

  // Process expired payments
  private async processExpiredPayments(): Promise<void> {
    try {
      // Iterate through expired pending payments to trigger side-effects (broadcast + webhooks)
      const expiredPayments = await this.paymentModel.findExpiredPayments();
      if (expiredPayments.length > 0) {
        console.log(
          `Found ${expiredPayments.length} expired payments to finalize as failed`
        );
      }

      for (const payment of expiredPayments) {
        try {
          await this.handlePaymentExpired(payment.id);
        } catch (err) {
          console.error(`Error finalizing expired payment ${payment.id}:`, err);
        }
      }
    } catch (error) {
      console.error("Error processing expired payments:", error);
    }
  }

  // Monitor pending transactions for confirmations
  private async monitorPendingTransactions(): Promise<void> {
    try {
      const pendingTransactions =
        await this.transactionModel.findPendingTransactions();

      for (const transaction of pendingTransactions) {
        if (!transaction.txid) continue;

        try {
          const stacksTransaction = await this.sbtcService.getTransaction(
            transaction.txid
          );

          if (!stacksTransaction) {
            // Transaction not found yet, keep waiting
            continue;
          }

          const confirmations =
            await this.sbtcService.getTransactionConfirmations(
              transaction.txid
            );
          const isConfirmed = this.sbtcService.isTransactionConfirmed(
            stacksTransaction,
            1
          );

          // Update transaction status
          if (isConfirmed && transaction.status !== "confirmed") {
            await this.transactionModel.updateStatus(
              transaction.id,
              "confirmed",
              {
                confirmations,
                blockHeight: stacksTransaction.block_height,
              }
            );

            // Update payment status and send webhook
            await this.handlePaymentConfirmation(transaction.payment_id);
          } else if (
            stacksTransaction.tx_status === "abort_by_response" ||
            stacksTransaction.tx_status === "abort_by_post_condition"
          ) {
            // Transaction failed
            await this.transactionModel.updateStatus(transaction.id, "failed");
            await this.handlePaymentFailure(transaction.payment_id);
          } else if (confirmations > transaction.confirmations) {
            // Update confirmation count
            await this.transactionModel.updateStatus(
              transaction.id,
              transaction.status,
              {
                confirmations,
              }
            );
          }
        } catch (error) {
          console.error(
            `Error monitoring transaction ${transaction.txid}:`,
            error
          );
        }
      }
    } catch (error) {
      console.error("Error monitoring pending transactions:", error);
    }
  }

  // Handle payment confirmation
  private async handlePaymentConfirmation(paymentId: string): Promise<void> {
    try {
      // Check if payment is already confirmed to prevent double processing
      const existingPayment = await this.paymentModel.findById(paymentId);
      if (!existingPayment) {
        console.error(`Payment ${paymentId} not found for confirmation`);
        return;
      }

      if (existingPayment.status === "confirmed") {
        console.log(
          `Payment ${paymentId} already confirmed, skipping duplicate processing`
        );
        return;
      }

      const payment = await this.paymentModel.updateStatus(
        paymentId,
        "confirmed",
        new Date()
      );

      if (!payment) {
        console.error(`Payment ${paymentId} not found for confirmation`);
        return;
      }

      console.log(`Payment ${paymentId} confirmed`);

      // Broadcast WebSocket update for confirmed payment
      this.webSocketService.broadcastPaymentUpdate({
        paymentId: payment.id,
        status: "confirmed",
        amount: payment.amount,
        timestamp: Date.now(),
      });

      // Credit merchant balance when payment is confirmed
      try {
        // Use received_amount if available, fallback to amount for backward compatibility
        const amountToCredit = payment.received_amount || payment.amount;
        await this.balanceService.creditBalance(
          payment.merchant_id,
          amountToCredit,
          payment.id
        );

        if (
          payment.received_amount &&
          payment.received_amount > payment.amount
        ) {
          const overpayment = payment.received_amount - payment.amount;
          console.log(
            `Credited ${formatSatoshis(amountToCredit)} to merchant ${
              payment.merchant_id
            } balance (includes ${formatSatoshis(overpayment)} overpayment)`
          );
        } else {
          console.log(
            `Credited ${formatSatoshis(amountToCredit)} to merchant ${
              payment.merchant_id
            } balance`
          );
        }
      } catch (balanceError) {
        console.error(
          `Error crediting balance for payment ${paymentId}:`,
          balanceError
        );
        // Continue with webhook sending even if balance update fails
      }

      // Send webhooks to all enabled endpoints
      await this.sendWebhookEvent(
        payment.merchant_id,
        WebhookEventType.PAYMENT_CONFIRMED,
        payment
      );

      // TODO: Remove legacy webhook support after migration
      const merchant = await this.merchantModel.findById(payment.merchant_id);
      if (merchant?.webhook_url) {
        await this.webhookService.sendPaymentConfirmedWebhook(
          merchant.id,
          merchant.webhook_url,
          merchant.webhook_secret,
          payment
        );
      }
    } catch (error) {
      console.error(
        `Error handling payment confirmation for ${paymentId}:`,
        error
      );
    }
  }

  // Handle payment failure
  private async handlePaymentFailure(paymentId: string): Promise<void> {
    try {
      const payment = await this.paymentModel.updateStatus(paymentId, "failed");

      if (!payment) {
        console.error(`Payment ${paymentId} not found for failure`);
        return;
      }

      console.log(`Payment ${paymentId} failed`);

      // Broadcast WebSocket update for failed payment
      this.webSocketService.broadcastPaymentUpdate({
        paymentId: payment.id,
        status: "failed",
        amount: payment.amount,
        timestamp: Date.now(),
      });

      // Send webhooks to all enabled endpoints
      await this.sendWebhookEvent(
        payment.merchant_id,
        WebhookEventType.PAYMENT_FAILED,
        payment,
        "Payment transaction failed"
      );

      // TODO: Remove legacy webhook support after migration
      const merchant = await this.merchantModel.findById(payment.merchant_id);
      if (merchant?.webhook_url) {
        await this.webhookService.sendPaymentFailedWebhook(
          merchant.id,
          merchant.webhook_url,
          merchant.webhook_secret,
          payment
        );
      }
    } catch (error) {
      console.error(`Error handling payment failure for ${paymentId}:`, error);
    }
  }

  // Handle payment expiry (pending past expires_at)
  private async handlePaymentExpired(paymentId: string): Promise<void> {
    try {
      const payment = await this.paymentModel.findById(paymentId);
      if (!payment) {
        console.error(`Payment ${paymentId} not found for expiry handling`);
        return;
      }

      // If already terminal, skip
      if (payment.status === "failed" || payment.status === "confirmed") {
        return;
      }

      // Mark as failed due to expiry
      const updated = await this.paymentModel.updateStatus(paymentId, "failed");
      if (!updated) return;

      console.log(`Payment ${paymentId} expired and marked as failed`);

      // Broadcast 'expired' so clients can distinguish vs other failures
      this.webSocketService.broadcastPaymentUpdate({
        paymentId: updated.id,
        status: "expired",
        amount: updated.amount,
        timestamp: Date.now(),
      });

      // Send webhook to all enabled endpoints as PAYMENT_EXPIRED
      await this.sendWebhookEvent(
        updated.merchant_id,
        WebhookEventType.PAYMENT_EXPIRED,
        updated,
        "Payment expired before confirmation"
      );

      // Legacy webhook support (if configured on merchant)
      const merchant = await this.merchantModel.findById(updated.merchant_id);
      if (merchant?.webhook_url) {
        await this.webhookService.sendPaymentExpiredWebhook(
          merchant.id,
          merchant.webhook_url,
          merchant.webhook_secret,
          updated
        );
      }
    } catch (error) {
      console.error(`Error handling payment expiry for ${paymentId}:`, error);
    }
  }

  // Check specific payment for updates (can be called externally)
  async checkPayment(paymentId: string): Promise<void> {
    try {
      const payment = await this.paymentModel.findById(paymentId);

      if (!payment || payment.status !== "pending") {
        return;
      }

      // Check if payment has expired
      if (payment.expires_at < new Date()) {
        await this.handlePaymentFailure(paymentId);
        return;
      }

      // Look for transactions to this payment address with amount validation
      const result = await this.sbtcService.checkIncomingTransactions(
        payment.payment_address,
        payment.amount
      );

      if (result.found && result.transaction) {
        // Create transaction record
        await this.transactionModel.create({
          paymentId: payment.id,
          amount: result.amount || payment.amount,
          txid: result.transaction.tx_id,
        });

        // Update payment status to detected
        await this.paymentModel.updateStatus(payment.id, "detected");

        // Broadcast WebSocket update for detected payment
        this.webSocketService.broadcastPaymentUpdate({
          paymentId: payment.id,
          status: "detected",
          amount: result.amount || payment.amount,
          transactionHash: result.transaction.tx_id,
          timestamp: Date.now(),
        });

        // Send webhook
        const merchant = await this.merchantModel.findById(payment.merchant_id);
        if (merchant?.webhook_url) {
          await this.webhookService.sendPaymentDetectedWebhook(
            merchant.id,
            merchant.webhook_url,
            merchant.webhook_secret,
            payment
          );
        }

        console.log(
          `Found sBTC transfer: ${result.amount || payment.amount} units to ${
            payment.payment_address
          }`
        );
      }
    } catch (error) {
      console.error(`Error checking payment ${paymentId}:`, error);
    }
  }

  // Monitor pending payments for incoming transactions
  private async monitorPendingPayments(): Promise<void> {
    try {
      const pendingPayments = await this.paymentModel.findByStatus("pending");

      // Filter out expired payments before processing to save resources
      const now = new Date();
      const activePayments = pendingPayments.filter(
        (payment) => payment.expires_at > now
      );

      if (activePayments.length > 0) {
        console.log(
          `Checking ${activePayments.length} active pending payments (${
            pendingPayments.length - activePayments.length
          } expired, skipped)`
        );
      }

      for (const payment of activePayments) {
        try {
          // Check for incoming transactions to this payment address with amount validation
          // Use expected_amount for validation, but we'll record the actual received amount
          const expectedAmount = payment.expected_amount || payment.amount; // Backward compatibility
          const result = await this.sbtcService.checkIncomingTransactions(
            payment.payment_address,
            expectedAmount
          );

          if (result && result.found && result.transaction && result.amount) {
            const receivedAmount = result.amount;
            const expectedAmount = payment.expected_amount || payment.amount;

            console.log(
              `Found sBTC transfer: ${formatPaymentAmount(
                expectedAmount,
                receivedAmount
              )} to ${payment.payment_address}`
            );

            if (receivedAmount > expectedAmount) {
              const overpayment = receivedAmount - expectedAmount;
              console.log(
                `Customer overpaid by ${formatSatoshis(
                  overpayment
                )} - merchant will receive full amount`
              );
            }

            // Check if we already have a transaction record for this payment
            const existingTransactions =
              await this.transactionModel.findByPaymentId(payment.id);

            if (existingTransactions.length === 0) {
              // Create new transaction record with received amount
              await this.transactionModel.create({
                paymentId: payment.id,
                amount: receivedAmount, // Use actual received amount
                txid: result.transaction.tx_id,
              });
            } else {
              const existingTransaction = existingTransactions[0];
              if (existingTransaction.txid !== result.transaction.tx_id) {
                // Update to the new transaction ID
                await this.transactionModel.updateStatus(
                  existingTransaction.id,
                  existingTransaction.status,
                  {
                    txid: result.transaction.tx_id,
                  }
                );
              }
            }

            // Update payment status based on transaction confirmation
            const isConfirmed = this.sbtcService.isTransactionConfirmed(
              result.transaction,
              1 // require at least 1 confirmation
            );

            if (isConfirmed) {
              console.log(
                `Payment ${payment.id} confirmed with ${formatSatoshis(
                  receivedAmount
                )}`
              );
              // Record the received amount but avoid setting confirmed here to let
              // handlePaymentConfirmation perform the status change + side-effects atomically
              await this.paymentModel.updateWithReceivedAmount(
                payment.id,
                receivedAmount,
                "detected"
              );
              await this.handlePaymentConfirmation(payment.id);
            } else {
              console.log(
                `Payment ${payment.id} detected with ${formatSatoshis(
                  receivedAmount
                )}, awaiting confirmation`
              );
              // Update payment with received amount and mark as detected
              await this.paymentModel.updateWithReceivedAmount(
                payment.id,
                receivedAmount,
                "detected"
              );

              // Broadcast WebSocket update for detected payment
              this.webSocketService.broadcastPaymentUpdate({
                paymentId: payment.id,
                status: "detected",
                amount: receivedAmount, // Use actual received amount
                transactionHash: result.transaction?.tx_id,
                timestamp: Date.now(),
              });

              // Send webhooks to all enabled endpoints for detection
              await this.sendWebhookEvent(
                payment.merchant_id,
                WebhookEventType.PAYMENT_DETECTED,
                payment
              );

              // TODO: Remove legacy webhook support after migration
              const merchant = await this.merchantModel.findById(
                payment.merchant_id
              );
              if (merchant?.webhook_url) {
                try {
                  await this.webhookService.sendPaymentDetectedWebhook(
                    merchant.id,
                    merchant.webhook_url,
                    merchant.webhook_secret,
                    payment
                  );
                } catch (webhookError) {
                  console.error(
                    `Failed to send legacy detection webhook:`,
                    webhookError
                  );
                }
              }
            }
          }
        } catch (error) {
          console.error(`Error monitoring payment ${payment.id}:`, error);
          // Continue with other payments even if one fails
        }
      }
    } catch (error) {
      console.error("Error monitoring pending payments:", error);
    }
  }

  // Send webhooks to all enabled endpoints for a specific event
  private async sendWebhookEvent(
    merchantId: string,
    eventType: WebhookEventType,
    payment: any,
    failureReason?: string
  ): Promise<void> {
    try {
      // Find all enabled webhook endpoints for this merchant and event type
      const endpoints =
        await this.webhookEndpointModel.findEnabledEndpointsForEvent(
          merchantId,
          eventType
        );

      if (endpoints.length === 0) {
        console.log(
          `No webhook endpoints found for merchant ${merchantId} and event ${eventType}`
        );
        return;
      }

      console.log(
        `Sending ${eventType} webhooks to ${endpoints.length} endpoints for merchant ${merchantId}`
      );

      // Send webhooks to all endpoints in parallel
      await Promise.allSettled(
        endpoints.map(async (endpoint) => {
          try {
            switch (eventType) {
              case WebhookEventType.PAYMENT_DETECTED:
                return await this.webhookService.sendPaymentDetectedWebhook(
                  merchantId,
                  endpoint.url,
                  endpoint.secret,
                  payment
                );
              case WebhookEventType.PAYMENT_CONFIRMED:
                return await this.webhookService.sendPaymentConfirmedWebhook(
                  merchantId,
                  endpoint.url,
                  endpoint.secret,
                  payment
                );
              case WebhookEventType.PAYMENT_FAILED:
                return await this.webhookService.sendPaymentFailedWebhook(
                  merchantId,
                  endpoint.url,
                  endpoint.secret,
                  payment,
                  failureReason
                );
              case WebhookEventType.PAYMENT_EXPIRED:
                return await this.webhookService.sendPaymentExpiredWebhook(
                  merchantId,
                  endpoint.url,
                  endpoint.secret,
                  payment
                );
              default:
                console.warn(`Unhandled webhook event type: ${eventType}`);
            }
          } catch (error) {
            console.error(
              `Failed to send ${eventType} webhook to ${endpoint.url}:`,
              error
            );
            // Individual webhook failures don't stop the others
          }
        })
      );
    } catch (error) {
      console.error(
        `Error sending ${eventType} webhooks for merchant ${merchantId}:`,
        error
      );
    }
  }

  // Get monitoring status
  getStatus(): {
    isRunning: boolean;
    startTime?: Date;
  } {
    return {
      isRunning: this.isRunning,
    };
  }
}
