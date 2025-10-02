import { Request, Response } from "express";
import { PaymentModel } from "../models/Payment";
import { WebhookEndpointModel } from "../models/WebhookEndpoint";
import { WebhookService, WebhookEventType } from "../services/WebhookService";
import {
  ApiResponse,
  CreatePaymentRequest,
  CreatePaymentResponse,
  PaymentResponse,
} from "../types";
import { config } from "../utils/config";
import { formatPaymentAmount, formatSatoshis } from "../utils/formatting";

export class PaymentController {
  private paymentModel = new PaymentModel();
  private webhookEndpointModel = new WebhookEndpointModel();
  private webhookService = new WebhookService();

  // Create a new payment
  createPayment = async (req: Request, res: Response): Promise<void> => {
    try {
      const merchant = req.merchant;
      const {
        amount,
        currency = "sbtc",
        description,
        metadata,
        expires_in,
        redirect_url,
      }: CreatePaymentRequest = req.body;

      // Enhanced amount validation with helpful error messages
      if (!amount || amount < 1) {
        res.status(400).json({
          error: {
            code: "INVALID_AMOUNT",
            message: "Payment amount must be at least 1 satoshi. Customers must send AT LEAST this amount for payment to be confirmed.",
            details: "Amount represents the minimum required payment. If customers send more, you receive the full amount sent.",
            retry: false,
          },
        });
        return;
      }

      if (!Number.isInteger(amount)) {
        res.status(400).json({
          error: {
            code: "INVALID_AMOUNT_DECIMALS",
            message: "Payment amount must be a whole number (satoshis only, no decimals).",
            details: `Received: ${amount}. Use whole numbers only (e.g., 5000 for ${formatSatoshis(5000)}).`,
            retry: false,
          },
        });
        return;
      }

      if (amount > 21_000_000 * 100_000_000) {
        res.status(400).json({
          error: {
            code: "AMOUNT_TOO_LARGE",
            message: "Payment amount cannot exceed total sBTC supply.",
            details: `Maximum allowed: ${formatSatoshis(21_000_000 * 100_000_000)}`,
            retry: false,
          },
        });
        return;
      }

      const payment = await this.paymentModel.create({
        merchantId: merchant.id,
        amount,
        description,
        metadata,
        redirect_url,
        expiresIn: expires_in,
      });

      // Send webhooks to all enabled endpoints for payment creation
      await this.sendWebhookEvent(
        merchant.id,
        WebhookEventType.PAYMENT_CREATED,
        payment
      );

      const response: ApiResponse<CreatePaymentResponse & {
        payment_guidance?: {
          minimum_required: string;
          warning_message: string;
          formatted_amount: string;
        }
      }> = {
        success: true,
        data: {
          id: payment.id,
          amount: payment.amount, // Backward compatibility
          expected_amount: payment.expected_amount || payment.amount,
          received_amount: payment.received_amount,
          currency: payment.currency,
          status: payment.status,
          payment_address: payment.payment_address,
          expires_at: payment.expires_at.toISOString(),
          hosted_checkout_url: `${this.getBaseUrl(req)}/checkout/${payment.id}`,
          created_at: payment.created_at.toISOString(),
          payment_guidance: {
            minimum_required: formatSatoshis(payment.expected_amount || payment.amount),
            warning_message: `⚠️ Customer must send at least ${formatSatoshis(payment.expected_amount || payment.amount)} to this address. Sending less will result in payment failure.`,
            formatted_amount: formatSatoshis(payment.expected_amount || payment.amount)
          }
        },
      };

      res.status(201).json(response);
    } catch (error) {
      throw error; // Will be handled by error middleware
    }
  };

  // Retrieve a payment
  getPayment = async (req: Request, res: Response): Promise<void> => {
    try {
      const { id } = req.params;
      const merchant = req.merchant;

      const payment = await this.paymentModel.findById(id);

      if (!payment) {
        res.status(404).json({
          error: {
            code: "PAYMENT_NOT_FOUND",
            message: "The requested payment was not found.",
            retry: false,
          },
        });
        return;
      }

      // Ensure payment belongs to the authenticated merchant
      if (payment.merchant_id !== merchant.id) {
        res.status(404).json({
          error: {
            code: "PAYMENT_NOT_FOUND",
            message: "The requested payment was not found.",
            retry: false,
          },
        });
        return;
      }

      const response: ApiResponse<PaymentResponse> = {
        success: true,
        data: {
          id: payment.id,
          merchant_id: payment.merchant_id,
          amount: payment.amount, // Backward compatibility
          expected_amount: payment.expected_amount || payment.amount,
          received_amount: payment.received_amount,
          currency: payment.currency,
          status: payment.status,
          description: payment.description,
          metadata: payment.metadata,
          payment_address: payment.payment_address,
          redirect_url: payment.redirect_url,
          archived: payment.archived,
          deleted: payment.deleted,
          archived_at: payment.archived_at?.toISOString(),
          deleted_at: payment.deleted_at?.toISOString(),
          expires_at: payment.expires_at.toISOString(),
          confirmed_at: payment.confirmed_at?.toISOString(),
          created_at: payment.created_at.toISOString(),
          updated_at: payment.updated_at.toISOString(),
        },
      };

      res.json(response);
    } catch (error) {
      throw error;
    }
  };

  // List payments for a merchant
  listPayments = async (req: Request, res: Response): Promise<void> => {
    try {
      const merchant = req.merchant;
      const { 
        limit = "20", 
        offset = "0", 
        status, 
        from,
        to,
        search,
        include_archived = "false",
        include_deleted = "false" 
      } = req.query;

      const payments = await this.paymentModel.findByMerchantId(merchant.id, {
        limit: parseInt(limit as string, 10),
        offset: parseInt(offset as string, 10),
        status: status as any,
        from: from as string,
        to: to as string,
        search: search as string,
        includeArchived: include_archived === "true",
        includeDeleted: include_deleted === "true",
      });

      const data = payments.map((payment) => ({
        id: payment.id,
        merchant_id: payment.merchant_id,
        amount: payment.amount, // Backward compatibility
        expected_amount: payment.expected_amount || payment.amount,
        received_amount: payment.received_amount,
        currency: payment.currency,
        status: payment.status,
        description: payment.description,
        metadata: payment.metadata,
        payment_address: payment.payment_address,
        redirect_url: payment.redirect_url,
        archived: payment.archived,
        deleted: payment.deleted,
        archived_at: payment.archived_at?.toISOString(),
        deleted_at: payment.deleted_at?.toISOString(),
        expires_at: payment.expires_at.toISOString(),
        confirmed_at: payment.confirmed_at?.toISOString(),
        created_at: payment.created_at.toISOString(),
        updated_at: payment.updated_at.toISOString(),
      }));

      const response: ApiResponse<PaymentResponse[]> = {
        success: true,
        data,
      };

      res.json(response);
    } catch (error) {
      throw error;
    }
  };

  // Get payment statistics
  getPaymentStats = async (req: Request, res: Response): Promise<void> => {
    try {
      const merchant = req.merchant;
      const { start_date, end_date } = req.query;

      let startDate: Date | undefined;
      let endDate: Date | undefined;

      if (start_date) {
        startDate = new Date(start_date as string);
        if (isNaN(startDate.getTime())) {
          res.status(400).json({
            error: {
              code: "INVALID_START_DATE",
              message:
                "Invalid start_date format. Use ISO 8601 format (YYYY-MM-DDTHH:mm:ss.sssZ).",
              retry: false,
            },
          });
          return;
        }
      }

      if (end_date) {
        endDate = new Date(end_date as string);
        if (isNaN(endDate.getTime())) {
          res.status(400).json({
            error: {
              code: "INVALID_END_DATE",
              message:
                "Invalid end_date format. Use ISO 8601 format (YYYY-MM-DDTHH:mm:ss.sssZ).",
              retry: false,
            },
          });
          return;
        }
      }

      const stats = await this.paymentModel.getStats(
        merchant.id,
        startDate,
        endDate
      );

      const response: ApiResponse<typeof stats> = {
        success: true,
        data: stats,
      };

      res.json(response);
    } catch (error) {
      throw error;
    }
  };

  // Archive a payment (hide from dashboard but keep for analytics)
  archivePayment = async (req: Request, res: Response): Promise<void> => {
    try {
      const merchant = req.merchant;
      const { id } = req.params;

      const payment = await this.paymentModel.findById(id);
      
      if (!payment) {
        res.status(404).json({
          error: {
            code: "PAYMENT_NOT_FOUND",
            message: "Payment not found.",
            retry: false,
          },
        });
        return;
      }

      if (payment.merchant_id !== merchant.id) {
        res.status(403).json({
          error: {
            code: "UNAUTHORIZED",
            message: "You can only archive your own payments.",
            retry: false,
          },
        });
        return;
      }

      if (payment.deleted) {
        res.status(400).json({
          error: {
            code: "PAYMENT_DELETED",
            message: "Cannot archive a deleted payment.",
            retry: false,
          },
        });
        return;
      }

      const archivedPayment = await this.paymentModel.archive(id);

      const response: ApiResponse<PaymentResponse> = {
        success: true,
        data: {
          id: archivedPayment!.id,
          merchant_id: archivedPayment!.merchant_id,
          amount: archivedPayment!.expected_amount,
          expected_amount: archivedPayment!.expected_amount,
          received_amount: archivedPayment!.received_amount,
          currency: archivedPayment!.currency,
          status: archivedPayment!.status,
          description: archivedPayment!.description,
          metadata: archivedPayment!.metadata,
          payment_address: archivedPayment!.payment_address,
          redirect_url: archivedPayment!.redirect_url,
          archived: archivedPayment!.archived,
          archived_at: archivedPayment!.archived_at?.toISOString(),
          expires_at: archivedPayment!.expires_at.toISOString(),
          confirmed_at: archivedPayment!.confirmed_at?.toISOString(),
          created_at: archivedPayment!.created_at.toISOString(),
          updated_at: archivedPayment!.updated_at.toISOString(),
        },
      };

      res.json(response);
    } catch (error) {
      throw error;
    }
  };

  // Unarchive a payment (show in dashboard again)
  unarchivePayment = async (req: Request, res: Response): Promise<void> => {
    try {
      const merchant = req.merchant;
      const { id } = req.params;

      const payment = await this.paymentModel.findById(id);
      
      if (!payment) {
        res.status(404).json({
          error: {
            code: "PAYMENT_NOT_FOUND",
            message: "Payment not found.",
            retry: false,
          },
        });
        return;
      }

      if (payment.merchant_id !== merchant.id) {
        res.status(403).json({
          error: {
            code: "UNAUTHORIZED",
            message: "You can only unarchive your own payments.",
            retry: false,
          },
        });
        return;
      }

      const unarchivedPayment = await this.paymentModel.unarchive(id);

      const response: ApiResponse<PaymentResponse> = {
        success: true,
        data: {
          id: unarchivedPayment!.id,
          merchant_id: unarchivedPayment!.merchant_id,
          amount: unarchivedPayment!.expected_amount,
          expected_amount: unarchivedPayment!.expected_amount,
          received_amount: unarchivedPayment!.received_amount,
          currency: unarchivedPayment!.currency,
          status: unarchivedPayment!.status,
          description: unarchivedPayment!.description,
          metadata: unarchivedPayment!.metadata,
          payment_address: unarchivedPayment!.payment_address,
          redirect_url: unarchivedPayment!.redirect_url,
          archived: unarchivedPayment!.archived,
          archived_at: unarchivedPayment!.archived_at?.toISOString(),
          expires_at: unarchivedPayment!.expires_at.toISOString(),
          confirmed_at: unarchivedPayment!.confirmed_at?.toISOString(),
          created_at: unarchivedPayment!.created_at.toISOString(),
          updated_at: unarchivedPayment!.updated_at.toISOString(),
        },
      };

      res.json(response);
    } catch (error) {
      throw error;
    }
  };

  // Permanently delete a payment
  deletePayment = async (req: Request, res: Response): Promise<void> => {
    try {
      const merchant = req.merchant;
      const { id } = req.params;

      const payment = await this.paymentModel.findById(id);
      
      if (!payment) {
        res.status(404).json({
          error: {
            code: "PAYMENT_NOT_FOUND",
            message: "Payment not found.",
            retry: false,
          },
        });
        return;
      }

      if (payment.merchant_id !== merchant.id) {
        res.status(403).json({
          error: {
            code: "UNAUTHORIZED",
            message: "You can only delete your own payments.",
            retry: false,
          },
        });
        return;
      }

      const deleted = await this.paymentModel.delete(id);

      if (!deleted) {
        res.status(500).json({
          error: {
            code: "DELETE_FAILED",
            message: "Failed to delete payment.",
            retry: true,
          },
        });
        return;
      }

      const response: ApiResponse<{ deleted: boolean }> = {
        success: true,
        data: {
          deleted: true,
        },
      };

      res.json(response);
    } catch (error) {
      throw error;
    }
  };

  // Send webhooks to all enabled endpoints for a specific event
  private async sendWebhookEvent(
    merchantId: string,
    eventType: WebhookEventType,
    payment: any,
    failureReason?: string
  ): Promise<void> {
    try {
      // Find all enabled webhook endpoints for this merchant and event type
      const endpoints = await this.webhookEndpointModel.findEnabledEndpointsForEvent(
        merchantId,
        eventType
      );

      if (endpoints.length === 0) {
        return; // No endpoints configured, skip webhook sending
      }

      // Send webhooks to all endpoints in parallel (don't await to avoid blocking the response)
      Promise.allSettled(
        endpoints.map(async (endpoint) => {
          try {
            switch (eventType) {
              case WebhookEventType.PAYMENT_CREATED:
                return await this.webhookService.sendPaymentCreatedWebhook(
                  merchantId,
                  endpoint.url,
                  endpoint.secret,
                  payment
                );
              default:
                console.warn(`Unhandled webhook event type in PaymentController: ${eventType}`);
            }
          } catch (error) {
            console.error(
              `Failed to send ${eventType} webhook to ${endpoint.url}:`,
              error
            );
          }
        })
      ).catch((error) => {
        console.error(`Error sending ${eventType} webhooks:`, error);
      });
    } catch (error) {
      console.error(
        `Error finding webhook endpoints for ${eventType}:`,
        error
      );
    }
  }

  private getBaseUrl(req: Request): string {
    return config.backendBaseUrl;
  }
}
