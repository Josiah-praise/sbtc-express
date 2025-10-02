import { Request, Response } from "express";
import { PaymentLinkModel, CreatePaymentLinkData } from "../models/PaymentLink";
import { PaymentModel } from "../models/Payment";

export class PaymentLinkController {
  private paymentLinkModel: PaymentLinkModel;
  private paymentModel: PaymentModel;

  constructor() {
    this.paymentLinkModel = new PaymentLinkModel();
    this.paymentModel = new PaymentModel();
  }

  createPaymentLink = async (req: Request, res: Response): Promise<void> => {
    try {
      const data: CreatePaymentLinkData = req.body;

      // Validate required fields
      if (!data.name || !data.amount) {
        res.status(400).json({
          error: {
            code: "MISSING_REQUIRED_FIELDS",
            message: "Name and amount are required",
            retry: false,
          },
        });
        return;
      }

      // Validate amount
      if (data.amount <= 0) {
        res.status(400).json({
          error: {
            code: "INVALID_AMOUNT",
            message: "Amount must be greater than 0",
            retry: false,
          },
        });
        return;
      }

      // Add merchant_id from authenticated merchant
      data.merchant_id = (req as any).merchant.id;

      // Normalize expires_at for payment link reusability (accept ISO string or null)
      // Note: This controls how long the payment link itself can be used to generate new payments
      // Each individual payment created from this link will still expire in 5 minutes
      if (data.expires_at) {
        const expires = new Date(data.expires_at);
        if (isNaN(expires.getTime())) {
          res.status(400).json({
            error: {
              code: "INVALID_EXPIRES_AT",
              message: "expires_at must be a valid ISO date string for payment link reusability",
              retry: false,
            },
          });
          return;
        }
        data.expires_at = expires.toISOString();
      }

      const paymentLink = await this.paymentLinkModel.create(data);

      res.status(201).json({
        success: true,
        data: paymentLink,
      });
    } catch (error) {
      console.error("Error creating payment link:", error);
      res.status(500).json({
        error: {
          code: "INTERNAL_ERROR",
          message: "Failed to create payment link",
          retry: true,
        },
      });
    }
  };

  getPaymentLink = async (req: Request, res: Response): Promise<void> => {
    try {
      const merchantId = (req as any).merchant.id;
      const paymentLink = await this.paymentLinkModel.findById(
        req.params.id,
        merchantId
      );

      if (!paymentLink) {
        res.status(404).json({
          error: {
            code: "PAYMENT_LINK_NOT_FOUND",
            message: "Payment link not found",
            retry: false,
          },
        });
        return;
      }

      res.json({
        success: true,
        data: paymentLink,
      });
    } catch (error) {
      console.error("Error fetching payment link:", error);
      res.status(500).json({
        error: {
          code: "INTERNAL_ERROR",
          message: "Failed to fetch payment link",
          retry: true,
        },
      });
    }
  };

  listPaymentLinks = async (req: Request, res: Response): Promise<void> => {
    try {
      const limit = Math.min(parseInt(req.query.limit as string) || 50, 100);
      const offset = parseInt(req.query.offset as string) || 0;
      const active =
        req.query.active !== undefined
          ? req.query.active === "true"
          : undefined;
      const search = (req.query.search as string) || undefined;
      const merchantId = (req as any).merchant.id;

      const paymentLinks = await this.paymentLinkModel.findAll({
        limit,
        offset,
        active,
        search,
        merchant_id: merchantId,
      });

      res.json({
        success: true,
        data: paymentLinks,
      });
    } catch (error) {
      console.error("Error listing payment links:", error);
      res.status(500).json({
        error: {
          code: "INTERNAL_ERROR",
          message: "Failed to list payment links",
          retry: true,
        },
      });
    }
  };

  updatePaymentLink = async (req: Request, res: Response): Promise<void> => {
    try {
      const data: Partial<CreatePaymentLinkData> = req.body;

      // Validate amount if provided
      if (data.amount !== undefined && data.amount <= 0) {
        res.status(400).json({
          error: {
            code: "INVALID_AMOUNT",
            message: "Amount must be greater than 0",
            retry: false,
          },
        });
        return;
      }

      // Normalize expires_at if provided
      if (data.expires_at !== undefined && data.expires_at !== null) {
        const d = new Date(data.expires_at as string);
        if (isNaN(d.getTime())) {
          res.status(400).json({
            error: {
              code: "INVALID_EXPIRES_AT",
              message: "expires_at must be a valid ISO date string",
              retry: false,
            },
          });
          return;
        }
        data.expires_at = d.toISOString();
      }

      const merchantId = (req as any).merchant.id;
      const paymentLink = await this.paymentLinkModel.update(
        req.params.id,
        data,
        merchantId
      );

      if (!paymentLink) {
        res.status(404).json({
          error: {
            code: "PAYMENT_LINK_NOT_FOUND",
            message: "Payment link not found",
            retry: false,
          },
        });
        return;
      }

      res.json({
        success: true,
        data: paymentLink,
      });
    } catch (error) {
      console.error("Error updating payment link:", error);
      res.status(500).json({
        error: {
          code: "INTERNAL_ERROR",
          message: "Failed to update payment link",
          retry: true,
        },
      });
    }
  };

  deletePaymentLink = async (req: Request, res: Response): Promise<void> => {
    try {
      const merchantId = (req as any).merchant.id;
      const deleted = await this.paymentLinkModel.delete(
        req.params.id,
        merchantId
      );

      if (!deleted) {
        res.status(404).json({
          error: {
            code: "PAYMENT_LINK_NOT_FOUND",
            message: "Payment link not found",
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
      console.error("Error deleting payment link:", error);
      res.status(500).json({
        error: {
          code: "INTERNAL_ERROR",
          message: "Failed to delete payment link",
          retry: true,
        },
      });
    }
  };

  // Handle public payment link access (no auth required)
  handlePaymentLinkAccess = async (
    req: Request,
    res: Response
  ): Promise<void> => {
    try {
      const paymentLink = await this.paymentLinkModel.findById(req.params.id);

      // Check active and not expired
      const nowIso = new Date().toISOString();
      const isExpired = paymentLink?.expires_at
        ? paymentLink.expires_at <= nowIso
        : false;
      if (!paymentLink || !paymentLink.active || isExpired) {
        // Check if client wants JSON response
        const wantsJson = req.headers.accept?.includes('application/json') || req.query.format === 'json';
        
        if (wantsJson) {
          res.status(404).json({
            success: false,
            error: "Payment link not found, disabled, or expired"
          });
        } else {
          res.status(404).send(`
            <html>
              <head><title>Payment Link Not Found</title></head>
              <body style="font-family: Arial, sans-serif; text-align: center; padding: 50px;">
                <h1>Payment Link Not Found</h1>
                <p>This payment link is invalid, disabled, or has expired.</p>
              </body>
            </html>
          `);
        }
        return;
      }

      // Create a new payment for this payment link
      // Note: Payment link can be reused until its expires_at, but each individual payment
      // expires in 5 minutes for efficient resource management
      const payment = await this.paymentModel.create({
        merchantId: paymentLink.merchant_id, // Use the payment link's merchant
        amount: paymentLink.amount,
        description: paymentLink.description || paymentLink.name,
        redirect_url: paymentLink.redirect_url, // Pass redirect URL from payment link
        metadata: {
          ...paymentLink.metadata,
          payment_link_id: paymentLink.id,
          payment_link_name: paymentLink.name,
          success_url: paymentLink.redirect_url, // Also add to metadata for backward compatibility
        },
        // expiresIn: 300 (5 minutes) - inherited from default
      });
      
      console.log(`Payment created from reusable link ${paymentLink.id}:`);
      console.log(`- Payment expires: ${payment.expires_at.toISOString()} (5 minutes)`);
      console.log(`- Payment link expires: ${paymentLink.expires_at || 'Never'} (reusable until then)`);

      // Check if client wants JSON response
      const wantsJson = req.headers.accept?.includes('application/json') || req.query.format === 'json';
      
      if (wantsJson) {
        // Return payment data for frontend to handle
        res.json({
          success: true,
          data: payment,
          redirect_url: `/checkout/${payment.id}`
        });
      } else {
        // Legacy behavior: redirect to checkout page
        res.redirect(`/checkout/${payment.id}`);
      }
    } catch (error) {
      console.error("Error handling payment link access:", error);
      
      // Check if client wants JSON response
      const wantsJson = req.headers.accept?.includes('application/json') || req.query.format === 'json';
      
      if (wantsJson) {
        res.status(500).json({
          success: false,
          error: "Internal server error"
        });
      } else {
        res.status(500).send(`
          <html>
            <head><title>Error</title></head>
            <body style="font-family: Arial, sans-serif; text-align: center; padding: 50px;">
              <h1>Error</h1>
              <p>Something went wrong. Please try again later.</p>
            </body>
          </html>
        `);
      }
    }
  };
}
