-- Migration: Create webhook endpoints table
-- Version: 2024-08-27-002-webhook-endpoints

CREATE TABLE IF NOT EXISTS webhook_endpoints (
    id TEXT PRIMARY KEY,
    merchant_id TEXT NOT NULL,
    url TEXT NOT NULL,
    events TEXT NOT NULL, -- JSON array of event types
    description TEXT,
    secret TEXT NOT NULL,
    enabled INTEGER DEFAULT 1, -- 1 for enabled, 0 for disabled
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    last_delivery_at DATETIME,
    last_delivery_status INTEGER,
    
    -- Foreign key constraint
    FOREIGN KEY (merchant_id) REFERENCES merchants(id) ON DELETE CASCADE
);

-- Index for merchant lookups
CREATE INDEX IF NOT EXISTS idx_webhook_endpoints_merchant ON webhook_endpoints(merchant_id);

-- Index for enabled filtering
CREATE INDEX IF NOT EXISTS idx_webhook_endpoints_enabled ON webhook_endpoints(enabled);

-- Index for event lookups (for finding endpoints that handle specific events)
CREATE INDEX IF NOT EXISTS idx_webhook_endpoints_events ON webhook_endpoints(events);

-- Update webhook_logs table to support new webhook system if needed
-- (The existing webhook_logs table should work with the new system)

-- Add sample webhook endpoint for demo purposes (optional)
-- INSERT INTO webhook_endpoints (id, merchant_id, url, enabled_events, description, secret, status, created_at, updated_at)
-- VALUES (
--     'we_demo_12345',
--     'demo_merchant',
--     'https://example.com/webhooks',
--     '["payment.created", "payment.confirmed", "payment.failed"]',
--     'Demo webhook endpoint',
--     'whsec_demo_secret_key',
--     'enabled',
--     datetime('now'),
--     datetime('now')
-- );
