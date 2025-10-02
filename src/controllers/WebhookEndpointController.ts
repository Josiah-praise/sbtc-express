import { Request, Response } from "express";
import {
  WebhookEndpointModel,
  CreateWebhookEndpointData,
} from "../models/WebhookEndpoint";
import { WebhookService } from "../services/WebhookService";
import crypto from "crypto";

export class WebhookEndpointController {
  private webhookEndpointModel: WebhookEndpointModel;
  private webhookService: WebhookService;

  constructor() {
    this.webhookEndpointModel = new WebhookEndpointModel();
    this.webhookService = new WebhookService();
  }

  /**
   * Create a new webhook endpoint
   */
  createWebhookEndpoint = async (
    req: Request,
    res: Response
  ): Promise<void> => {
    try {
      const data: CreateWebhookEndpointData = req.body;
      const merchantId = (req as any).merchant?.id; // From auth middleware

      if (!merchantId) {
        res.status(401).json({
          error: {
            code: "AUTHENTICATION_ERROR",
            message: "Invalid authentication. Please check your API key.",
            retry: false,
          },
        });
        return;
      }

      // Validate required fields
      if (
        !data.url ||
        !data.enabled_events ||
        !Array.isArray(data.enabled_events)
      ) {
        res.status(400).json({
          error: {
            code: "MISSING_REQUIRED_FIELDS",
            message: "URL and enabled_events are required",
            retry: false,
          },
        });
        return;
      }

      // Validate URL format
      try {
        new URL(data.url);
      } catch {
        res.status(400).json({
          error: {
            code: "INVALID_URL",
            message: "Invalid URL format. Must be a valid HTTPS URL.",
            retry: false,
          },
        });
        return;
      }

      // Validate HTTPS for production
      if (
        process.env.NODE_ENV === "production" &&
        !data.url.startsWith("https://")
      ) {
        res.status(400).json({
          error: {
            code: "INVALID_URL_SCHEME",
            message: "Webhook URLs must use HTTPS in production",
            retry: false,
          },
        });
        return;
      }

      // Validate event types
      const validEvents = [
        "payment.created",
        "payment.detected",
        "payment.confirmed",
        "payment.failed",
        "payment.expired",
        "payment_link.created",
        "payment_link.updated",
      ];

      const invalidEvents = data.enabled_events.filter(
        (event: string) => !validEvents.includes(event)
      );
      if (invalidEvents.length > 0) {
        res.status(400).json({
          error: {
            code: "INVALID_EVENT_TYPES",
            message: `Invalid event types: ${invalidEvents.join(", ")}`,
            retry: false,
          },
        });
        return;
      }

      const webhookEndpoint = await this.webhookEndpointModel.create({
        ...data,
        merchantId,
      });

      res.status(201).json({
        success: true,
        data: webhookEndpoint,
      });
    } catch (error) {
      console.error("Error creating webhook endpoint:", error);
      res.status(500).json({
        error: {
          code: "INTERNAL_ERROR",
          message: "Failed to create webhook endpoint",
          retry: true,
        },
      });
    }
  };

  /**
   * List webhook endpoints for merchant
   */
  listWebhookEndpoints = async (req: Request, res: Response): Promise<void> => {
    try {
      const merchantId = (req as any).merchant?.id;
      const limit = Math.min(parseInt(req.query.limit as string) || 50, 100);
      const offset = parseInt(req.query.offset as string) || 0;

      const endpoints = await this.webhookEndpointModel.findByMerchantId(
        merchantId,
        {
          limit,
          offset,
        }
      );

      res.json({
        success: true,
        data: endpoints,
      });
    } catch (error) {
      console.error("Error listing webhook endpoints:", error);
      res.status(500).json({
        error: {
          code: "INTERNAL_ERROR",
          message: "Failed to list webhook endpoints",
          retry: true,
        },
      });
    }
  };

  /**
   * Get specific webhook endpoint
   */
  getWebhookEndpoint = async (req: Request, res: Response): Promise<void> => {
    try {
      const merchantId = (req as any).merchant?.id;
      const endpointId = req.params.id;

      const endpoint = await this.webhookEndpointModel.findByIdAndMerchant(
        endpointId,
        merchantId
      );

      if (!endpoint) {
        res.status(404).json({
          error: {
            code: "WEBHOOK_ENDPOINT_NOT_FOUND",
            message: "Webhook endpoint not found",
            retry: false,
          },
        });
        return;
      }

      res.json({
        success: true,
        data: endpoint,
      });
    } catch (error) {
      console.error("Error fetching webhook endpoint:", error);
      res.status(500).json({
        error: {
          code: "INTERNAL_ERROR",
          message: "Failed to fetch webhook endpoint",
          retry: true,
        },
      });
    }
  };

  /**
   * Update webhook endpoint
   */
  updateWebhookEndpoint = async (
    req: Request,
    res: Response
  ): Promise<void> => {
    try {
      const merchantId = (req as any).merchant?.id;
      const endpointId = req.params.id;
      const data: Partial<CreateWebhookEndpointData> = req.body;

      // Validate URL if provided
      if (data.url) {
        try {
          new URL(data.url);
        } catch {
          res.status(400).json({
            error: {
              code: "INVALID_URL",
              message: "Invalid URL format",
              retry: false,
            },
          });
          return;
        }

        // Validate HTTPS for production
        if (
          process.env.NODE_ENV === "production" &&
          !data.url.startsWith("https://")
        ) {
          res.status(400).json({
            error: {
              code: "INVALID_URL_SCHEME",
              message: "Webhook URLs must use HTTPS in production",
              retry: false,
            },
          });
          return;
        }
      }

      const endpoint = await this.webhookEndpointModel.updateByIdAndMerchant(
        endpointId,
        merchantId,
        data
      );

      if (!endpoint) {
        res.status(404).json({
          error: {
            code: "WEBHOOK_ENDPOINT_NOT_FOUND",
            message: "Webhook endpoint not found",
            retry: false,
          },
        });
        return;
      }

      res.json({
        success: true,
        data: endpoint,
      });
    } catch (error) {
      console.error("Error updating webhook endpoint:", error);
      res.status(500).json({
        error: {
          code: "INTERNAL_ERROR",
          message: "Failed to update webhook endpoint",
          retry: true,
        },
      });
    }
  };

  /**
   * Delete webhook endpoint
   */
  deleteWebhookEndpoint = async (
    req: Request,
    res: Response
  ): Promise<void> => {
    try {
      const merchantId = (req as any).merchant?.id;
      const endpointId = req.params.id;

      const deleted = await this.webhookEndpointModel.deleteByIdAndMerchant(
        endpointId,
        merchantId
      );

      if (!deleted) {
        res.status(404).json({
          error: {
            code: "WEBHOOK_ENDPOINT_NOT_FOUND",
            message: "Webhook endpoint not found",
            retry: false,
          },
        });
        return;
      }

      res.json({
        success: true,
        data: { deleted: true },
      });
    } catch (error) {
      console.error("Error deleting webhook endpoint:", error);
      res.status(500).json({
        error: {
          code: "INTERNAL_ERROR",
          message: "Failed to delete webhook endpoint",
          retry: true,
        },
      });
    }
  };

  /**
   * Roll (regenerate) webhook endpoint secret
   */
  rollWebhookSecret = async (req: Request, res: Response): Promise<void> => {
    try {
      const merchantId = (req as any).merchant?.id;
      const endpointId = req.params.id;

      const endpoint = await this.webhookEndpointModel.findByIdAndMerchant(
        endpointId,
        merchantId
      );

      if (!endpoint) {
        res.status(404).json({
          error: {
            code: "WEBHOOK_ENDPOINT_NOT_FOUND",
            message: "Webhook endpoint not found",
            retry: false,
          },
        });
        return;
      }

      // Generate new secret
      const newSecret = `whsec_${crypto.randomBytes(32).toString("hex")}`;

      const updatedEndpoint =
        await this.webhookEndpointModel.updateByIdAndMerchant(
          endpointId,
          merchantId,
          { secret: newSecret }
        );

      res.json({
        success: true,
        data: {
          id: updatedEndpoint!.id,
          secret: newSecret,
          message:
            "Webhook secret has been regenerated. Update your webhook handler immediately.",
        },
      });
    } catch (error) {
      console.error("Error rolling webhook secret:", error);
      res.status(500).json({
        error: {
          code: "INTERNAL_ERROR",
          message: "Failed to regenerate webhook secret",
          retry: true,
        },
      });
    }
  };

  /**
   * Test webhook endpoint with a sample event
   */
  testWebhookEndpoint = async (req: Request, res: Response): Promise<void> => {
    try {
      const merchantId = (req as any).merchant?.id;
      const endpointId = req.params.id;

      const endpoint = await this.webhookEndpointModel.findByIdAndMerchant(
        endpointId,
        merchantId
      );

      if (!endpoint) {
        res.status(404).json({
          error: {
            code: "WEBHOOK_ENDPOINT_NOT_FOUND",
            message: "Webhook endpoint not found",
            retry: false,
          },
        });
        return;
      }

      // Create test event
      const testEvent = {
        id: `evt_test_${crypto.randomBytes(16).toString("hex")}`,
        type: "payment.detected" as const,
        data: {
          payment: {
            id: "pay_test_12345",
            amount: 100000, // Backward compatibility
            expected_amount: 100000,
            received_amount: 100000,
            currency: "sbtc",
            status: "detected" as const,
            description: "Test payment for webhook",
            payment_address: "tb1qtest123...",
            expires_at: new Date(Date.now() + 3600000).toISOString(),
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          },
        },
        created: Math.floor(Date.now() / 1000),
      };

      // Send test webhook
      const success = await this.webhookService.sendWebhook(
        merchantId,
        endpoint.url,
        endpoint.secret,
        testEvent
      );

      res.json({
        success: true,
        data: {
          test_sent: true,
          endpoint_responded: success,
          event_id: testEvent.id,
          message: success
            ? "Test webhook sent successfully"
            : "Test webhook sent but endpoint did not respond with 2xx status",
        },
      });
    } catch (error) {
      console.error("Error testing webhook endpoint:", error);
      res.status(500).json({
        error: {
          code: "INTERNAL_ERROR",
          message: "Failed to test webhook endpoint",
          retry: true,
        },
      });
    }
  };

  /**
   * Get webhook delivery logs for an endpoint
   */
  getWebhookDeliveries = async (req: Request, res: Response): Promise<void> => {
    try {
      const merchantId = (req as any).merchant?.id;
      const endpointId = req.params.id;
      const limit = Math.min(parseInt(req.query.limit as string) || 50, 100);
      const offset = parseInt(req.query.offset as string) || 0;

      const endpoint = await this.webhookEndpointModel.findByIdAndMerchant(
        endpointId,
        merchantId
      );

      if (!endpoint) {
        res.status(404).json({
          error: {
            code: "WEBHOOK_ENDPOINT_NOT_FOUND",
            message: "Webhook endpoint not found",
            retry: false,
          },
        });
        return;
      }

      // Get delivery logs for this endpoint
      const deliveries = await this.webhookEndpointModel.getDeliveryLogs(
        endpointId,
        {
          limit,
          offset,
        }
      );

      res.json({
        success: true,
        data: deliveries,
      });
    } catch (error) {
      console.error("Error fetching webhook deliveries:", error);
      res.status(500).json({
        error: {
          code: "INTERNAL_ERROR",
          message: "Failed to fetch webhook deliveries",
          retry: true,
        },
      });
    }
  };
}
