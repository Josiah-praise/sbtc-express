const { getDatabase } = require("../dist/utils/database");

async function runMigration() {
  console.log("Running webhook endpoints migration...");

  try {
    const db = getDatabase("./database.sqlite");

    // Check if the table already exists
    const tableExists = await db.get(`
      SELECT name FROM sqlite_master 
      WHERE type='table' AND name='webhook_endpoints'
    `);

    if (tableExists) {
      console.log(
        "Webhook endpoints table already exists, skipping migration."
      );
      return;
    }

    // Create webhook_endpoints table
    await db.run(`
      CREATE TABLE webhook_endpoints (
        id TEXT PRIMARY KEY,
        merchant_id TEXT NOT NULL,
        url TEXT NOT NULL,
        secret TEXT NOT NULL,
        enabled INTEGER DEFAULT 1,
        events TEXT NOT NULL, -- JSON array of event types
        description TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        last_delivery_at TEXT,
        last_delivery_status INTEGER
      )
    `);

    // Create indexes
    await db.run(
      "CREATE INDEX idx_webhook_endpoints_merchant_id ON webhook_endpoints(merchant_id)"
    );
    await db.run(
      "CREATE INDEX idx_webhook_endpoints_enabled ON webhook_endpoints(enabled)"
    );

    console.log("✅ Webhook endpoints table created successfully!");

    // Close the database connection
    await db.close();
  } catch (error) {
    console.error("❌ Migration failed:", error);
    process.exit(1);
  }
}

runMigration();
