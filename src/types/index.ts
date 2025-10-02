// Core API Types
export interface ApiResponse<T> {
  success: true;
  data: T;
}

export interface ApiError {
  error: {
    code: string;
    message: string;
    details?: string;
    retry: boolean;
  };
}

// Payment Status Lifecycle
export type PaymentStatus = "pending" | "detected" | "confirmed" | "failed";
export type TransactionStatus =
  | "pending"
  | "broadcast"
  | "confirmed"
  | "failed";

// Withdrawal Status Lifecycle
export type WithdrawalStatus = "pending" | "processing" | "broadcasted" | "confirmed" | "failed" | "cancelled";

// Core Entity Types
export interface Merchant {
  id: string;
  email: string;
  name: string;
  business_name?: string;
  api_key_hash?: string;
  password_hash?: string;
  webhook_url?: string;
  webhook_secret: string;
  balance: number;                    // Balance in satoshis
  balance_updated_at: Date;           // Last balance update timestamp
  created_at: Date;
  updated_at: Date;
}

export interface ApiKey {
  id: string;
  merchant_id: string;
  name: string;
  key_hash: string;
  created_at: Date;
  last_used_at?: Date;
  expires_at?: Date;
  is_active: boolean;
}

export interface Payment {
  id: string;
  merchant_id: string;
  amount: number; // DEPRECATED: use expected_amount instead (kept for compatibility)
  expected_amount: number; // Amount requested by merchant (in sats)
  received_amount?: number; // Actual amount received (in sats) - null until payment received
  currency: "sbtc";
  status: PaymentStatus;
  description?: string;
  metadata?: Record<string, any>;
  payment_address: string;
  redirect_url?: string; // Optional URL to redirect to after payment confirmation
  archived?: boolean; // Whether payment is archived (hidden from dashboard but included in analytics)
  deleted?: boolean; // Whether payment is deleted (completely removed from system)
  archived_at?: Date; // When payment was archived
  deleted_at?: Date; // When payment was deleted
  expires_at: Date;
  confirmed_at?: Date;
  created_at: Date;
  updated_at: Date;
}

export interface Withdrawal {
  id: string;                         // wth_abc123
  merchant_id: string;
  amount: number;                     // Amount in satoshis
  destination_address: string;        // sBTC address to send to
  description?: string;               // Optional description
  status: WithdrawalStatus;           // pending, processing, confirmed, failed
  transaction_hash?: string;          // Bitcoin transaction hash (when processed)
  fee_amount: number;                 // Platform fee charged
  net_amount: number;                 // Amount after fees (amount - fee_amount)
  network_fee?: number;               // Actual blockchain network fee
  confirmations?: number;             // Number of confirmations
  block_height?: number;              // Block height when confirmed
  failure_reason?: string;            // Why withdrawal failed (if applicable)
  requested_at: Date;                 // When withdrawal was requested
  processed_at?: Date;                // When withdrawal was sent
  broadcasted_at?: Date;              // When transaction was broadcasted
  confirmed_at?: Date;                // When withdrawal was confirmed on-chain
  failed_at?: Date;                   // When withdrawal failed
  created_at: Date;
  updated_at: Date;
}

export interface Transaction {
  id: string;
  payment_id: string;
  txid?: string;
  amount: number;
  status: TransactionStatus;
  confirmations: number;
  block_height?: number;
  created_at: Date;
  updated_at: Date;
}

export interface WebhookLog {
  id: string;
  merchant_id: string;
  payment_id: string;
  url: string;
  payload: Record<string, any>;
  response_status?: number;
  response_body?: string;
  attempts: number;
  success: boolean;
  created_at: Date;
  updated_at: Date;
}

// API Request/Response Types
export interface CreatePaymentRequest {
  amount: number;
  currency: "sbtc";
  description?: string;
  metadata?: Record<string, any>;
  expires_in?: number; // seconds
  redirect_url?: string; // Optional URL to redirect to after payment confirmation
}

export interface CreatePaymentResponse {
  id: string;
  amount: number; // Backward compatibility
  expected_amount: number;
  received_amount?: number;
  currency: string;
  status: PaymentStatus;
  payment_address: string;
  expires_at: string;
  hosted_checkout_url: string;
  created_at: string;
}

export interface PaymentResponse {
  id: string;
  merchant_id?: string; // Optional for backward compatibility with webhooks
  amount: number; // Kept for backward compatibility
  expected_amount: number; // Amount merchant requested
  received_amount?: number; // Actual amount received (null until payment received)
  currency: string;
  status: PaymentStatus;
  description?: string;
  metadata?: Record<string, any>;
  payment_address: string;
  redirect_url?: string; // Optional URL to redirect to after payment confirmation
  archived?: boolean; // Whether payment is archived (hidden from dashboard but included in analytics)
  deleted?: boolean; // Whether payment is deleted (completely removed from system)
  archived_at?: string; // When payment was archived
  deleted_at?: string; // When payment was deleted
  expires_at: string;
  confirmed_at?: string;
  created_at: string;
  updated_at: string;
  failure_reason?: string; // Why payment failed (for webhook data)
}

// Webhook Event Types
export interface WebhookEvent {
  id: string;
  type: "payment.created" | "payment.detected" | "payment.confirmed" | "payment.failed" | "payment.expired" | "payment_link.created" | "payment_link.updated";
  data: {
    payment: PaymentResponse;
  };
  created: number;
}

// sBTC Integration Types
export interface StacksTransaction {
  tx_id: string;
  tx_status: string;
  tx_type: string;
  fee_rate?: string;
  sender_address?: string;
  sponsored?: boolean;
  post_condition_mode?: string;
  block_hash?: string;
  block_height?: number;
  burn_block_time?: number;
  canonical?: boolean;
  microblock_hash?: string;
  microblock_sequence?: number;
  microblock_canonical?: boolean;
  tx_index?: number;
}

// Configuration Types
export interface AppConfig {
  port: number;
  nodeEnv: string;
  databasePath: string;
  stacksNetwork: "mainnet" | "testnet";
  stacksApiUrl: string;
  apiSecretKey: string;
  jwtSecret: string;
  webhookSecret: string;
  rateLimitWindowMs: number;
  rateLimitMaxRequests: number;
  backendBaseUrl: string;
  frontendBaseUrl: string;
  sdkDefaultEndpoint: string;
}
