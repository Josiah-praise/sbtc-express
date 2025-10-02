import { Database, getDatabase } from "../utils/database";

export interface SettingsCategory {
  account: AccountSettings;
  security: SecuritySettings;
  payments: PaymentSettings;
  notifications: NotificationSettings;
}

export interface AccountSettings {
  businessName: string;
  email: string;
  website?: string;
  description?: string;
  logo?: string;
  timezone: string;
  currency: string;
}

export interface SecuritySettings {
  twoFactorEnabled: boolean;
  sessionTimeout: number; // hours
  ipWhitelist: string;
  requireStrongPasswords: boolean;
  auditLogsEnabled: boolean;
  maxApiKeys: number;
}

export interface PaymentSettings {
  minAmount: number; // satoshis
  maxAmount: number; // satoshis
  defaultCurrency: string;
  paymentTimeout: number; // seconds
  autoRefund: boolean;
  requireConfirmations: number;
  testMode: boolean;
}

export interface NotificationSettings {
  emailPayments: boolean;
  emailWebhooks: boolean;
  emailReports: boolean;
  emailSecurity: boolean;
  pushPayments: boolean;
  pushWebhooks: boolean;
  webhookRetries: number;
  dailyReports: boolean;
}

export interface ApiKeyDetails {
  id: string;
  merchant_id: string;
  name: string;
  key_hash: string;
  permissions: string;
  description?: string;
  last_used_at?: string;
  last_used_ip?: string;
  is_active: boolean;
  created_at: string;
}

export interface SecurityLog {
  id: number;
  merchant_id: string;
  event_type: string;
  event_description?: string;
  ip_address?: string;
  user_agent?: string;
  metadata?: string;
  created_at: string;
}

/**
 * Settings Model for sBTC Express
 * Open-source settings management for the payment platform
 */
export class Settings {
  private db: Database;

  constructor() {
    this.db = getDatabase();
  }

  /**
   * Get settings for a specific category
   */
  async getSettings<T extends keyof SettingsCategory>(
    merchantId: string,
    category: T
  ): Promise<SettingsCategory[T] | null> {
    try {
      const result = (await this.db.get(
        `
        SELECT settings 
        FROM merchant_settings 
        WHERE merchant_id = ? AND category = ?
      `,
        [merchantId, category]
      )) as { settings: string } | undefined;

      if (!result) {
        return null;
      }

      return JSON.parse(result.settings) as SettingsCategory[T];
    } catch (error) {
      console.error(`Error getting ${category} settings:`, error);
      throw error;
    }
  }

  /**
   * Update settings for a specific category
   */
  async updateSettings<T extends keyof SettingsCategory>(
    merchantId: string,
    category: T,
    settings: Partial<SettingsCategory[T]>
  ): Promise<void> {
    try {
      // Get current settings
      const currentSettings =
        (await this.getSettings(merchantId, category)) || {};

      // Merge with new settings
      const updatedSettings = { ...currentSettings, ...settings };

      await this.db.run(
        `
        INSERT OR REPLACE INTO merchant_settings 
        (merchant_id, category, settings, updated_at)
        VALUES (?, ?, ?, datetime('now'))
      `,
        [merchantId, category, JSON.stringify(updatedSettings)]
      );

      // Log the settings change
      await this.logSecurityEvent(
        merchantId,
        "settings_change",
        `Updated ${category} settings`,
        undefined,
        undefined,
        {
          category,
          changes: Object.keys(settings),
        }
      );
    } catch (error) {
      console.error(`Error updating ${category} settings:`, error);
      throw error;
    }
  }

  /**
   * Get all API keys for a merchant
   */
  async getApiKeys(merchantId: string): Promise<ApiKeyDetails[]> {
    try {
      const results = await this.db.all(
        `
        SELECT 
          id, 
          merchant_id, 
          name, 
          key_hash, 
          is_active, 
          created_at,
          last_used_at,
          expires_at,
          NULL as permissions,
          NULL as description,
          NULL as last_used_ip
        FROM api_keys
        WHERE merchant_id = ?
        ORDER BY created_at DESC
        `,
        [merchantId]
      );

      return results as ApiKeyDetails[];
    } catch (error) {
      console.error("Error getting API keys:", error);
      throw error;
    }
  }

  /**
   * Update API key details
   */
  async updateApiKey(
    merchantId: string,
    keyId: string,
    updates: Partial<
      Pick<ApiKeyDetails, "name" | "permissions" | "description" | "is_active">
    >
  ): Promise<void> {
    try {
      const setParts = [];
      const values = [];

      if (updates.name !== undefined) {
        setParts.push("name = ?");
        values.push(updates.name);
      }
      if (updates.permissions !== undefined) {
        setParts.push("permissions = ?");
        values.push(updates.permissions);
      }
      if (updates.description !== undefined) {
        setParts.push("description = ?");
        values.push(updates.description);
      }
      if (updates.is_active !== undefined) {
        setParts.push("is_active = ?");
        values.push(updates.is_active ? 1 : 0);
      }

      if (setParts.length === 0) {
        return;
      }

      values.push(merchantId, keyId);

      await this.db.run(
        `
        UPDATE api_keys 
  SET ${setParts.join(", ")}
        WHERE merchant_id = ? AND id = ?
      `,
        values
      );

      // Log the API key change
      await this.logSecurityEvent(
        merchantId,
        "api_key_updated",
        `Updated API key: ${keyId}`,
        undefined,
        undefined,
        {
          keyId,
          changes: Object.keys(updates),
        }
      );
    } catch (error) {
      console.error("Error updating API key:", error);
      throw error;
    }
  }

  /**
   * Record API key usage
   */
  async recordApiKeyUsage(keyId: string, ipAddress?: string): Promise<void> {
    try {
      await this.db.run(
        `
        UPDATE api_keys
        SET last_used_at = datetime('now')
        WHERE id = ?
        `,
        [keyId]
      );
    } catch (error) {
      console.error("Error recording API key usage:", error);
      // Don't throw - this shouldn't break the main flow
    }
  }

  /**
   * Log security events for audit trail
   */
  async logSecurityEvent(
    merchantId: string,
    eventType: string,
    description?: string,
    ipAddress?: string,
    userAgent?: string,
    metadata?: any
  ): Promise<void> {
    try {
      await this.db.run(
        `
        INSERT INTO security_logs 
        (merchant_id, event_type, event_description, ip_address, user_agent, metadata)
        VALUES (?, ?, ?, ?, ?, ?)
      `,
        [
          merchantId,
          eventType,
          description || null,
          ipAddress || null,
          userAgent || null,
          metadata ? JSON.stringify(metadata) : null,
        ]
      );
    } catch (error) {
      console.error("Error logging security event:", error);
      // Don't throw - logging failures shouldn't break main functionality
    }
  }

  /**
   * Get security logs for a merchant
   */
  async getSecurityLogs(
    merchantId: string,
    options: {
      limit?: number;
      offset?: number;
      eventType?: string;
      from?: string;
      to?: string;
    } = {}
  ): Promise<SecurityLog[]> {
    try {
      const { limit = 50, offset = 0, eventType, from, to } = options;

      let query = `
        SELECT id, merchant_id, event_type, event_description, 
               ip_address, user_agent, metadata, created_at
        FROM security_logs 
        WHERE merchant_id = ?
      `;
      const params: any[] = [merchantId];

      if (eventType) {
        query += ` AND event_type = ?`;
        params.push(eventType);
      }

      if (from) {
        query += ` AND created_at >= ?`;
        params.push(from);
      }

      if (to) {
        query += ` AND created_at <= ?`;
        params.push(to);
      }

      query += ` ORDER BY created_at DESC LIMIT ? OFFSET ?`;
      params.push(limit.toString(), offset.toString());

      const results = await this.db.all(query, params);
      return results as SecurityLog[];
    } catch (error) {
      console.error("Error getting security logs:", error);
      throw error;
    }
  }

  /**
   * Initialize default settings for a new merchant
   */
  async initializeDefaultSettings(
    merchantId: string,
    merchantData: { name?: string; email?: string }
  ): Promise<void> {
    try {
      const categories: (keyof SettingsCategory)[] = [
        "account",
        "security",
        "payments",
        "notifications",
      ];

      for (const category of categories) {
        const existing = await this.getSettings(merchantId, category);
        if (!existing) {
          await this.createDefaultSettings(merchantId, category, merchantData);
        }
      }
    } catch (error) {
      console.error("Error initializing default settings:", error);
      throw error;
    }
  }

  private async createDefaultSettings(
    merchantId: string,
    category: keyof SettingsCategory,
    merchantData: { name?: string; email?: string }
  ): Promise<void> {
    const defaults = {
      account: {
        businessName: merchantData.name || "My Business",
        email: merchantData.email || "",
        website: "",
        description: "Open-source sBTC payment processing",
        logo: "",
        timezone: "UTC",
        currency: "sats",
      },
      security: {
        twoFactorEnabled: false,
        sessionTimeout: 24,
        ipWhitelist: "",
        requireStrongPasswords: true,
        auditLogsEnabled: true,
        maxApiKeys: 10,
      },
      payments: {
        minAmount: 1000, // 0.00001 sBTC
        maxAmount: 100000000, // 1 sBTC
        defaultCurrency: "sats",
        paymentTimeout: 3600, // 1 hour
        autoRefund: false,
        requireConfirmations: 3,
        testMode: true,
      },
      notifications: {
        emailPayments: true,
        emailWebhooks: false,
        emailReports: true,
        emailSecurity: true,
        pushPayments: true,
        pushWebhooks: true,
        webhookRetries: 3,
        dailyReports: false,
      },
    };

    await this.db.run(
      `
      INSERT INTO merchant_settings (merchant_id, category, settings)
      VALUES (?, ?, ?)
    `,
      [merchantId, category, JSON.stringify(defaults[category])]
    );
  }
}
