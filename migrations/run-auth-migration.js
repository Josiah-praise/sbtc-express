#!/usr/bin/env node

/**
 * Migration script to add authentication support
 * Adds password_hash, business_name fields and api_keys table
 */

const { getDatabase } = require("../src/utils/database");
const { config } = require("../src/utils/config");
const fs = require("fs");
const path = require("path");

async function runMigration() {
  try {
    // Initialize database
    const db = getDatabase(config.databasePath);
    await db.init();

    console.log("🔄 Running authentication migration...");

    // Read migration SQL
    const migrationPath = path.join(__dirname, "003-add-authentication.sql");
    const migrationSQL = fs.readFileSync(migrationPath, "utf8");

    // Split by semicolon and execute each statement
    const statements = migrationSQL
      .split(";")
      .map((s) => s.trim())
      .filter((s) => s.length > 0 && !s.startsWith("--"));

    for (const statement of statements) {
      try {
        await db.run(statement);
        console.log(`✅ Executed: ${statement.substring(0, 50)}...`);
      } catch (error) {
        // Ignore "column already exists" errors
        if (
          error.message.includes("duplicate column name") ||
          error.message.includes("already exists")
        ) {
          console.log(
            `⚠️  Skipped (already exists): ${statement.substring(0, 50)}...`
          );
        } else {
          throw error;
        }
      }
    }

    console.log("✅ Authentication migration completed successfully!");
  } catch (error) {
    console.error("❌ Migration failed:", error);
    process.exit(1);
  } finally {
    await getDatabase().close();
  }
}

if (require.main === module) {
  runMigration().catch(console.error);
}
