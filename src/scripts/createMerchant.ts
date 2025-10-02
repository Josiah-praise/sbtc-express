#!/usr/bin/env node

import { MerchantModel } from "../models/Merchant";
import { generateApiKey, hashApiKey } from "../utils/crypto";
import { getDatabase } from "../utils/database";
import { config } from "../utils/config";

async function createMerchant(email: string, name: string): Promise<void> {
  try {
    // Initialize database
    const db = getDatabase(config.databasePath);
    await db.init();

    const merchantModel = new MerchantModel();

    // Check if merchant already exists
    const existingMerchant = await merchantModel.findByEmail(email);
    if (existingMerchant) {
      console.log(`Merchant with email ${email} already exists:`);
      console.log(`  ID: ${existingMerchant.id}`);
      console.log(`  Name: ${existingMerchant.name}`);
      return;
    }

    // Generate API key
    const apiKey = generateApiKey("sk_test");
    const apiKeyHash = await hashApiKey(apiKey);

    // Create merchant
    const merchant = await merchantModel.create({
      email,
      name,
      apiKeyHash,
    });

    console.log("✅ Merchant created successfully!");
    console.log(`  ID: ${merchant.id}`);
    console.log(`  Email: ${merchant.email}`);
    console.log(`  Name: ${merchant.name}`);
    console.log(`  API Key: ${apiKey}`);
    console.log(`  Webhook Secret: ${merchant.webhook_secret}`);
    console.log("");
    console.log("🔐 Save this API key - it will not be shown again!");
    console.log("");
    console.log("📝 You can now test the API with:");
    console.log(
      `curl -X POST ${config.backendBaseUrl}/api/v1/payments \\`
    );
    console.log(`  -H "Authorization: Bearer ${apiKey}" \\`);
    console.log(`  -H "Content-Type: application/json" \\`);
    console.log(`  -d '{"amount": 100000, "description": "Test payment"}'`);
  } catch (error) {
    console.error("❌ Error creating merchant:", error);
    process.exit(1);
  } finally {
    await getDatabase().close();
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);

  if (args.length < 2) {
    console.log("Usage: npm run create-merchant <email> <name>");
    console.log(
      'Example: npm run create-merchant "test@example.com" "Test Merchant"'
    );
    process.exit(1);
  }

  const [email, name] = args;
  await createMerchant(email, name);
}

if (require.main === module) {
  main().catch(console.error);
}
