-- ========================================
-- sBTC Express Settings System Migration
-- Comprehensive settings management for merchants
-- ========================================

-- Merchant settings table (category-based storage)
CREATE TABLE IF NOT EXISTS merchant_settings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  merchant_id TEXT NOT NULL,
  category TEXT NOT NULL, -- 'account', 'security', 'payments', 'notifications'
  settings TEXT NOT NULL, -- JSON blob of settings
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(merchant_id, category),
  FOREIGN KEY (merchant_id) REFERENCES merchants(id) ON DELETE CASCADE
);

-- Enhanced API keys table (replaces basic api_key_hash in merchants)
CREATE TABLE IF NOT EXISTS api_keys (
  id TEXT PRIMARY KEY, -- UUID
  merchant_id TEXT NOT NULL,
  name TEXT NOT NULL,
  key_hash TEXT NOT NULL, -- bcrypt hash of the API key
  permissions TEXT DEFAULT 'read,write', -- comma-separated permissions
  description TEXT,
  last_used_at DATETIME,
  last_used_ip TEXT,
  is_active BOOLEAN DEFAULT 1,
  expires_at DATETIME, -- for future use
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (merchant_id) REFERENCES merchants(id) ON DELETE CASCADE
);

-- Security audit logs table
CREATE TABLE IF NOT EXISTS security_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  merchant_id TEXT NOT NULL,
  event_type TEXT NOT NULL, -- 'login', 'api_key_created', 'settings_updated', etc.
  event_description TEXT,
  ip_address TEXT,
  user_agent TEXT,
  metadata TEXT, -- JSON blob for additional context
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (merchant_id) REFERENCES merchants(id) ON DELETE CASCADE
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_merchant_settings_merchant_category 
ON merchant_settings(merchant_id, category);

CREATE INDEX IF NOT EXISTS idx_api_keys_merchant 
ON api_keys(merchant_id);

CREATE INDEX IF NOT EXISTS idx_api_keys_active 
ON api_keys(merchant_id, is_active);

CREATE INDEX IF NOT EXISTS idx_security_logs_merchant 
ON security_logs(merchant_id);

CREATE INDEX IF NOT EXISTS idx_security_logs_event_type 
ON security_logs(merchant_id, event_type);

CREATE INDEX IF NOT EXISTS idx_security_logs_created_at 
ON security_logs(created_at);

-- Create migration_log table if it doesn't exist
CREATE TABLE IF NOT EXISTS migration_log (
  version TEXT PRIMARY KEY,
  description TEXT,
  applied_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Migration completion marker
INSERT OR IGNORE INTO migration_log (version, description, applied_at) 
VALUES ('006', 'Settings system with enhanced API keys and security logging', CURRENT_TIMESTAMP);

-- Default settings initialization trigger
-- This will be handled by the Settings model in code