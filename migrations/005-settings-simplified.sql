-- sBTC Express Settings System Migration (Simplified)
-- This migration adds comprehensive settings support for the open-source sBTC payment platform

-- Settings storage table
CREATE TABLE IF NOT EXISTS merchant_settings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  merchant_id TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('account', 'security', 'payments', 'notifications')),
  settings TEXT NOT NULL,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (merchant_id) REFERENCES merchants(id) ON DELETE CASCADE,
  UNIQUE(merchant_id, category)
);

-- Enhance existing api_keys table with more features
ALTER TABLE api_keys ADD COLUMN permissions TEXT DEFAULT 'read,write';
ALTER TABLE api_keys ADD COLUMN last_used_at TEXT;
ALTER TABLE api_keys ADD COLUMN last_used_ip TEXT;
ALTER TABLE api_keys ADD COLUMN description TEXT;

-- Security audit log for FOSS compliance and security
CREATE TABLE IF NOT EXISTS security_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  merchant_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  event_description TEXT,
  ip_address TEXT,
  user_agent TEXT,
  metadata TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (merchant_id) REFERENCES merchants(id) ON DELETE CASCADE
);

-- Create indexes for performance
CREATE INDEX IF NOT EXISTS idx_merchant_settings_merchant_category ON merchant_settings(merchant_id, category);
CREATE INDEX IF NOT EXISTS idx_security_logs_merchant_event ON security_logs(merchant_id, event_type, created_at);
CREATE INDEX IF NOT EXISTS idx_api_keys_merchant_active ON api_keys(merchant_id, is_active);

-- Update trigger to maintain updated_at timestamp
CREATE TRIGGER IF NOT EXISTS update_merchant_settings_timestamp 
AFTER UPDATE ON merchant_settings
FOR EACH ROW
BEGIN
  UPDATE merchant_settings 
  SET updated_at = datetime('now') 
  WHERE id = NEW.id;
END;
