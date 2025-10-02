import { Request, Response } from "express";
import { Settings, SettingsCategory } from "../models/Settings";
import crypto from "crypto";
import bcrypt from "bcryptjs";

// Extend Express Request type to include merchant (following existing pattern)
declare global {
  namespace Express {
    interface Request {
      merchant?: any;
      user?: any; // Add user for compatibility
    }
  }
}

/**
 * Settings Controller for sBTC Express
 * Handles all merchant settings management for the open-source payment platform
 */
export class SettingsController {
  private settings: Settings;

  constructor() {
    this.settings = new Settings();
  }

  /**
   * Helper method to get merchant ID from request
   */
  private getMerchantId(req: Request): string | null {
    return req.merchant?.id || req.user?.id || null;
  }

  /**
   * Helper method to check authentication
   */
  private checkAuth(req: Request, res: Response): string | null {
    const merchantId = this.getMerchantId(req);

    // Debug logging in development
    if (process.env.NODE_ENV !== "production") {
      console.log(
        "SettingsController.checkAuth - merchant object:",
        req.merchant
      );
      console.log(
        "SettingsController.checkAuth - extracted merchantId:",
        merchantId
      );
    }

    if (!merchantId) {
      res.status(401).json({
        success: false,
        error: { code: "UNAUTHORIZED", message: "Authentication required" },
      });
      return null;
    }
    return merchantId;
  }

  /**
   * GET /api/v1/settings/account
   * Get merchant account settings
   */
  async getAccountSettings(req: Request, res: Response): Promise<void> {
    try {
      const merchantId = this.checkAuth(req, res);
      if (!merchantId) return;

      const accountSettings = await this.settings.getSettings(
        merchantId,
        "account"
      );

      if (!accountSettings) {
        // Initialize default settings if they don't exist
        await this.settings.initializeDefaultSettings(merchantId, {
          name: req.merchant?.name || req.user?.name,
          email: req.merchant?.email || req.user?.email,
        });
        const newSettings = await this.settings.getSettings(
          merchantId,
          "account"
        );

        res.json({
          success: true,
          data: newSettings,
        });
        return;
      }

      res.json({
        success: true,
        data: accountSettings,
      });
    } catch (error) {
      console.error("Error getting account settings:", error);
      res.status(500).json({
        success: false,
        error: {
          code: "INTERNAL_ERROR",
          message: "Failed to retrieve account settings",
        },
      });
    }
  }

  /**
   * PUT /api/v1/settings/account
   * Update merchant account settings
   */
  async updateAccountSettings(req: Request, res: Response): Promise<void> {
    try {
      const merchantId = this.checkAuth(req, res);
      if (!merchantId) return;

      const updates = req.body;

      // Validate required fields
      if (updates.businessName && updates.businessName.length > 100) {
        res.status(400).json({
          success: false,
          error: {
            code: "VALIDATION_ERROR",
            message: "Business name too long",
          },
        });
        return;
      }

      if (updates.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(updates.email)) {
        res.status(400).json({
          success: false,
          error: { code: "VALIDATION_ERROR", message: "Invalid email format" },
        });
        return;
      }

      // Validate timezone (basic IANA format or UTC)
      if (updates.timezone) {
        const tz = String(updates.timezone);
        const isValidTz =
          tz === "UTC" || /^[A-Za-z_]+\/[A-Za-z_]+(?:\/[A-Za-z_]+)?$/.test(tz);
        if (!isValidTz) {
          res.status(400).json({
            success: false,
            error: {
              code: "VALIDATION_ERROR",
              message: "Invalid timezone format",
            },
          });
          return;
        }
      }

      // Validate date_format (allow common formats)
      if (updates.date_format) {
        const allowed = new Set([
          "YYYY-MM-DD",
          "MM/DD/YYYY",
          "DD/MM/YYYY",
          "DD MMM YYYY",
        ]);
        if (!allowed.has(String(updates.date_format))) {
          res.status(400).json({
            success: false,
            error: { code: "VALIDATION_ERROR", message: "Invalid date format" },
          });
          return;
        }
      }

      await this.settings.updateSettings(merchantId, "account", updates);

      const updatedSettings = await this.settings.getSettings(
        merchantId,
        "account"
      );

      res.json({
        success: true,
        data: updatedSettings,
      });
    } catch (error) {
      console.error("Error updating account settings:", error);
      res.status(500).json({
        success: false,
        error: {
          code: "INTERNAL_ERROR",
          message: "Failed to update account settings",
        },
      });
    }
  }

  /**
   * GET /api/v1/settings/security
   * Get merchant security settings
   */
  async getSecuritySettings(req: Request, res: Response): Promise<void> {
    try {
      const merchantId = this.checkAuth(req, res);
      if (!merchantId) return;

      const securitySettings = await this.settings.getSettings(
        merchantId,
        "security"
      );

      res.json({
        success: true,
        data: securitySettings,
      });
    } catch (error) {
      console.error("Error getting security settings:", error);
      res.status(500).json({
        success: false,
        error: {
          code: "INTERNAL_ERROR",
          message: "Failed to retrieve security settings",
        },
      });
    }
  }

  /**
   * PUT /api/v1/settings/security
   * Update merchant security settings
   */
  async updateSecuritySettings(req: Request, res: Response): Promise<void> {
    try {
      const merchantId = this.checkAuth(req, res);
      if (!merchantId) return;

      const updates = req.body;

      // Validate security settings
      if (
        updates.sessionTimeout &&
        ![1, 8, 24, 168].includes(Number(updates.sessionTimeout))
      ) {
        res.status(400).json({
          success: false,
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid session timeout value",
          },
        });
        return;
      }

      await this.settings.updateSettings(merchantId, "security", updates);

      const updatedSettings = await this.settings.getSettings(
        merchantId,
        "security"
      );

      res.json({
        success: true,
        data: updatedSettings,
      });
    } catch (error) {
      console.error("Error updating security settings:", error);
      res.status(500).json({
        success: false,
        error: {
          code: "INTERNAL_ERROR",
          message: "Failed to update security settings",
        },
      });
    }
  }

  /**
   * GET /api/v1/settings/payments
   * Get merchant payment settings
   */
  async getPaymentSettings(req: Request, res: Response): Promise<void> {
    try {
      const merchantId = this.checkAuth(req, res);
      if (!merchantId) return;

      const paymentSettings = await this.settings.getSettings(
        merchantId,
        "payments"
      );

      res.json({
        success: true,
        data: paymentSettings,
      });
    } catch (error) {
      console.error("Error getting payment settings:", error);
      res.status(500).json({
        success: false,
        error: {
          code: "INTERNAL_ERROR",
          message: "Failed to retrieve payment settings",
        },
      });
    }
  }

  /**
   * PUT /api/v1/settings/payments
   * Update merchant payment settings
   */
  async updatePaymentSettings(req: Request, res: Response): Promise<void> {
    try {
      const merchantId = this.checkAuth(req, res);
      if (!merchantId) return;

      const updates = req.body;

      // Validate payment settings
      if (updates.minAmount && updates.minAmount < 1) {
        res.status(400).json({
          success: false,
          error: {
            code: "VALIDATION_ERROR",
            message: "Minimum amount must be at least 1 satoshi",
          },
        });
        return;
      }

      if (updates.maxAmount && updates.maxAmount > 2100000000000000) {
        res.status(400).json({
          success: false,
          error: {
            code: "VALIDATION_ERROR",
            message: "Maximum amount exceeds sBTC supply limit",
          },
        });
        return;
      }

      if (
        updates.minAmount &&
        updates.maxAmount &&
        updates.minAmount >= updates.maxAmount
      ) {
        res.status(400).json({
          success: false,
          error: {
            code: "VALIDATION_ERROR",
            message: "Minimum amount must be less than maximum amount",
          },
        });
        return;
      }

      await this.settings.updateSettings(merchantId, "payments", updates);

      const updatedSettings = await this.settings.getSettings(
        merchantId,
        "payments"
      );

      res.json({
        success: true,
        data: updatedSettings,
      });
    } catch (error) {
      console.error("Error updating payment settings:", error);
      res.status(500).json({
        success: false,
        error: {
          code: "INTERNAL_ERROR",
          message: "Failed to update payment settings",
        },
      });
    }
  }

  /**
   * GET /api/v1/settings/notifications
   * Get merchant notification settings
   */
  async getNotificationSettings(req: Request, res: Response): Promise<void> {
    try {
      const merchantId = this.checkAuth(req, res);
      if (!merchantId) return;

      const notificationSettings = await this.settings.getSettings(
        merchantId,
        "notifications"
      );

      res.json({
        success: true,
        data: notificationSettings,
      });
    } catch (error) {
      console.error("Error getting notification settings:", error);
      res.status(500).json({
        success: false,
        error: {
          code: "INTERNAL_ERROR",
          message: "Failed to retrieve notification settings",
        },
      });
    }
  }

  /**
   * PUT /api/v1/settings/notifications
   * Update merchant notification settings
   */
  async updateNotificationSettings(req: Request, res: Response): Promise<void> {
    try {
      const merchantId = this.checkAuth(req, res);
      if (!merchantId) return;

      const updates = req.body;

      // Validate webhook retry count
      if (
        updates.webhookRetries &&
        (updates.webhookRetries < 1 || updates.webhookRetries > 10)
      ) {
        res.status(400).json({
          success: false,
          error: {
            code: "VALIDATION_ERROR",
            message: "Webhook retries must be between 1 and 10",
          },
        });
        return;
      }

      await this.settings.updateSettings(merchantId, "notifications", updates);

      const updatedSettings = await this.settings.getSettings(
        merchantId,
        "notifications"
      );

      res.json({
        success: true,
        data: updatedSettings,
      });
    } catch (error) {
      console.error("Error updating notification settings:", error);
      res.status(500).json({
        success: false,
        error: {
          code: "INTERNAL_ERROR",
          message: "Failed to update notification settings",
        },
      });
    }
  }

  /**
   * GET /api/v1/settings/api-keys
   * Get merchant API keys
   */
  async getApiKeys(req: Request, res: Response): Promise<void> {
    try {
      const merchantId = this.checkAuth(req, res);
      if (!merchantId) return;

      const apiKeys = await this.settings.getApiKeys(merchantId);

      // Remove sensitive key_hash from response
      const sanitizedKeys = apiKeys.map((key) => ({
        ...key,
        key_hash: undefined,
        key: key.key_hash ? `${key.key_hash.substring(0, 12)}...` : "sk_***",
      }));

      res.json({
        success: true,
        data: sanitizedKeys,
      });
    } catch (error) {
      console.error("Error getting API keys:", error);
      res.status(500).json({
        success: false,
        error: {
          code: "INTERNAL_ERROR",
          message: "Failed to retrieve API keys",
        },
      });
    }
  }

  /**
   * POST /api/v1/settings/api-keys
   * Create a new API key
   */
  async createApiKey(req: Request, res: Response): Promise<void> {
    try {
      const merchantId = this.checkAuth(req, res);
      if (!merchantId) return;

      const { name, description, permissions = "read,write" } = req.body;

      if (!name || name.length < 1 || name.length > 50) {
        res.status(400).json({
          success: false,
          error: {
            code: "VALIDATION_ERROR",
            message: "API key name must be between 1 and 50 characters",
          },
        });
        return;
      }

      // Check if merchant has reached API key limit
      const existingKeys = await this.settings.getApiKeys(merchantId);
      const securitySettings = await this.settings.getSettings(
        merchantId,
        "security"
      );
      const maxKeys = securitySettings?.maxApiKeys || 10;

      if (existingKeys.length >= maxKeys) {
        res.status(400).json({
          success: false,
          error: {
            code: "LIMIT_EXCEEDED",
            message: `Maximum of ${maxKeys} API keys allowed`,
          },
        });
        return;
      }

      // Generate new API key
      const keyId = crypto.randomUUID();
      const apiKey = `sk_${
        process.env.NODE_ENV === "production" ? "live" : "test"
      }_${crypto.randomBytes(16).toString("hex")}`;
      const keyHash = await bcrypt.hash(apiKey, 10);

      // Insert into database (align with current schema)
      const { getDatabase } = await import("../utils/database");
      const db = getDatabase();
      await db.run(
        `
        INSERT INTO api_keys (id, merchant_id, name, key_hash, is_active)
        VALUES (?, ?, ?, ?, ?)
      `,
        [keyId, merchantId, name, keyHash, true]
      );

      // Log the API key creation
      await this.settings.logSecurityEvent(
        merchantId,
        "api_key_created",
        `Created API key: ${name}`,
        req.ip,
        req.get("User-Agent"),
        { keyId, permissions }
      );

      // Normalize permissions to array for response
      const permsArray = Array.isArray(permissions)
        ? permissions
        : String(permissions)
            .split(",")
            .map((p) => p.trim())
            .filter(Boolean);

      res.json({
        success: true,
        data: {
          id: keyId,
          name,
          key: apiKey, // Only returned once during creation
          permissions: permsArray,
          description,
          created_at: new Date().toISOString(),
        },
      });
    } catch (error) {
      console.error("Error creating API key:", error);
      res.status(500).json({
        success: false,
        error: { code: "INTERNAL_ERROR", message: "Failed to create API key" },
      });
    }
  }

  /**
   * PUT /api/v1/settings/api-keys/:keyId
   * Update an API key
   */
  async updateApiKey(req: Request, res: Response): Promise<void> {
    try {
      const merchantId = this.checkAuth(req, res);
      const keyId = req.params.keyId;
      if (!merchantId) return;

      const { name, description, permissions, is_active } = req.body;
      const updates: any = {};

      if (name !== undefined) updates.name = name;
      if (description !== undefined) updates.description = description;
      if (permissions !== undefined)
        updates.permissions = Array.isArray(permissions)
          ? permissions.join(",")
          : permissions;
      if (is_active !== undefined) updates.is_active = is_active;

      await this.settings.updateApiKey(merchantId, keyId, updates);

      res.json({
        success: true,
        data: { message: "API key updated successfully" },
      });
    } catch (error) {
      console.error("Error updating API key:", error);
      res.status(500).json({
        success: false,
        error: { code: "INTERNAL_ERROR", message: "Failed to update API key" },
      });
    }
  }

  /**
   * DELETE /api/v1/settings/api-keys/:keyId
   * Delete an API key
   */
  async deleteApiKey(req: Request, res: Response): Promise<void> {
    try {
      const merchantId = this.checkAuth(req, res);
      const keyId = req.params.keyId;
      if (!merchantId) return;

      const { getDatabase } = await import("../utils/database");
      const db = getDatabase();

      const result = await db.run(
        `
        DELETE FROM api_keys 
        WHERE id = ? AND merchant_id = ?
      `,
        [keyId, merchantId]
      );

      if (result.changes === 0) {
        res.status(404).json({
          success: false,
          error: { code: "NOT_FOUND", message: "API key not found" },
        });
        return;
      }

      // Log the API key deletion
      await this.settings.logSecurityEvent(
        merchantId,
        "api_key_deleted",
        `Deleted API key: ${keyId}`,
        req.ip,
        req.get("User-Agent"),
        { keyId }
      );

      res.json({
        success: true,
        data: { message: "API key deleted successfully" },
      });
    } catch (error) {
      console.error("Error deleting API key:", error);
      res.status(500).json({
        success: false,
        error: { code: "INTERNAL_ERROR", message: "Failed to delete API key" },
      });
    }
  }

  /**
   * GET /api/v1/settings/security/logs
   * Get security audit logs
   */
  async getSecurityLogs(req: Request, res: Response): Promise<void> {
    try {
      const merchantId = this.checkAuth(req, res);
      if (!merchantId) return;

      const { page = 1, limit = 50, event_type, from, to } = req.query;

      const offset = (Number(page) - 1) * Number(limit);

      const logs = await this.settings.getSecurityLogs(merchantId, {
        limit: Number(limit),
        offset,
        eventType: event_type as string,
        from: from as string,
        to: to as string,
      });

      res.json({
        success: true,
        data: {
          logs,
          pagination: {
            page: Number(page),
            limit: Number(limit),
            total: logs.length, // In a real implementation, you'd get the total count
          },
        },
      });
    } catch (error) {
      console.error("Error getting security logs:", error);
      res.status(500).json({
        success: false,
        error: {
          code: "INTERNAL_ERROR",
          message: "Failed to retrieve security logs",
        },
      });
    }
  }
}
