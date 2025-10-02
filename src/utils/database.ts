import sqlite3 from "sqlite3";
import path from "path";
import fs from "fs";

export class Database {
  private db: sqlite3.Database;

  constructor(dbPath: string) {
    // Ensure directory exists
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    this.db = new sqlite3.Database(dbPath);
  }

  async init(): Promise<void> {
    // Create merchants table
    await this.run(`
      CREATE TABLE IF NOT EXISTS merchants (
        id TEXT PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        business_name TEXT NULL,
        api_key_hash TEXT NULL,
        password_hash TEXT NULL,
        webhook_url TEXT NULL,
        webhook_secret TEXT NOT NULL,
        balance INTEGER DEFAULT 0,
        balance_updated_at DATETIME,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Create payments table
    await this.run(`
      CREATE TABLE IF NOT EXISTS payments (
        id TEXT PRIMARY KEY,
        merchant_id TEXT NOT NULL,
        amount INTEGER NOT NULL,
        currency TEXT NOT NULL DEFAULT 'sbtc',
        status TEXT NOT NULL DEFAULT 'pending',
        description TEXT,
        metadata TEXT, -- JSON string
        payment_address TEXT UNIQUE NOT NULL,
        expires_at DATETIME NOT NULL,
        confirmed_at DATETIME,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (merchant_id) REFERENCES merchants(id)
      )
    `);

    // Create transactions table
    await this.run(`
      CREATE TABLE IF NOT EXISTS transactions (
        id TEXT PRIMARY KEY,
        payment_id TEXT NOT NULL,
        txid TEXT,
        amount INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        confirmations INTEGER DEFAULT 0,
        block_height INTEGER,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (payment_id) REFERENCES payments(id)
      )
    `);

    // Create webhook_logs table
    await this.run(`
      CREATE TABLE IF NOT EXISTS webhook_logs (
        id TEXT PRIMARY KEY,
        merchant_id TEXT NOT NULL,
        payment_id TEXT NOT NULL,
        url TEXT NOT NULL,
        payload TEXT NOT NULL, -- JSON string
        response_status INTEGER,
        response_body TEXT,
        attempts INTEGER DEFAULT 1,
        success BOOLEAN DEFAULT FALSE,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (merchant_id) REFERENCES merchants(id),
        FOREIGN KEY (payment_id) REFERENCES payments(id)
      )
    `);

    // Create payment_links table
    await this.run(`
      CREATE TABLE IF NOT EXISTS payment_links (
        id TEXT PRIMARY KEY,
        merchant_id TEXT NOT NULL,
        name TEXT NOT NULL,
        description TEXT,
        amount INTEGER NOT NULL,
        currency TEXT NOT NULL DEFAULT 'sbtc',
        active BOOLEAN DEFAULT TRUE,
        url TEXT NOT NULL,
        metadata TEXT, -- JSON string
        expires_at DATETIME NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (merchant_id) REFERENCES merchants(id)
      )
    `);

    // Ensure merchant_id column exists for older databases
    const paymentLinkCols = await this.all(`PRAGMA table_info(payment_links)`);
    const hasMerchantId = Array.isArray(paymentLinkCols)
      ? paymentLinkCols.some((c: any) => c.name === "merchant_id")
      : false;
    if (!hasMerchantId) {
      await this.run(`ALTER TABLE payment_links ADD COLUMN merchant_id TEXT`);
      console.log("Added merchant_id column to payment_links");
    }

    // Ensure expires_at column exists for older databases
    const cols = await this.all(`PRAGMA table_info(payment_links)`);
    const hasExpiresAt = Array.isArray(cols)
      ? cols.some((c: any) => c.name === "expires_at")
      : false;
    if (!hasExpiresAt) {
      await this.run(
        `ALTER TABLE payment_links ADD COLUMN expires_at DATETIME NULL`
      );
      console.log("Added expires_at column to payment_links");
    }

    // Create webhook_endpoints table
    await this.run(`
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
        FOREIGN KEY (merchant_id) REFERENCES merchants(id) ON DELETE CASCADE
      )
    `);

    // Create api_keys table for multiple API key management
    await this.run(`
      CREATE TABLE IF NOT EXISTS api_keys (
        id TEXT PRIMARY KEY,
        merchant_id TEXT NOT NULL,
        name TEXT NOT NULL,
        key_hash TEXT UNIQUE NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        last_used_at DATETIME,
        expires_at DATETIME,
        is_active BOOLEAN DEFAULT TRUE,
        FOREIGN KEY (merchant_id) REFERENCES merchants(id) ON DELETE CASCADE
      )
    `);

    // Create withdrawals table
    await this.run(`
      CREATE TABLE IF NOT EXISTS withdrawals (
        id TEXT PRIMARY KEY,
        merchant_id TEXT NOT NULL,
        amount INTEGER NOT NULL,
        destination_address TEXT NOT NULL,
        description TEXT,
        status TEXT NOT NULL DEFAULT 'pending',
        transaction_hash TEXT,
        fee_amount INTEGER DEFAULT 0,
        net_amount INTEGER NOT NULL,
        network_fee INTEGER DEFAULT 0,
        confirmations INTEGER DEFAULT 0,
        block_height INTEGER,
        failure_reason TEXT,
        requested_at DATETIME NOT NULL,
        processed_at DATETIME,
        broadcasted_at DATETIME,
        confirmed_at DATETIME,
        failed_at DATETIME,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (merchant_id) REFERENCES merchants(id) ON DELETE CASCADE
      )
    `);

    // Create balance_transactions table for tracking balance changes
    await this.run(`
      CREATE TABLE IF NOT EXISTS balance_transactions (
        id TEXT PRIMARY KEY,
        merchant_id TEXT NOT NULL,
        type TEXT NOT NULL, -- 'credit' or 'debit'
        amount INTEGER NOT NULL,
        description TEXT,
        reference_id TEXT, -- Could reference payment_id, withdrawal_id, etc.
        reference_type TEXT, -- 'payment', 'withdrawal', 'refund', etc.
        balance_before INTEGER NOT NULL,
        balance_after INTEGER NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (merchant_id) REFERENCES merchants(id) ON DELETE CASCADE
      )
    `);

    // Create balance_history table (used for idempotent balance updates)
    // Note: MerchantModel.updateBalance relies on this table and a unique index
    await this.run(`
      CREATE TABLE IF NOT EXISTS balance_history (
        merchant_id TEXT NOT NULL,
        transaction_type TEXT NOT NULL,
        transaction_id TEXT NOT NULL,
        amount_change INTEGER NOT NULL,
        balance_before INTEGER NOT NULL,
        balance_after INTEGER NOT NULL,
        description TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (merchant_id) REFERENCES merchants(id) ON DELETE CASCADE
      )
    `);

    // Create indexes for better performance
    await this.run(
      "CREATE INDEX IF NOT EXISTS idx_payments_merchant ON payments(merchant_id)"
    );
    await this.run(
      "CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status)"
    );
    await this.run(
      "CREATE INDEX IF NOT EXISTS idx_payments_address ON payments(payment_address)"
    );
    await this.run(
      "CREATE INDEX IF NOT EXISTS idx_transactions_payment ON transactions(payment_id)"
    );
    await this.run(
      "CREATE INDEX IF NOT EXISTS idx_transactions_txid ON transactions(txid)"
    );
    await this.run(
      "CREATE INDEX IF NOT EXISTS idx_webhook_logs_payment ON webhook_logs(payment_id)"
    );
    await this.run(
      "CREATE INDEX IF NOT EXISTS idx_payment_links_active ON payment_links(active)"
    );

    // Webhook endpoints indexes
    await this.run(
      "CREATE INDEX IF NOT EXISTS idx_webhook_endpoints_merchant ON webhook_endpoints(merchant_id)"
    );
    await this.run(
      "CREATE INDEX IF NOT EXISTS idx_webhook_endpoints_enabled ON webhook_endpoints(enabled)"
    );

    // API keys indexes
    await this.run(
      "CREATE INDEX IF NOT EXISTS idx_api_keys_merchant ON api_keys(merchant_id)"
    );
    await this.run(
      "CREATE INDEX IF NOT EXISTS idx_api_keys_active ON api_keys(is_active)"
    );
    await this.run(
      "CREATE INDEX IF NOT EXISTS idx_api_keys_hash ON api_keys(key_hash)"
    );

    // Withdrawals indexes
    await this.run(
      "CREATE INDEX IF NOT EXISTS idx_withdrawals_merchant ON withdrawals(merchant_id)"
    );
    await this.run(
      "CREATE INDEX IF NOT EXISTS idx_withdrawals_status ON withdrawals(status)"
    );
    await this.run(
      "CREATE INDEX IF NOT EXISTS idx_withdrawals_created ON withdrawals(created_at)"
    );
    await this.run(
      "CREATE INDEX IF NOT EXISTS idx_withdrawals_tx_hash ON withdrawals(transaction_hash)"
    );

    // Balance transactions indexes
    await this.run(
      "CREATE INDEX IF NOT EXISTS idx_balance_transactions_merchant ON balance_transactions(merchant_id)"
    );
    await this.run(
      "CREATE INDEX IF NOT EXISTS idx_balance_transactions_type ON balance_transactions(type)"
    );
    await this.run(
      "CREATE INDEX IF NOT EXISTS idx_balance_transactions_ref ON balance_transactions(reference_id, reference_type)"
    );
    await this.run(
      "CREATE INDEX IF NOT EXISTS idx_balance_transactions_created ON balance_transactions(created_at)"
    );

    // Balance history indexes (including unique constraint for idempotency)
    await this.run(
      "CREATE INDEX IF NOT EXISTS idx_balance_history_merchant ON balance_history(merchant_id)"
    );
    await this.run(
      "CREATE UNIQUE INDEX IF NOT EXISTS uniq_balance_history_tx ON balance_history(transaction_type, transaction_id)"
    );

    // Database migrations
    await this.runMigrations();

    console.log("Database initialized successfully");
  }

  // Database migrations
  private async runMigrations(): Promise<void> {
    // Migration 0: Add balance columns to merchants table
    const merchantColumns = await this.all(`PRAGMA table_info(merchants)`);
    const hasBalance = merchantColumns.some(
      (col: any) => col.name === "balance"
    );
    const hasBalanceUpdatedAt = merchantColumns.some(
      (col: any) => col.name === "balance_updated_at"
    );

    if (!hasBalance) {
      await this.run(
        `ALTER TABLE merchants ADD COLUMN balance INTEGER DEFAULT 0`
      );
      console.log("Added balance column to merchants table");
    }

    if (!hasBalanceUpdatedAt) {
      await this.run(
        `ALTER TABLE merchants ADD COLUMN balance_updated_at DATETIME`
      );
      console.log("Added balance_updated_at column to merchants table");
    }

    // Migration 1: Add expected_amount and received_amount to payments table
    const paymentColumns = await this.all(`PRAGMA table_info(payments)`);
    const hasExpectedAmount = paymentColumns.some(
      (col: any) => col.name === "expected_amount"
    );
    const hasReceivedAmount = paymentColumns.some(
      (col: any) => col.name === "received_amount"
    );
    const hasPaymentRedirectUrl = paymentColumns.some(
      (col: any) => col.name === "redirect_url"
    );

    if (!hasExpectedAmount) {
      await this.run(`ALTER TABLE payments ADD COLUMN expected_amount INTEGER`);
      // Copy existing amount values to expected_amount for backward compatibility
      await this.run(
        `UPDATE payments SET expected_amount = amount WHERE expected_amount IS NULL`
      );
      console.log("Added expected_amount column to payments table");
    }

    if (!hasReceivedAmount) {
      await this.run(`ALTER TABLE payments ADD COLUMN received_amount INTEGER`);
      console.log("Added received_amount column to payments table");
    }

    if (!hasPaymentRedirectUrl) {
      await this.run(`ALTER TABLE payments ADD COLUMN redirect_url TEXT`);
      console.log("Added redirect_url column to payments table");
    }

    // Migration 2: Add redirect_url to payment_links table
    const paymentLinkColumns = await this.all(
      `PRAGMA table_info(payment_links)`
    );
    const hasPaymentLinkRedirectUrl = paymentLinkColumns.some(
      (col: any) => col.name === "redirect_url"
    );

    if (!hasPaymentLinkRedirectUrl) {
      await this.run(`ALTER TABLE payment_links ADD COLUMN redirect_url TEXT`);
      console.log("Added redirect_url column to payment_links table");
    }

    // Migration 3: Add archived and deleted fields to payments table
    const hasArchivedField = paymentColumns.some(
      (col: any) => col.name === "archived"
    );
    const hasDeletedField = paymentColumns.some(
      (col: any) => col.name === "deleted"
    );
    const hasArchivedAtField = paymentColumns.some(
      (col: any) => col.name === "archived_at"
    );
    const hasDeletedAtField = paymentColumns.some(
      (col: any) => col.name === "deleted_at"
    );

    if (!hasArchivedField) {
      await this.run(
        `ALTER TABLE payments ADD COLUMN archived BOOLEAN DEFAULT 0`
      );
      console.log("Added archived column to payments table");
    }

    if (!hasDeletedField) {
      await this.run(
        `ALTER TABLE payments ADD COLUMN deleted BOOLEAN DEFAULT 0`
      );
      console.log("Added deleted column to payments table");
    }

    if (!hasArchivedAtField) {
      await this.run(`ALTER TABLE payments ADD COLUMN archived_at DATETIME`);
      console.log("Added archived_at column to payments table");
    }

    if (!hasDeletedAtField) {
      await this.run(`ALTER TABLE payments ADD COLUMN deleted_at DATETIME`);
      console.log("Added deleted_at column to payments table");
    }

    // Create indexes for archive/delete fields after ensuring they exist
    await this.run(
      "CREATE INDEX IF NOT EXISTS idx_payments_archived ON payments(archived)"
    );
    await this.run(
      "CREATE INDEX IF NOT EXISTS idx_payments_deleted ON payments(deleted)"
    );

    // Migration 4: Add new withdrawal fields for enhanced functionality
    const withdrawalColumns = await this.all(`PRAGMA table_info(withdrawals)`);
    const hasNetworkFee = withdrawalColumns.some(
      (col: any) => col.name === "network_fee"
    );
    const hasConfirmations = withdrawalColumns.some(
      (col: any) => col.name === "confirmations"
    );
    const hasBlockHeight = withdrawalColumns.some(
      (col: any) => col.name === "block_height"
    );
    const hasBroadcastedAt = withdrawalColumns.some(
      (col: any) => col.name === "broadcasted_at"
    );
    const hasFailedAt = withdrawalColumns.some(
      (col: any) => col.name === "failed_at"
    );

    if (!hasNetworkFee) {
      await this.run(
        `ALTER TABLE withdrawals ADD COLUMN network_fee INTEGER DEFAULT 0`
      );
      console.log("Added network_fee column to withdrawals table");
    }

    if (!hasConfirmations) {
      await this.run(
        `ALTER TABLE withdrawals ADD COLUMN confirmations INTEGER DEFAULT 0`
      );
      console.log("Added confirmations column to withdrawals table");
    }

    if (!hasBlockHeight) {
      await this.run(`ALTER TABLE withdrawals ADD COLUMN block_height INTEGER`);
      console.log("Added block_height column to withdrawals table");
    }

    if (!hasBroadcastedAt) {
      await this.run(
        `ALTER TABLE withdrawals ADD COLUMN broadcasted_at DATETIME`
      );
      console.log("Added broadcasted_at column to withdrawals table");
    }

    if (!hasFailedAt) {
      await this.run(`ALTER TABLE withdrawals ADD COLUMN failed_at DATETIME`);
      console.log("Added failed_at column to withdrawals table");
    }
  }

  // Generic query methods
  async get(sql: string, params: any[] = []): Promise<any> {
    return new Promise((resolve, reject) => {
      this.db.get(sql, params, (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });
  }

  async all(sql: string, params: any[] = []): Promise<any[]> {
    return new Promise((resolve, reject) => {
      this.db.all(sql, params, (err, rows) => {
        if (err) reject(err);
        else resolve(rows || []);
      });
    });
  }

  async run(sql: string, params: any[] = []): Promise<sqlite3.RunResult> {
    return new Promise((resolve, reject) => {
      this.db.run(sql, params, function (err) {
        if (err) reject(err);
        else resolve(this);
      });
    });
  }

  async close(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.db.close((err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  }

  // Transaction support
  async beginTransaction(): Promise<void> {
    await this.run("BEGIN TRANSACTION");
  }

  async commitTransaction(): Promise<void> {
    await this.run("COMMIT");
  }

  async rollbackTransaction(): Promise<void> {
    await this.run("ROLLBACK");
  }
}

// Singleton instance
let dbInstance: Database | null = null;

export const getDatabase = (dbPath?: string): Database => {
  if (!dbInstance) {
    if (!dbPath) {
      throw new Error("Database path is required for first initialization");
    }
    dbInstance = new Database(dbPath);
  }
  return dbInstance;
};

// Initialize database if run directly
if (require.main === module) {
  const dbPath = process.env.DATABASE_PATH || "./data/database.sqlite";
  const db = getDatabase(dbPath);

  db.init()
    .then(() => {
      console.log("Database setup completed");
      process.exit(0);
    })
    .catch((error) => {
      console.error("Database setup failed:", error);
      process.exit(1);
    });
}
