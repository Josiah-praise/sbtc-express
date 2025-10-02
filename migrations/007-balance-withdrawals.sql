-- ========================================
-- sBTC Express Balance & Withdrawals System Migration
-- Custodial wallet with balance tracking and withdrawal management
-- ========================================

-- Add balance tracking to merchants table
ALTER TABLE merchants ADD COLUMN balance INTEGER DEFAULT 0;
ALTER TABLE merchants ADD COLUMN balance_updated_at DATETIME;

-- Create withdrawals table
CREATE TABLE IF NOT EXISTS withdrawals (
  id TEXT PRIMARY KEY,                    -- wth_abc123
  merchant_id TEXT NOT NULL,
  amount INTEGER NOT NULL,                -- Amount in satoshis
  destination_address TEXT NOT NULL,      -- sBTC address to send to
  description TEXT,                       -- Optional description
  status TEXT NOT NULL DEFAULT 'pending', -- pending, processing, confirmed, failed
  transaction_hash TEXT,                  -- Bitcoin transaction hash (when processed)
  fee_amount INTEGER DEFAULT 0,           -- Network fee charged
  net_amount INTEGER NOT NULL,            -- Amount after fees (amount - fee_amount)
  failure_reason TEXT,                    -- Why withdrawal failed (if applicable)
  requested_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  processed_at DATETIME,                  -- When withdrawal was sent
  confirmed_at DATETIME,                  -- When withdrawal was confirmed on-chain
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (merchant_id) REFERENCES merchants(id) ON DELETE CASCADE
);

-- Create balance history table for auditing
CREATE TABLE IF NOT EXISTS balance_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  merchant_id TEXT NOT NULL,
  transaction_type TEXT NOT NULL,         -- payment_confirmed, withdrawal_requested, withdrawal_confirmed
  transaction_id TEXT NOT NULL,           -- Payment ID or Withdrawal ID
  amount_change INTEGER NOT NULL,         -- Positive for credits, negative for debits
  balance_before INTEGER NOT NULL,
  balance_after INTEGER NOT NULL,
  description TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (merchant_id) REFERENCES merchants(id) ON DELETE CASCADE
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_withdrawals_merchant_id ON withdrawals(merchant_id);
CREATE INDEX IF NOT EXISTS idx_withdrawals_status ON withdrawals(status);
CREATE INDEX IF NOT EXISTS idx_withdrawals_created_at ON withdrawals(created_at);
CREATE INDEX IF NOT EXISTS idx_withdrawals_merchant_status ON withdrawals(merchant_id, status);

CREATE INDEX IF NOT EXISTS idx_balance_history_merchant_id ON balance_history(merchant_id);
CREATE INDEX IF NOT EXISTS idx_balance_history_type ON balance_history(transaction_type);
CREATE INDEX IF NOT EXISTS idx_balance_history_created_at ON balance_history(created_at);

-- Create migration_log table if it doesn't exist
CREATE TABLE IF NOT EXISTS migration_log (
  version TEXT PRIMARY KEY,
  description TEXT,
  applied_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Update existing merchants with zero balance
UPDATE merchants SET balance = 0, balance_updated_at = CURRENT_TIMESTAMP;

-- Migration completion marker
INSERT OR IGNORE INTO migration_log (version, description, applied_at) 
VALUES ('007', 'Balance tracking and withdrawal system', CURRENT_TIMESTAMP);