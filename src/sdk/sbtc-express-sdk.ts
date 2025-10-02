/**
 * sBTC Express SDK - Stripe-like client for sBTC payments
 *
 * Provides a simple, Stripe-inspired interface for merchants to integrate
 * sBTC payments into their applications.
 */

import crypto from "crypto";

export interface SbtcExpressConfig {
  apiKey: string;
  baseUrl?: string;
  timeout?: number;
}

export interface CreatePaymentParams {
  amount: number; // Amount in satoshis (minimum 1 sat). Customer must send AT LEAST this amount for payment to be confirmed.
  currency?: string;
  description?: string;
  metadata?: Record<string, any>;
  redirect_url?: string; // URL to redirect to after payment confirmation
  expires_in?: number; // Payment expiry in seconds (default: 300 seconds/5 minutes)
  // Legacy fields for backward compatibility
  success_url?: string;
  cancel_url?: string;
}

export interface CreatePaymentLinkParams {
  name: string;
  description?: string;
  amount: number;
  currency?: string;
  active?: boolean;
  metadata?: Record<string, any>;
}

export interface ListParams {
  limit?: number;
  starting_after?: string;
  ending_before?: string;
}

export interface Payment {
  id: string;
  merchant_id: string;
  amount: number; // DEPRECATED: use expected_amount. Amount originally requested by merchant.
  expected_amount?: number; // Minimum amount required for payment confirmation (in satoshis)
  received_amount?: number; // Actual amount received from customer (null until payment detected)
  currency: string;
  status: "pending" | "detected" | "confirmed" | "failed" | "expired";
  description?: string;
  metadata?: Record<string, any>;
  payment_address: string;
  hosted_checkout_url?: string;
  redirect_url?: string; // Optional redirect URL after payment confirmation
  archived?: boolean; // Whether payment is archived (hidden from dashboard)
  deleted?: boolean; // Whether payment is deleted
  archived_at?: string; // When payment was archived
  deleted_at?: string; // When payment was deleted
  expires_at: string;
  confirmed_at?: string;
  created_at: string;
  updated_at: string;
  // Legacy fields for backward compatibility
  success_url?: string;
  cancel_url?: string;
}

export interface PaymentLink {
  id: string;
  name: string;
  description?: string;
  amount: number;
  currency: string;
  active: boolean;
  url: string;
  metadata?: Record<string, any>;
  created_at: string;
  updated_at: string;
}

export interface PaymentStats {
  total_payments: number;
  successful_payments: number;
  total_amount: number;
  successful_amount: number;
  success_rate: number;
}

export interface ListResponse<T> {
  data: T[];
  has_more: boolean;
  object: "list";
}

// Webhook endpoints types (Phase 1)
export interface CreateWebhookEndpointParams {
  url: string;
  enabled_events: string[];
  description?: string;
  enabled?: boolean;
}

export interface UpdateWebhookEndpointParams {
  url?: string;
  enabled_events?: string[];
  description?: string;
  enabled?: boolean;
}

export interface WebhookEndpoint {
  id: string;
  merchant_id: string;
  url: string;
  events: string[];
  description?: string;
  secret: string;
  enabled: boolean;
  created_at: string;
  updated_at: string;
}

export interface WebhookTestResult {
  test_sent: boolean;
  endpoint_responded: boolean;
  event_id: string;
  message: string;
}

export interface WebhookRollSecretResult {
  secret: string;
}

export interface WebhookDelivery {
  id: string | number;
  event_type: string;
  response_status: number;
  response_time: number;
  delivered_at: string;
  created_at: string;
}

// Settings types (Phase 2)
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
  sessionTimeout: number;
  ipWhitelist: string;
  requireStrongPasswords: boolean;
  auditLogsEnabled: boolean;
  maxApiKeys: number;
}

export interface PaymentSettings {
  minAmount: number;
  maxAmount: number;
  defaultCurrency: string;
  paymentTimeout: number;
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

export interface SdkApiKey {
  id: string;
  name: string;
  key?: string; // only present on creation
  is_active: boolean;
  created_at: string;
  last_used_at?: string;
  permissions?: string[];
  description?: string;
}

export interface SecurityLogEntry {
  id: number | string;
  merchant_id: string;
  event_type: string;
  event_description?: string;
  ip_address?: string;
  user_agent?: string;
  metadata?: string;
  created_at: string;
}

export interface Pagination {
  page: number;
  limit: number;
  total?: number;
}

export interface SecurityLogsResponse {
  logs: SecurityLogEntry[];
  pagination: Pagination;
}

// Withdrawal types
export interface CreateWithdrawalParams {
  amount: number; // Amount in satoshis
  destination_address: string; // sBTC address to send to  
  description?: string; // Optional description
}

export interface Withdrawal {
  id: string; // wth_abc123
  merchant_id: string;
  amount: number; // Amount in satoshis
  destination_address: string; // sBTC address to send to
  description?: string; // Optional description  
  status: "pending" | "processing" | "confirmed" | "failed";
  transaction_hash?: string; // Bitcoin transaction hash (when processed)
  fee_amount: number; // Network fee charged
  net_amount: number; // Amount after fees (amount - fee_amount)
  failure_reason?: string; // Why withdrawal failed (if applicable)
  requested_at: string; // When withdrawal was requested
  processed_at?: string; // When withdrawal was sent
  confirmed_at?: string; // When withdrawal was confirmed on-chain
  created_at: string;
  updated_at: string;
}

export interface WithdrawalStats {
  total_withdrawals: number;
  pending_withdrawals: number;
  confirmed_withdrawals: number;
  failed_withdrawals: number;
  total_amount: number;
  pending_amount: number;
  confirmed_amount: number;
  failed_amount: number;
}

export interface CalculateFeesParams {
  amount: number; // Amount in satoshis
  destination_address: string;
}

export interface CalculateFeesResult {
  amount: number; // Original amount
  fee_amount: number; // Network fee
  net_amount: number; // Amount after fees
  estimated_confirmation_time: string; // e.g. "10-30 minutes"
}

export interface Balance {
  current: number; // Current balance in satoshis
  available: number; // Available for withdrawal (current - pending)
  pending: number; // Amount tied up in pending withdrawals
  currency: "sbtc";
  last_updated: string;
}

// Auth and Dashboard types (Phase 3)
export interface AuthTokens {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  expires_at: string;
}

export interface AuthMerchant {
  id: string;
  email: string;
  name?: string;
  business_name?: string;
  webhook_url?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface AuthResponse {
  merchant: AuthMerchant;
  tokens: AuthTokens;
}

export interface DashboardOverview {
  total_revenue: number;
  total_payments: number;
  successful_payments: number;
  pending_payments: number;
  recent_payments: Array<{
    id: string;
    amount: number;
    currency: string;
    status: Payment["status"];
    description?: string;
    created_at: string;
  }>;
}

export interface RecentPayment {
  id: string;
  amount: number;
  currency: string;
  status: Payment["status"];
  description?: string;
  created_at: string;
}

export class SbtcExpressError extends Error {
  public type: string;
  public code?: string;
  public statusCode?: number;
  public details?: any;
  public requestId?: string;
  public retryable: boolean;

  constructor(
    message: string,
    type: string = "api_error",
    code?: string,
    statusCode?: number,
    details?: any,
    retryable: boolean = false
  ) {
    super(message);
    this.name = "SbtcExpressError";
    this.type = type;
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
    this.retryable = retryable;
  }

  /**
   * Create a validation error
   */
  static validation(message: string, code?: string, details?: any): SbtcExpressError {
    return new SbtcExpressError(message, "validation_error", code, 400, details, false);
  }

  /**
   * Create a network error (usually retryable)
   */
  static network(message: string, details?: any): SbtcExpressError {
    return new SbtcExpressError(message, "network_error", "NETWORK_ERROR", undefined, details, true);
  }

  /**
   * Create an authentication error
   */
  static authentication(message: string, code?: string): SbtcExpressError {
    return new SbtcExpressError(message, "authentication_error", code, 401, undefined, false);
  }

  /**
   * Create a rate limit error (retryable after delay)
   */
  static rateLimit(message: string, retryAfter?: number): SbtcExpressError {
    return new SbtcExpressError(
      message, 
      "rate_limit_error", 
      "RATE_LIMITED", 
      429, 
      { retry_after: retryAfter },
      true
    );
  }

  /**
   * Create a server error (usually retryable)
   */
  static server(message: string, statusCode: number = 500, details?: any): SbtcExpressError {
    return new SbtcExpressError(
      message,
      "server_error", 
      "SERVER_ERROR", 
      statusCode, 
      details,
      statusCode >= 500 // 5xx errors are typically retryable
    );
  }

  /**
   * Create a timeout error (retryable)
   */
  static timeout(message: string = "Request timeout"): SbtcExpressError {
    return new SbtcExpressError(message, "timeout_error", "TIMEOUT", 408, undefined, true);
  }

  /**
   * Check if this error indicates insufficient balance
   */
  get isInsufficientBalance(): boolean {
    return this.code === "INSUFFICIENT_BALANCE";
  }

  /**
   * Check if this error is a validation error
   */
  get isValidationError(): boolean {
    return this.type === "validation_error";
  }

  /**
   * Check if this error is an authentication error
   */
  get isAuthError(): boolean {
    return this.type === "authentication_error";
  }

  /**
   * Check if this error suggests the user should retry
   */
  get shouldRetry(): boolean {
    return this.retryable && (
      this.type === "network_error" || 
      this.type === "timeout_error" || 
      this.type === "rate_limit_error" ||
      (this.type === "server_error" && (this.statusCode || 0) >= 500)
    );
  }

  /**
   * Get retry delay in milliseconds (if applicable)
   */
  get retryDelay(): number {
    if (this.type === "rate_limit_error" && this.details?.retry_after) {
      return this.details.retry_after * 1000; // Convert seconds to ms
    }
    if (this.shouldRetry) {
      // Exponential backoff: start with 1 second
      return 1000;
    }
    return 0;
  }

  /**
   * Convert to a user-friendly message
   */
  toUserMessage(): string {
    switch (this.type) {
      case "validation_error":
        return this.message;
      case "authentication_error":
        return "Authentication failed. Please check your API key.";
      case "rate_limit_error":
        return "Too many requests. Please wait before trying again.";
      case "network_error":
        return "Network connection failed. Please check your internet connection and try again.";
      case "timeout_error":
        return "Request timed out. Please try again.";
      case "server_error":
        return "Server error occurred. Please try again later.";
      default:
        return this.message;
    }
  }
}

export class SbtcExpress {
  private apiKey: string;
  private baseUrl: string;
  private timeout: number;
  private jwtTokens?: AuthTokens;

  constructor(apiKey: string, config?: Partial<SbtcExpressConfig>) {
    if (!apiKey) {
      throw SbtcExpressError.authentication("API key is required", "MISSING_API_KEY");
    }

    // Validate API key format
    if (typeof apiKey !== "string" || apiKey.trim().length === 0) {
      throw SbtcExpressError.authentication("API key must be a non-empty string", "INVALID_API_KEY_FORMAT");
    }

    this.apiKey = apiKey.trim();
    this.baseUrl = config?.baseUrl || process.env.SDK_DEFAULT_ENDPOINT || "http://localhost:3001/api/v1";
    this.timeout = Math.min(Math.max(config?.timeout || 30000, 1000), 300000); // 1s to 5min range

    // Validate baseUrl format
    try {
      new URL(this.baseUrl);
    } catch {
      throw SbtcExpressError.validation(
        "Invalid base URL format", 
        "INVALID_BASE_URL", 
        { baseUrl: this.baseUrl }
      );
    }
  }

  // Payment operations
  public payments = {
    /**
     * Create a new payment
     * 
     * IMPORTANT: The amount parameter represents the MINIMUM amount required.
     * Customers must send AT LEAST this amount for the payment to be confirmed.
     * If they send more, the merchant receives the full amount sent.
     * If they send less, the payment will remain pending and eventually expire.
     */
    create: async (params: CreatePaymentParams): Promise<Payment> => {
      // Comprehensive validation
      if (!params || typeof params !== "object") {
        throw SbtcExpressError.validation(
          "Payment parameters are required", 
          "MISSING_PARAMS"
        );
      }

      // Validate amount
      if (!params.amount || params.amount < 1) {
        throw SbtcExpressError.validation(
          "Payment amount must be at least 1 satoshi",
          "INVALID_AMOUNT",
          { amount: params.amount, minimum: 1 }
        );
      }
      
      if (!Number.isInteger(params.amount)) {
        throw SbtcExpressError.validation(
          "Payment amount must be a whole number (satoshis only, no decimals)",
          "INVALID_AMOUNT_DECIMALS",
          { amount: params.amount }
        );
      }

      // Validate amount upper bound
      if (params.amount > 21_000_000 * 100_000_000) {
        throw SbtcExpressError.validation(
          "Payment amount cannot exceed total sBTC supply",
          "AMOUNT_TOO_LARGE",
          { amount: params.amount, maximum: 21_000_000 * 100_000_000 }
        );
      }

      // Validate expires_in if provided
      if (params.expires_in !== undefined) {
        if (!Number.isInteger(params.expires_in) || params.expires_in < 60 || params.expires_in > 86400) {
          throw SbtcExpressError.validation(
            "Payment expiry must be between 60 seconds (1 minute) and 86400 seconds (24 hours)",
            "INVALID_EXPIRES_IN",
            { expires_in: params.expires_in, min: 60, max: 86400 }
          );
        }
      }

      // Validate URLs if provided
      if (params.redirect_url) {
        try {
          new URL(params.redirect_url);
        } catch {
          throw SbtcExpressError.validation(
            "Invalid redirect URL format",
            "INVALID_REDIRECT_URL",
            { url: params.redirect_url }
          );
        }
      }

      if (params.success_url) {
        try {
          new URL(params.success_url);
        } catch {
          throw SbtcExpressError.validation(
            "Invalid success URL format",
            "INVALID_SUCCESS_URL",
            { url: params.success_url }
          );
        }
      }

      if (params.cancel_url) {
        try {
          new URL(params.cancel_url);
        } catch {
          throw SbtcExpressError.validation(
            "Invalid cancel URL format",
            "INVALID_CANCEL_URL",
            { url: params.cancel_url }
          );
        }
      }

      // Validate metadata size if provided
      if (params.metadata) {
        const metadataSize = JSON.stringify(params.metadata).length;
        if (metadataSize > 50000) { // 50KB limit
          throw SbtcExpressError.validation(
            "Metadata size cannot exceed 50KB",
            "METADATA_TOO_LARGE",
            { size: metadataSize, limit: 50000 }
          );
        }
      }

      return this.request<Payment>("POST", "/payments", params);
    },

    /**
     * Retrieve a payment by ID
     */
    retrieve: async (paymentId: string): Promise<Payment> => {
      return this.request<Payment>("GET", `/payments/${paymentId}`);
    },

    /**
     * List payments with pagination
     */
    list: async (params?: ListParams): Promise<ListResponse<Payment>> => {
      const searchParams = new URLSearchParams();
      if (params?.limit !== undefined)
        searchParams.append("limit", String(params.limit));
      if (params?.starting_after !== undefined)
        searchParams.append("starting_after", String(params.starting_after));
      if (params?.ending_before !== undefined)
        searchParams.append("ending_before", String(params.ending_before));

      const queryString = searchParams.toString()
        ? "?" + searchParams.toString()
        : "";
      // Server returns { success, data: Payment[] }, request() unwraps to Payment[]
      const items = await this.request<Payment[]>(
        "GET",
        `/payments${queryString}`
      );
      return {
        data: items,
        has_more: false,
        object: "list",
      };
    },

    /**
     * Get payment statistics
     */
    stats: async (): Promise<PaymentStats> => {
      // Server returns camelCase keys; normalize to snake_case for SDK
      const raw = await this.request<{
        totalPayments: number;
        successfulPayments: number;
        totalAmount: number;
        successfulAmount: number;
      }>("GET", "/payments/stats");
      return {
        total_payments: raw.totalPayments,
        successful_payments: raw.successfulPayments,
        total_amount: raw.totalAmount,
        successful_amount: raw.successfulAmount,
        success_rate:
          raw.totalPayments > 0
            ? Number(
                ((raw.successfulPayments / raw.totalPayments) * 100).toFixed(2)
              )
            : 0,
      };
    },

    /**
     * Archive a payment (hide from dashboard but keep for analytics)
     */
    archive: async (paymentId: string): Promise<Payment> => {
      return this.request<Payment>("POST", `/payments/${paymentId}/archive`);
    },

    /**
     * Unarchive a payment (show in dashboard again)
     */
    unarchive: async (paymentId: string): Promise<Payment> => {
      return this.request<Payment>("POST", `/payments/${paymentId}/unarchive`);
    },

    /**
     * Permanently delete a payment
     */
    delete: async (paymentId: string): Promise<{ deleted: boolean }> => {
      return this.request<{ deleted: boolean }>("DELETE", `/payments/${paymentId}`);
    },
  };

  // Settings operations (Phase 2)
  public settings = {
    // Account
    getAccount: async (): Promise<AccountSettings> => {
      return this.request<AccountSettings>("GET", "/settings/account");
    },
    updateAccount: async (
      updates: Partial<AccountSettings & { date_format?: string }>
    ): Promise<AccountSettings> => {
      return this.request<AccountSettings>("PUT", "/settings/account", updates);
    },

    // Security
    getSecurity: async (): Promise<SecuritySettings> => {
      return this.request<SecuritySettings>("GET", "/settings/security");
    },
    updateSecurity: async (
      updates: Partial<SecuritySettings>
    ): Promise<SecuritySettings> => {
      return this.request<SecuritySettings>(
        "PUT",
        "/settings/security",
        updates
      );
    },

    // Payments
    getPayments: async (): Promise<PaymentSettings> => {
      return this.request<PaymentSettings>("GET", "/settings/payments");
    },
    updatePayments: async (
      updates: Partial<PaymentSettings>
    ): Promise<PaymentSettings> => {
      return this.request<PaymentSettings>(
        "PUT",
        "/settings/payments",
        updates
      );
    },

    // Notifications
    getNotifications: async (): Promise<NotificationSettings> => {
      return this.request<NotificationSettings>(
        "GET",
        "/settings/notifications"
      );
    },
    updateNotifications: async (
      updates: Partial<NotificationSettings>
    ): Promise<NotificationSettings> => {
      return this.request<NotificationSettings>(
        "PUT",
        "/settings/notifications",
        updates
      );
    },

    // API Keys via settings
    listApiKeys: async (): Promise<SdkApiKey[]> => {
      return this.request<SdkApiKey[]>("GET", "/settings/api-keys");
    },
    createApiKey: async (params: {
      name: string;
      description?: string;
      permissions?: string[];
    }): Promise<SdkApiKey> => {
      // Backend accepts permissions as array or comma-separated string
      return this.request<SdkApiKey>("POST", "/settings/api-keys", params);
    },
    updateApiKey: async (
      keyId: string,
      updates: {
        name?: string;
        description?: string;
        permissions?: string[] | string;
        is_active?: boolean;
      }
    ): Promise<{ message: string }> => {
      const res = await this.request<{ message: string }>(
        "PUT",
        `/settings/api-keys/${keyId}`,
        updates
      );
      return res;
    },
    deleteApiKey: async (keyId: string): Promise<{ message: string }> => {
      const res = await this.request<{ message: string }>(
        "DELETE",
        `/settings/api-keys/${keyId}`
      );
      return res as any;
    },

    // Security Logs
    getSecurityLogs: async (params?: {
      page?: number;
      limit?: number;
      event_type?: string;
      from?: string;
      to?: string;
    }): Promise<SecurityLogsResponse> => {
      const sp = new URLSearchParams();
      if (params?.page !== undefined) sp.append("page", String(params.page));
      if (params?.limit !== undefined) sp.append("limit", String(params.limit));
      if (params?.event_type) sp.append("event_type", params.event_type);
      if (params?.from) sp.append("from", params.from);
      if (params?.to) sp.append("to", params.to);
      const qs = sp.toString() ? `?${sp.toString()}` : "";
      const result = await this.request<{
        logs: SecurityLogEntry[];
        pagination: Pagination;
      }>("GET", `/settings/security/logs${qs}`);
      return result as SecurityLogsResponse;
    },
  };

  // Payment Link operations
  public paymentLinks = {
    /**
     * Create a new payment link
     */
    create: async (params: CreatePaymentLinkParams): Promise<PaymentLink> => {
      return this.request<PaymentLink>("POST", "/payment-links", params);
    },

    /**
     * Retrieve a payment link by ID
     */
    retrieve: async (linkId: string): Promise<PaymentLink> => {
      return this.request<PaymentLink>("GET", `/payment-links/${linkId}`);
    },

    /**
     * Update a payment link
     */
    update: async (
      linkId: string,
      params: Partial<CreatePaymentLinkParams>
    ): Promise<PaymentLink> => {
      // Use PATCH for partial updates to avoid full validation on PUT
      return this.request<PaymentLink>(
        "PATCH",
        `/payment-links/${linkId}`,
        params
      );
    },

    /**
     * Delete a payment link
     */
    delete: async (linkId: string): Promise<{ deleted: boolean }> => {
      return this.request<{ deleted: boolean }>(
        "DELETE",
        `/payment-links/${linkId}`
      );
    },

    /**
     * List payment links
     */
    list: async (params?: ListParams): Promise<ListResponse<PaymentLink>> => {
      const searchParams = new URLSearchParams();
      if (params?.limit !== undefined)
        searchParams.append("limit", String(params.limit));
      if (params?.starting_after !== undefined)
        searchParams.append("starting_after", String(params.starting_after));
      if (params?.ending_before !== undefined)
        searchParams.append("ending_before", String(params.ending_before));

      const queryString = searchParams.toString()
        ? "?" + searchParams.toString()
        : "";
      // Server returns array inside data; request unwraps to PaymentLink[]
      const items = await this.request<PaymentLink[]>(
        "GET",
        `/payment-links${queryString}`
      );
      return { data: items, has_more: false, object: "list" };
    },
  };

  // Webhook utilities
  public webhooks = {
    /**
     * Verify webhook signature using Stripe-compatible format
     * Signature format: "t=timestamp,v1=signature"
     * Signed payload format: "timestamp.payload"
     */
    verifySignature: (
      payload: string,
      signatureHeader: string,
      secret: string,
      tolerance: number = 300
    ): boolean => {
      try {
        const details = this.webhooks.parseSignatureHeader(signatureHeader);

        if (!details.timestamp || !details.signatures.length) {
          return false;
        }

        // Check timestamp tolerance to prevent replay attacks
        const now = Math.floor(Date.now() / 1000);
        if (tolerance > 0 && details.timestamp < now - tolerance) {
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
        return false;
      }
    },

    /**
     * Parse Stripe-format webhook signature header
     * Format: "t=1234567890,v1=signature1,v1=signature2"
     */
    parseSignatureHeader: (header: string): { timestamp: number; signatures: string[] } => {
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
    },

    /**
     * Parse webhook payload safely
     */
    parsePayload: (payload: string): any => {
      try {
        return JSON.parse(payload);
      } catch (error) {
        throw new SbtcExpressError("Invalid JSON payload", "webhook_error");
      }
    },

    /**
     * Webhook Endpoints management (Phase 1)
     */
    endpoints: {
      /**
       * Create a webhook endpoint
       */
      create: async (
        params: CreateWebhookEndpointParams
      ): Promise<WebhookEndpoint> => {
        return this.request<WebhookEndpoint>(
          "POST",
          "/webhook-endpoints",
          params
        );
      },

      /**
       * List webhook endpoints
       */
      list: async (params?: {
        page?: number;
        limit?: number;
      }): Promise<WebhookEndpoint[]> => {
        const searchParams = new URLSearchParams();
        if (params?.page !== undefined)
          searchParams.append("page", String(params.page));
        if (params?.limit !== undefined)
          searchParams.append("limit", String(params.limit));
        const qs = searchParams.toString() ? `?${searchParams.toString()}` : "";
        return this.request<WebhookEndpoint[]>(
          "GET",
          `/webhook-endpoints${qs}`
        );
      },

      /**
       * Retrieve a webhook endpoint
       */
      retrieve: async (id: string): Promise<WebhookEndpoint> => {
        return this.request<WebhookEndpoint>("GET", `/webhook-endpoints/${id}`);
      },

      /**
       * Update a webhook endpoint
       */
      update: async (
        id: string,
        params: UpdateWebhookEndpointParams
      ): Promise<WebhookEndpoint> => {
        return this.request<WebhookEndpoint>(
          "PUT",
          `/webhook-endpoints/${id}`,
          params
        );
      },

      /**
       * Delete a webhook endpoint
       */
      delete: async (id: string): Promise<{ deleted: boolean }> => {
        return this.request<{ deleted: boolean }>(
          "DELETE",
          `/webhook-endpoints/${id}`
        );
      },

      /**
       * Test a webhook endpoint by sending a sample event
       */
      test: async (id: string): Promise<WebhookTestResult> => {
        return this.request<WebhookTestResult>(
          "POST",
          `/webhook-endpoints/${id}/test`
        );
      },

      /**
       * Roll a webhook endpoint secret
       */
      rollSecret: async (id: string): Promise<WebhookRollSecretResult> => {
        return this.request<WebhookRollSecretResult>(
          "POST",
          `/webhook-endpoints/${id}/roll-secret`
        );
      },

      /**
       * Get deliveries for a webhook endpoint
       */
      deliveries: async (
        id: string,
        params?: { page?: number; limit?: number; success?: boolean }
      ): Promise<WebhookDelivery[]> => {
        const searchParams = new URLSearchParams();
        if (params?.page !== undefined)
          searchParams.append("page", String(params.page));
        if (params?.limit !== undefined)
          searchParams.append("limit", String(params.limit));
        if (params?.success !== undefined)
          searchParams.append("success", String(params.success));
        const qs = searchParams.toString() ? `?${searchParams.toString()}` : "";
        return this.request<WebhookDelivery[]>(
          "GET",
          `/webhook-endpoints/${id}/deliveries${qs}`
        );
      },
    },
  };

  // Auth helpers (Phase 3)
  public auth = {
    register: async (
      email: string,
      password: string,
      business_name?: string
    ): Promise<AuthResponse> => {
      const res = await this.request<AuthResponse>("POST", "/auth/register", {
        email,
        password,
        business_name,
      });
      this.setTokens(res.tokens);
      return res;
    },

    login: async (email: string, password: string): Promise<AuthResponse> => {
      const res = await this.request<AuthResponse>("POST", "/auth/login", {
        email,
        password,
      });
      this.setTokens(res.tokens);
      return res;
    },

    refresh: async (refresh_token?: string): Promise<AuthTokens> => {
      const token = refresh_token || this.jwtTokens?.refresh_token;
      if (!token) throw new SbtcExpressError("Missing refresh token");
      const tokens = await this.refreshTokensDirect(token);
      return tokens;
    },

    profile: async (): Promise<AuthMerchant> => {
      const res = await this.request<{ merchant: AuthMerchant }>(
        "GET",
        "/auth/profile"
      );
      return res.merchant;
    },
  };

  // Dashboard helpers (Phase 3)
  public dashboard = {
    overview: async (): Promise<DashboardOverview> => {
      return this.request<DashboardOverview>("GET", "/dashboard/overview");
    },

    recentPayments: async (limit?: number): Promise<RecentPayment[]> => {
      const query = typeof limit === "number" ? `?limit=${limit}` : "";
      const res = await this.request<{ data: RecentPayment[] }>(
        "GET",
        `/dashboard/recent-payments${query}`
      );
      return res.data;
    },
  };

  // Withdrawal operations
  public withdrawals = {
    /**
     * Create a new withdrawal
     */
    create: async (params: CreateWithdrawalParams): Promise<Withdrawal> => {
      // Comprehensive validation
      if (!params || typeof params !== "object") {
        throw SbtcExpressError.validation(
          "Withdrawal parameters are required",
          "MISSING_PARAMS"
        );
      }

      // Validate amount
      if (!params.amount || params.amount <= 0) {
        throw SbtcExpressError.validation(
          "Withdrawal amount must be greater than 0",
          "INVALID_AMOUNT",
          { amount: params.amount, minimum: 1 }
        );
      }
      
      if (!Number.isInteger(params.amount)) {
        throw SbtcExpressError.validation(
          "Withdrawal amount must be a whole number (satoshis only, no decimals)",
          "INVALID_AMOUNT_DECIMALS",
          { amount: params.amount }
        );
      }

      // Validate amount upper bound
      if (params.amount > 21_000_000 * 100_000_000) {
        throw SbtcExpressError.validation(
          "Withdrawal amount cannot exceed total sBTC supply",
          "AMOUNT_TOO_LARGE",
          { amount: params.amount, maximum: 21_000_000 * 100_000_000 }
        );
      }

      if (!params.destination_address) {
        throw SbtcExpressError.validation(
          "Destination address is required",
          "MISSING_DESTINATION_ADDRESS"
        );
      }

      // Validate destination address format (basic validation)
      if (typeof params.destination_address !== "string" || params.destination_address.trim().length === 0) {
        throw SbtcExpressError.validation(
          "Destination address must be a non-empty string",
          "INVALID_DESTINATION_ADDRESS_FORMAT",
          { address: params.destination_address }
        );
      }

      // Validate description length if provided
      if (params.description && params.description.length > 500) {
        throw SbtcExpressError.validation(
          "Withdrawal description cannot exceed 500 characters",
          "DESCRIPTION_TOO_LONG",
          { description: params.description, limit: 500 }
        );
      }

      return this.request<Withdrawal>("POST", "/withdrawals", params);
    },

    /**
     * Retrieve a withdrawal by ID
     */
    retrieve: async (withdrawalId: string): Promise<Withdrawal> => {
      return this.request<Withdrawal>("GET", `/withdrawals/${withdrawalId}`);
    },

    /**
     * List withdrawals with filtering and pagination
     */
    list: async (params?: {
      limit?: number;
      offset?: number; 
      status?: "pending" | "processing" | "confirmed" | "failed";
      from?: string;
      to?: string;
    }): Promise<Withdrawal[]> => {
      const searchParams = new URLSearchParams();
      if (params?.limit !== undefined) 
        searchParams.append("limit", String(params.limit));
      if (params?.offset !== undefined) 
        searchParams.append("offset", String(params.offset));
      if (params?.status) 
        searchParams.append("status", params.status);
      if (params?.from) 
        searchParams.append("from", params.from);
      if (params?.to) 
        searchParams.append("to", params.to);

      const queryString = searchParams.toString() ? "?" + searchParams.toString() : "";
      return this.request<Withdrawal[]>("GET", `/withdrawals${queryString}`);
    },

    /**
     * Get withdrawal statistics
     */
    stats: async (): Promise<WithdrawalStats> => {
      return this.request<WithdrawalStats>("GET", "/withdrawals/stats");
    },

    /**
     * Calculate fees for a withdrawal
     */
    calculateFees: async (params: CalculateFeesParams): Promise<CalculateFeesResult> => {
      return this.request<CalculateFeesResult>("POST", "/withdrawals/calculate-fees", params);
    },

    /**
     * Cancel a pending withdrawal
     */
    cancel: async (withdrawalId: string): Promise<{ cancelled: boolean; withdrawal: Withdrawal }> => {
      return this.request<{ cancelled: boolean; withdrawal: Withdrawal }>(
        "DELETE", 
        `/withdrawals/${withdrawalId}`
      );
    },
  };

  // Balance operations
  public balance = {
    /**
     * Get current merchant balance
     */
    get: async (): Promise<Balance> => {
      return this.request<Balance>("GET", "/balance");
    },
  };

  /**
   * Make HTTP request to the API with comprehensive error handling and retry logic
   */
  private async request<T>(
    method: string,
    endpoint: string,
    data?: any,
    retryCount: number = 0
  ): Promise<T> {
    const url = `${this.baseUrl}${endpoint}`;
    const maxRetries = 3;
    const baseDelay = 1000;

    // Validate inputs
    if (!method || typeof method !== "string") {
      throw SbtcExpressError.validation("HTTP method is required", "INVALID_METHOD");
    }

    if (!endpoint || typeof endpoint !== "string") {
      throw SbtcExpressError.validation("API endpoint is required", "INVALID_ENDPOINT");
    }

    const requestOptions: RequestInit = {
      method: method.toUpperCase(),
      headers: {
        Authorization: `Bearer ${this.jwtTokens?.access_token || this.apiKey}`,
        "Content-Type": "application/json",
        "User-Agent": "sbtc-express-sdk/1.0.0",
        "X-SDK-Version": "1.0.0",
      },
    };

    // Add request body for write operations
    if (data && (method === "POST" || method === "PUT" || method === "PATCH")) {
      try {
        requestOptions.body = JSON.stringify(data);
      } catch (error) {
        throw SbtcExpressError.validation(
          "Unable to serialize request data to JSON",
          "INVALID_JSON_DATA",
          { error: error instanceof Error ? error.message : "Unknown serialization error" }
        );
      }
    }

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), this.timeout);

      requestOptions.signal = controller.signal;

      let response: Response;
      try {
        response = await fetch(url, requestOptions);
        clearTimeout(timeoutId);
      } catch (fetchError) {
        clearTimeout(timeoutId);
        
        if (fetchError instanceof Error) {
          if (fetchError.name === "AbortError") {
            const error = SbtcExpressError.timeout(`Request timeout after ${this.timeout}ms`);
            if (retryCount < maxRetries) {
              const delay = baseDelay * Math.pow(2, retryCount);
              await this.sleep(delay);
              return this.request<T>(method, endpoint, data, retryCount + 1);
            }
            throw error;
          }

          // Network errors are often retryable
          const error = SbtcExpressError.network(
            `Network error: ${fetchError.message}`,
            { 
              originalError: fetchError.message,
              url,
              attempt: retryCount + 1 
            }
          );

          if (retryCount < maxRetries) {
            const delay = baseDelay * Math.pow(2, retryCount);
            await this.sleep(delay);
            return this.request<T>(method, endpoint, data, retryCount + 1);
          }
          throw error;
        }

        throw SbtcExpressError.network("Unknown network error occurred");
      }

      // Handle rate limiting with exponential backoff
      if (response.status === 429) {
        const retryAfter = response.headers.get("Retry-After");
        const retryDelay = retryAfter ? parseInt(retryAfter) : Math.pow(2, retryCount);
        
        const error = SbtcExpressError.rateLimit(
          "Rate limit exceeded",
          retryDelay
        );

        if (retryCount < maxRetries) {
          await this.sleep(retryDelay * 1000);
          return this.request<T>(method, endpoint, data, retryCount + 1);
        }
        throw error;
      }

      // Attempt automatic token refresh on 401 for JWT-protected routes
      if (
        response.status === 401 &&
        this.jwtTokens?.refresh_token &&
        !endpoint.startsWith("/auth/") &&
        retryCount === 0 // Only try refresh once
      ) {
        try {
          await this.refreshTokensDirect(this.jwtTokens.refresh_token);
          // Retry with new access token
          return this.request<T>(method, endpoint, data, retryCount + 1);
        } catch (refreshError) {
          // If refresh fails, fall through to normal 401 handling
        }
      }

      // Handle server errors with retry logic
      if (response.status >= 500) {
        const errorText = await response.text();
        const error = SbtcExpressError.server(
          `Server error: ${response.status} ${response.statusText}`,
          response.status,
          { responseBody: errorText, url, attempt: retryCount + 1 }
        );

        if (retryCount < maxRetries) {
          const delay = baseDelay * Math.pow(2, retryCount);
          await this.sleep(delay);
          return this.request<T>(method, endpoint, data, retryCount + 1);
        }
        throw error;
      }

      // Handle other non-success responses
      if (!response.ok) {
        await this.handleErrorResponse(response);
      }

      // Parse response
      let result: any;
      try {
        const responseText = await response.text();
        result = responseText ? JSON.parse(responseText) : {};
      } catch (parseError) {
        throw SbtcExpressError.server(
          "Invalid JSON response from server",
          response.status,
          { 
            parseError: parseError instanceof Error ? parseError.message : "Unknown parse error",
            url
          }
        );
      }

      // Handle success response format
      if (result.success && result.data !== undefined) {
        return result.data as T;
      }

      // Some endpoints return data directly
      return result as T;

    } catch (error) {
      // Re-throw SbtcExpressError instances
      if (error instanceof SbtcExpressError) {
        throw error;
      }

      // Convert other errors to SbtcExpressError
      if (error instanceof Error) {
        throw SbtcExpressError.network(
          `Unexpected error: ${error.message}`,
          { originalError: error.message, url }
        );
      }

      throw SbtcExpressError.network("Unknown error occurred");
    }
  }

  /**
   * Sleep utility for retry delays
   */
  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Handle error responses from the API with enhanced error classification
   */
  private async handleErrorResponse(response: Response): Promise<never> {
    let errorData: any;

    try {
      const errorText = await response.text();
      errorData = errorText ? JSON.parse(errorText) : {};
    } catch (parseError) {
      // If we can't parse the response, create a generic error with raw response
      const errorMessage = `HTTP ${response.status}: ${response.statusText}`;
      
      if (response.status >= 500) {
        throw SbtcExpressError.server(errorMessage, response.status);
      } else if (response.status === 401) {
        throw SbtcExpressError.authentication("Authentication failed", "UNAUTHORIZED");
      } else if (response.status === 403) {
        throw SbtcExpressError.authentication("Access forbidden", "FORBIDDEN");
      } else if (response.status === 404) {
        throw SbtcExpressError.validation("Resource not found", "NOT_FOUND");
      } else {
        throw new SbtcExpressError(
          errorMessage,
          "api_error",
          String(response.status),
          response.status,
          { parseError: parseError instanceof Error ? parseError.message : "Parse error" }
        );
      }
    }

    // Extract request ID if available (for support purposes)
    const requestId = response.headers.get("X-Request-ID") || response.headers.get("Request-ID");

    // Handle structured error response
    if (errorData.error) {
      const error = errorData.error;
      const message = error.message || "API error";
      const code = error.code || String(response.status);
      const type = error.type || this.classifyErrorType(response.status, code);

      // Create appropriate error type based on status and code
      let sbtcError: SbtcExpressError;

      switch (response.status) {
        case 400:
          sbtcError = SbtcExpressError.validation(message, code, error.details);
          break;
        case 401:
          sbtcError = SbtcExpressError.authentication(message, code);
          break;
        case 403:
          sbtcError = SbtcExpressError.authentication(message, code);
          break;
        case 429:
          const retryAfter = response.headers.get("Retry-After");
          sbtcError = SbtcExpressError.rateLimit(message, retryAfter ? parseInt(retryAfter) : undefined);
          break;
        case 404:
          sbtcError = SbtcExpressError.validation(message, code);
          break;
        default:
          if (response.status >= 500) {
            sbtcError = SbtcExpressError.server(message, response.status, error.details);
          } else {
            sbtcError = new SbtcExpressError(message, type, code, response.status, error.details);
          }
      }

      if (requestId) {
        sbtcError.requestId = requestId;
      }

      throw sbtcError;
    }

    // Handle simple error message format
    if (errorData.message) {
      const message = errorData.message;
      let sbtcError: SbtcExpressError;

      switch (response.status) {
        case 400:
          sbtcError = SbtcExpressError.validation(message, String(response.status));
          break;
        case 401:
        case 403:
          sbtcError = SbtcExpressError.authentication(message, String(response.status));
          break;
        case 429:
          const retryAfter = response.headers.get("Retry-After");
          sbtcError = SbtcExpressError.rateLimit(message, retryAfter ? parseInt(retryAfter) : undefined);
          break;
        default:
          if (response.status >= 500) {
            sbtcError = SbtcExpressError.server(message, response.status);
          } else {
            sbtcError = new SbtcExpressError(message, "api_error", String(response.status), response.status);
          }
      }

      if (requestId) {
        sbtcError.requestId = requestId;
      }

      throw sbtcError;
    }

    // Fallback for completely unstructured response
    const fallbackMessage = `HTTP ${response.status}: ${response.statusText}`;
    let sbtcError: SbtcExpressError;

    if (response.status >= 500) {
      sbtcError = SbtcExpressError.server(fallbackMessage, response.status);
    } else if (response.status === 401 || response.status === 403) {
      sbtcError = SbtcExpressError.authentication(fallbackMessage, String(response.status));
    } else if (response.status === 429) {
      const retryAfter = response.headers.get("Retry-After");
      sbtcError = SbtcExpressError.rateLimit(fallbackMessage, retryAfter ? parseInt(retryAfter) : undefined);
    } else {
      sbtcError = new SbtcExpressError(
        fallbackMessage,
        "api_error",
        String(response.status),
        response.status,
        { rawResponse: errorData }
      );
    }

    if (requestId) {
      sbtcError.requestId = requestId;
    }

    throw sbtcError;
  }

  /**
   * Classify error type based on HTTP status code and error code
   */
  private classifyErrorType(statusCode: number, errorCode?: string): string {
    // Specific error codes that indicate certain types
    if (errorCode) {
      const validationCodes = [
        "INVALID_AMOUNT", "INVALID_ADDRESS", "MISSING_PARAMS", 
        "VALIDATION_ERROR", "INVALID_FORMAT", "OUT_OF_RANGE"
      ];
      
      const authCodes = [
        "UNAUTHORIZED", "FORBIDDEN", "INVALID_API_KEY", 
        "TOKEN_EXPIRED", "AUTHENTICATION_FAILED"
      ];

      if (validationCodes.some(code => errorCode.includes(code))) {
        return "validation_error";
      }

      if (authCodes.some(code => errorCode.includes(code))) {
        return "authentication_error";
      }

      if (errorCode.includes("RATE_LIMIT") || errorCode.includes("TOO_MANY_REQUESTS")) {
        return "rate_limit_error";
      }

      if (errorCode.includes("INSUFFICIENT_BALANCE")) {
        return "insufficient_balance_error";
      }
    }

    // Fallback to HTTP status code classification
    switch (statusCode) {
      case 400:
        return "validation_error";
      case 401:
      case 403:
        return "authentication_error";
      case 404:
        return "not_found_error";
      case 429:
        return "rate_limit_error";
      case 500:
      case 502:
      case 503:
      case 504:
        return "server_error";
      default:
        return "api_error";
    }
  }

  // Direct refresh without using request() to avoid recursion
  private async refreshTokensDirect(
    refresh_token: string
  ): Promise<AuthTokens> {
    const url = `${this.baseUrl}/auth/refresh`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "sbtc-express-sdk/1.0.0",
      },
      body: JSON.stringify({ refresh_token }),
    });
    if (!res.ok) {
      await this.handleErrorResponse(res as any);
    }
    const json: any = await res.json();
    const tokens: AuthTokens = json?.data?.tokens || json?.tokens;
    if (!tokens?.access_token || !tokens?.refresh_token) {
      throw new SbtcExpressError(
        "Invalid refresh response",
        "authentication_error"
      );
    }
    this.setTokens(tokens);
    return tokens;
  }

  /**
   * Get SDK configuration
   */
  public getConfig(): { baseUrl: string; timeout: number } {
    return {
      baseUrl: this.baseUrl,
      timeout: this.timeout,
    };
  }

  /**
   * Set JWT tokens for dashboard-authenticated flows
   */
  public setTokens(tokens: AuthTokens) {
    this.jwtTokens = tokens;
  }

  /**
   * Clear JWT tokens and revert to API key auth only
   */
  public clearTokens() {
    this.jwtTokens = undefined;
  }

  /**
   * Get current tokens (if any)
   */
  public getTokens(): AuthTokens | undefined {
    return this.jwtTokens;
  }

  /**
   * Test API connection
   */
  public async testConnection(): Promise<{
    connected: boolean;
    version?: string;
  }> {
    try {
      const response = await this.request<any>("GET", "");
      return {
        connected: true,
        version: response.version,
      };
    } catch (error) {
      return { connected: false };
    }
  }

  /**
   * Utility methods for amount handling and formatting
   */
  public utils = {
    /**
     * Convert sBTC to satoshis (multiply by 100,000,000)
     */
    sbtcToSatoshis: (sbtc: number): number => {
      if (sbtc < 0) {
        throw new SbtcExpressError(
          "Amount cannot be negative",
          "validation_error",
          "NEGATIVE_AMOUNT"
        );
      }
      return Math.floor(sbtc * 100_000_000);
    },

    /**
     * Convert satoshis to sBTC (divide by 100,000,000)
     */
    satoshisToSbtc: (satoshis: number): number => {
      if (satoshis < 0) {
        throw new SbtcExpressError(
          "Amount cannot be negative",
          "validation_error",
          "NEGATIVE_AMOUNT"
        );
      }
      return satoshis / 100_000_000;
    },

    /**
     * Format satoshis as a readable string with sBTC symbol
     */
    formatSatoshis: (satoshis: number): string => {
      if (satoshis < 0) return "₿ 0.00000000 sBTC";
      const sbtc = satoshis / 100_000_000;
      return `₿ ${sbtc.toFixed(8)} sBTC`;
    },

    /**
     * Format payment amount showing expected vs received
     */
    formatPaymentAmount: (expected: number, received?: number): string => {
      if (!received) {
        return `₿ ${(expected / 100_000_000).toFixed(8)} sBTC (expected)`;
      }
      
      const expectedSbtc = expected / 100_000_000;
      const receivedSbtc = received / 100_000_000;
      
      if (received === expected) {
        return `₿ ${receivedSbtc.toFixed(8)} sBTC`;
      } else if (received > expected) {
        const extra = (received - expected) / 100_000_000;
        return `₿ ${receivedSbtc.toFixed(8)} sBTC (expected ₿ ${expectedSbtc.toFixed(8)}, +₿ ${extra.toFixed(8)} extra)`;
      } else {
        const short = (expected - received) / 100_000_000;
        return `₿ ${receivedSbtc.toFixed(8)} sBTC (expected ₿ ${expectedSbtc.toFixed(8)}, -₿ ${short.toFixed(8)} short)`;
      }
    },

    /**
     * Validate amount for payment creation
     */
    validatePaymentAmount: (amount: number): { valid: boolean; error?: string } => {
      if (!amount || amount < 1) {
        return { 
          valid: false, 
          error: "Payment amount must be at least 1 satoshi" 
        };
      }
      
      if (!Number.isInteger(amount)) {
        return { 
          valid: false, 
          error: "Payment amount must be a whole number (satoshis only, no decimals)" 
        };
      }

      if (amount > 21_000_000 * 100_000_000) {
        return { 
          valid: false, 
          error: "Payment amount cannot exceed total sBTC supply" 
        };
      }

      return { valid: true };
    },

    /**
     * Get payment guidance for customers
     */
    getPaymentGuidance: (expectedAmount: number): {
      minimumRequired: string;
      whatHappensIfMore: string;
      whatHappensIfLess: string;
      warningMessage: string;
    } => {
      const formatted = (expectedAmount / 100_000_000).toFixed(8);
      return {
        minimumRequired: `Customer must send at least ₿ ${formatted} sBTC`,
        whatHappensIfMore: "If customer sends more than required, merchant receives the full amount sent",
        whatHappensIfLess: "If customer sends less than required, payment will remain pending and eventually expire",
        warningMessage: `⚠️ CRITICAL: Customer must send exactly ₿ ${formatted} sBTC or more to this address. Sending less will result in payment failure.`
      };
    },

    /**
     * Validate withdrawal amount and address
     */
    validateWithdrawalAmount: (amount: number): { valid: boolean; error?: string } => {
      if (!amount || amount <= 0) {
        return { 
          valid: false, 
          error: "Withdrawal amount must be greater than 0" 
        };
      }
      
      if (!Number.isInteger(amount)) {
        return { 
          valid: false, 
          error: "Withdrawal amount must be a whole number (satoshis only, no decimals)" 
        };
      }

      return { valid: true };
    },

    /**
     * Format withdrawal amount with fees
     */
    formatWithdrawalAmount: (amount: number, feeAmount: number): string => {
      const amountSbtc = amount / 100_000_000;
      const feeSbtc = feeAmount / 100_000_000;
      const netSbtc = (amount - feeAmount) / 100_000_000;
      
      return `₿ ${amountSbtc.toFixed(8)} sBTC (Fee: ₿ ${feeSbtc.toFixed(8)}, Net: ₿ ${netSbtc.toFixed(8)})`;
    },

    /**
     * Calculate percentage change between two amounts
     */
    calculatePercentageChange: (oldValue: number, newValue: number): number => {
      if (oldValue === 0) return newValue > 0 ? 100 : 0;
      return Number((((newValue - oldValue) / oldValue) * 100).toFixed(2));
    },

    /**
     * Format time remaining until expiry
     */
    formatTimeRemaining: (expiresAt: string): string => {
      const now = new Date().getTime();
      const expiry = new Date(expiresAt).getTime();
      const diff = expiry - now;

      if (diff <= 0) {
        return "Expired";
      }

      const minutes = Math.floor(diff / (1000 * 60));
      const seconds = Math.floor((diff % (1000 * 60)) / 1000);

      if (minutes > 0) {
        return `${minutes}m ${seconds}s`;
      }
      return `${seconds}s`;
    },

    /**
     * Generate QR code data for payment
     */
    generateQRCodeData: (payment: Payment): string => {
      // Generate bitcoin: URI for QR codes
      const amount = (payment.expected_amount || payment.amount) / 100_000_000;
      let uri = `bitcoin:${payment.payment_address}?amount=${amount}`;
      
      if (payment.description) {
        uri += `&label=${encodeURIComponent(payment.description)}`;
      }
      
      return uri;
    },

    /**
     * Check if payment has expired
     */
    isPaymentExpired: (payment: Payment): boolean => {
      return new Date(payment.expires_at).getTime() < Date.now();
    },

    /**
     * Get payment status color for UI
     */
    getPaymentStatusColor: (status: Payment["status"]): string => {
      switch (status) {
        case "pending": return "#f59e0b"; // yellow
        case "detected": return "#3b82f6"; // blue  
        case "confirmed": return "#10b981"; // green
        case "failed": return "#ef4444"; // red
        case "expired": return "#6b7280"; // gray
        default: return "#6b7280"; // gray
      }
    },

    /**
     * Get withdrawal status color for UI
     */
    getWithdrawalStatusColor: (status: Withdrawal["status"]): string => {
      switch (status) {
        case "pending": return "#f59e0b"; // yellow
        case "processing": return "#3b82f6"; // blue
        case "confirmed": return "#10b981"; // green
        case "failed": return "#ef4444"; // red
        default: return "#6b7280"; // gray
      }
    },

    /**
     * Validate Bitcoin address format (basic validation)
     */
    validateBitcoinAddress: (address: string): { valid: boolean; type?: string; error?: string } => {
      if (!address || typeof address !== "string") {
        return { valid: false, error: "Address must be a non-empty string" };
      }

      const trimmed = address.trim();
      
      // Basic Bitcoin address patterns
      const p2pkhPattern = /^[13][a-km-zA-HJ-NP-Z1-9]{25,34}$/; // Legacy (starts with 1 or 3)
      const bech32Pattern = /^(bc1|tb1)[a-zA-HJ-NP-Z0-9]{25,87}$/; // Bech32 (starts with bc1 or tb1)
      
      if (p2pkhPattern.test(trimmed)) {
        return { valid: true, type: trimmed.startsWith("1") ? "P2PKH" : "P2SH" };
      } else if (bech32Pattern.test(trimmed)) {
        return { valid: true, type: "Bech32" };
      } else {
        return { 
          valid: false, 
          error: "Invalid Bitcoin address format. Must be a valid P2PKH, P2SH, or Bech32 address" 
        };
      }
    },

    /**
     * Generate payment link URL from payment link object
     */
    getPaymentLinkUrl: (paymentLink: PaymentLink, baseUrl?: string): string => {
      const base = baseUrl || "https://pay.sbtcexpress.com";
      return `${base}/link/${paymentLink.id}`;
    },

    /**
     * Calculate estimated transaction fee based on amount
     */
    calculateEstimatedFee: (amount: number, feeRate: number = 0.001): number => {
      // Simple fee calculation: 0.1% of amount by default
      return Math.max(Math.floor(amount * feeRate), 100); // Minimum 100 satoshi fee
    },

    /**
     * Parse webhook event type to get category and action
     */
    parseWebhookEventType: (eventType: string): { category: string; action: string } => {
      const parts = eventType.split(".");
      return {
        category: parts[0] || "unknown",
        action: parts[1] || "unknown"
      };
    },

    /**
     * Format currency amount with proper decimal places
     */
    formatCurrency: (amount: number, currency: string = "sbtc", decimals: number = 8): string => {
      switch (currency.toLowerCase()) {
        case "sbtc":
          return `₿ ${(amount / 100_000_000).toFixed(decimals)} sBTC`;
        case "usd":
          return `$${amount.toFixed(2)}`;
        case "eur":
          return `€${amount.toFixed(2)}`;
        default:
          return `${amount.toFixed(decimals)} ${currency.toUpperCase()}`;
      }
    },

    /**
     * Generate CSV data from payments array for export
     */
    exportPaymentsToCSV: (payments: Payment[]): string => {
      const headers = [
        "ID", "Amount", "Expected Amount", "Received Amount", "Currency", "Status",
        "Description", "Payment Address", "Created At", "Confirmed At", "Expires At"
      ].join(",");

      const rows = payments.map(payment => [
        payment.id,
        payment.amount,
        payment.expected_amount || payment.amount,
        payment.received_amount || "",
        payment.currency,
        payment.status,
        `"${(payment.description || "").replace(/"/g, '""')}"`, // Escape quotes in CSV
        payment.payment_address,
        payment.created_at,
        payment.confirmed_at || "",
        payment.expires_at
      ].join(","));

      return [headers, ...rows].join("\n");
    },

    /**
     * Generate CSV data from withdrawals array for export
     */
    exportWithdrawalsToCSV: (withdrawals: Withdrawal[]): string => {
      const headers = [
        "ID", "Amount", "Fee Amount", "Net Amount", "Destination Address", "Status",
        "Description", "Transaction Hash", "Created At", "Processed At", "Confirmed At"
      ].join(",");

      const rows = withdrawals.map(withdrawal => [
        withdrawal.id,
        withdrawal.amount,
        withdrawal.fee_amount,
        withdrawal.net_amount,
        withdrawal.destination_address,
        withdrawal.status,
        `"${(withdrawal.description || "").replace(/"/g, '""')}"`,
        withdrawal.transaction_hash || "",
        withdrawal.created_at,
        withdrawal.processed_at || "",
        withdrawal.confirmed_at || ""
      ].join(","));

      return [headers, ...rows].join("\n");
    },

    /**
     * Format date for display in various formats
     */
    formatDate: (date: string | Date, format: "short" | "long" | "relative" = "short"): string => {
      const d = typeof date === "string" ? new Date(date) : date;
      
      if (isNaN(d.getTime())) {
        return "Invalid Date";
      }

      switch (format) {
        case "short":
          return d.toLocaleDateString();
        case "long":
          return d.toLocaleString();
        case "relative":
          const now = new Date();
          const diffMs = now.getTime() - d.getTime();
          const diffMinutes = Math.floor(diffMs / (1000 * 60));
          const diffHours = Math.floor(diffMinutes / 60);
          const diffDays = Math.floor(diffHours / 24);

          if (diffMinutes < 1) return "Just now";
          if (diffMinutes < 60) return `${diffMinutes} minute${diffMinutes !== 1 ? "s" : ""} ago`;
          if (diffHours < 24) return `${diffHours} hour${diffHours !== 1 ? "s" : ""} ago`;
          if (diffDays < 7) return `${diffDays} day${diffDays !== 1 ? "s" : ""} ago`;
          return d.toLocaleDateString();
        default:
          return d.toLocaleDateString();
      }
    },

    /**
     * Get human-readable error message from SbtcExpressError
     */
    getErrorMessage: (error: unknown): string => {
      if (error instanceof SbtcExpressError) {
        return error.toUserMessage();
      } else if (error instanceof Error) {
        return error.message;
      } else {
        return "An unknown error occurred";
      }
    },

    /**
     * Calculate success rate from statistics
     */
    calculateSuccessRate: (successful: number, total: number): number => {
      if (total === 0) return 0;
      return Number(((successful / total) * 100).toFixed(2));
    },

    /**
     * Generate unique transaction reference
     */
    generateTransactionReference: (prefix: string = "tx"): string => {
      const timestamp = Date.now().toString(36);
      const random = Math.random().toString(36).substring(2, 8);
      return `${prefix}_${timestamp}${random}`;
    },

    /**
     * Validate metadata object size and structure
     */
    validateMetadata: (metadata: any): { valid: boolean; error?: string } => {
      if (!metadata) {
        return { valid: true };
      }

      if (typeof metadata !== "object" || Array.isArray(metadata)) {
        return { valid: false, error: "Metadata must be an object" };
      }

      try {
        const json = JSON.stringify(metadata);
        if (json.length > 50000) {
          return { 
            valid: false, 
            error: `Metadata size (${json.length} bytes) exceeds limit (50KB)` 
          };
        }

        // Check for nested objects depth (max 3 levels)
        const checkDepth = (obj: any, depth = 0): boolean => {
          if (depth > 3) return false;
          
          for (const value of Object.values(obj)) {
            if (value && typeof value === "object" && !Array.isArray(value)) {
              if (!checkDepth(value, depth + 1)) return false;
            }
          }
          return true;
        };

        if (!checkDepth(metadata)) {
          return { valid: false, error: "Metadata nesting too deep (maximum 3 levels)" };
        }

        return { valid: true };
      } catch {
        return { valid: false, error: "Metadata contains invalid JSON data" };
      }
    },

    /**
     * Convert webhook event to user-friendly message
     */
    getWebhookEventMessage: (eventType: string, data: any): string => {
      const { category, action } = this.parseWebhookEventType(eventType);
      
      switch (eventType) {
        case "payment.created":
          return `New payment created for ${this.formatSatoshis(data.payment?.expected_amount || data.payment?.amount || 0)}`;
        case "payment.detected":
          return `Payment detected: ${this.formatSatoshis(data.payment?.received_amount || 0)} received`;
        case "payment.confirmed":
          return `Payment confirmed: ${this.formatSatoshis(data.payment?.received_amount || 0)}`;
        case "payment.failed":
          return `Payment failed: ${data.payment?.failure_reason || "Unknown reason"}`;
        case "payment.expired":
          return "Payment expired without confirmation";
        default:
          return `${category} ${action}`;
      }
    }
  };
}

// Export convenience function for creating instances
export function createSbtcExpress(
  apiKey: string,
  config?: Partial<SbtcExpressConfig>
): SbtcExpress {
  return new SbtcExpress(apiKey, config);
}
