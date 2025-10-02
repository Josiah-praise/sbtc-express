#!/usr/bin/env node

/**
 * sBTC Express Balance & Withdrawals Migration Runner
 * Adds balance tracking and withdrawal system to merchants
 */

const fs = require("fs");
const path = require("path");
const sqlite3 = require("sqlite3").verbose();

// Database configuration
const dbPath = path.join(__dirname, "..", "data", "database.sqlite");
const migrationPath = path.join(__dirname, "007-balance-withdrawals.sql");

console.log("🚀 sBTC Express Balance & Withdrawals Migration");
console.log("==============================================");

try {
  // Ensure data directory exists
  const dataDir = path.dirname(dbPath);
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
    console.log("📁 Created data directory");
  }

  // Connect to database
  const db = new sqlite3.Database(dbPath);
  console.log("📊 Connected to database");

  // Read migration SQL
  const migrationSQL = fs.readFileSync(migrationPath, "utf8");

  // Execute migration in a transaction
  db.serialize(() => {
    db.run("BEGIN TRANSACTION", (err) => {
      if (err) {
        console.error("Failed to begin transaction:", err);
        process.exit(1);
      }
    });

    // Split by semicolon and execute each statement
    const statements = migrationSQL
      .split(";")
      .map((stmt) => stmt.trim())
      .filter((stmt) => stmt.length > 0);

    let completed = 0;
    let hasError = false;

    statements.forEach((statement, index) => {
      db.run(statement, (err) => {
        if (err) {
          // Some statements might fail if they already exist, that's OK
          if (
            !err.message.includes("already exists") &&
            !err.message.includes("duplicate column name")
          ) {
            console.error(`❌ Statement ${index + 1} failed:`, err.message);
            hasError = true;
          } else {
            console.log(`⚠️  Statement ${index + 1} skipped (already exists)`);
          }
        } else {
          console.log(
            `✅ Executed statement ${index + 1}/${statements.length}`
          );
        }

        completed++;

        if (completed === statements.length) {
          if (hasError) {
            db.run("ROLLBACK", () => {
              console.error("❌ Migration rolled back due to errors");
              db.close();
              process.exit(1);
            });
          } else {
            db.run("COMMIT", (err) => {
              if (err) {
                console.error("❌ Failed to commit transaction:", err);
                process.exit(1);
              }

              console.log("✨ Balance & Withdrawals migration completed successfully!");
              console.log("");
              console.log("🎉 Your sBTC Express backend now supports:");
              console.log("   • Merchant balance tracking");
              console.log("   • Withdrawal management");
              console.log("   • Balance history auditing");
              console.log("   • Custodial wallet operations");
              console.log("");
              console.log("🔧 Ready for custodial wallet features!");

              db.close();
            });
          }
        }
      });
    });
  });
} catch (error) {
  console.error("❌ Migration failed:", error.message);
  process.exit(1);
}