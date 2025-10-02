import { getDatabase } from "../utils/database";
import { Merchant } from "../types";
import {
  generateMerchantId,
  generateWebhookSecret,
  hashPassword,
  verifyPassword,
} from "../utils/crypto";
import { config } from "../utils/config";

export class MerchantModel {
  private db = getDatabase(config.databasePath);

  // Create merchant with password (for web registration)
  async createWithPassword(data: {
    email: string;
    password: string;
    business_name?: string;
  }): Promise<Merchant> {
    const passwordHash = await hashPassword(data.password);

    const merchant: Merchant = {
      id: generateMerchantId(),
      email: data.email,
      name: data.email, // Use email as name initially
      business_name: data.business_name,
      password_hash: passwordHash,
      webhook_secret: generateWebhookSecret(),
      balance: 0,
      balance_updated_at: new Date(),
      created_at: new Date(),
      updated_at: new Date(),
    };

    await this.db.run(
      `INSERT INTO merchants (id, email, name, business_name, password_hash, webhook_secret, balance, balance_updated_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        merchant.id,
        merchant.email,
        merchant.name,
        merchant.business_name,
        merchant.password_hash,
        merchant.webhook_secret,
        0, // Initial balance
        new Date().toISOString(), // balance_updated_at
        merchant.created_at.toISOString(),
        merchant.updated_at.toISOString(),
      ]
    );

    return merchant;
  }

  // Legacy create method (for API key based merchants)
  async create(data: {
    email: string;
    name: string;
    apiKeyHash: string;
    webhookUrl?: string;
  }): Promise<Merchant> {
    const merchant: Merchant = {
      id: generateMerchantId(),
      email: data.email,
      name: data.name,
      api_key_hash: data.apiKeyHash,
      webhook_url: data.webhookUrl,
      webhook_secret: generateWebhookSecret(),
      balance: 0,
      balance_updated_at: new Date(),
      created_at: new Date(),
      updated_at: new Date(),
    };

    await this.db.run(
      `INSERT INTO merchants (id, email, name, api_key_hash, webhook_url, webhook_secret, balance, balance_updated_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        merchant.id,
        merchant.email,
        merchant.name,
        merchant.api_key_hash,
        merchant.webhook_url,
        merchant.webhook_secret,
        0, // Initial balance
        new Date().toISOString(), // balance_updated_at
        merchant.created_at.toISOString(),
        merchant.updated_at.toISOString(),
      ]
    );

    return merchant;
  }

  // Authenticate merchant with password
  async authenticate(
    email: string,
    password: string
  ): Promise<Merchant | null> {
    const merchant = await this.findByEmail(email);
    if (!merchant || !merchant.password_hash) {
      return null;
    }

    const isValid = await verifyPassword(password, merchant.password_hash);
    return isValid ? merchant : null;
  }

  async findById(id: string): Promise<Merchant | null> {
    const row = await this.db.get("SELECT * FROM merchants WHERE id = ?", [id]);
    return row ? this.mapRowToMerchant(row) : null;
  }

  async findByEmail(email: string): Promise<Merchant | null> {
    const row = await this.db.get("SELECT * FROM merchants WHERE email = ?", [
      email,
    ]);
    return row ? this.mapRowToMerchant(row) : null;
  }

  async findByApiKeyHash(apiKeyHash: string): Promise<Merchant | null> {
    const row = await this.db.get(
      "SELECT * FROM merchants WHERE api_key_hash = ?",
      [apiKeyHash]
    );
    return row ? this.mapRowToMerchant(row) : null;
  }

  async update(
    id: string,
    data: Partial<Pick<Merchant, "name" | "business_name" | "webhook_url">>
  ): Promise<Merchant | null> {
    const updates: string[] = [];
    const values: any[] = [];

    if (data.name !== undefined) {
      updates.push("name = ?");
      values.push(data.name);
    }

    if (data.business_name !== undefined) {
      updates.push("business_name = ?");
      values.push(data.business_name);
    }

    if (data.webhook_url !== undefined) {
      updates.push("webhook_url = ?");
      values.push(data.webhook_url);
    }

    if (updates.length === 0) {
      return this.findById(id);
    }

    updates.push("updated_at = ?");
    values.push(new Date().toISOString());
    values.push(id);

    await this.db.run(
      `UPDATE merchants SET ${updates.join(", ")} WHERE id = ?`,
      values
    );

    return this.findById(id);
  }

  // Balance management methods
  async getBalance(merchantId: string): Promise<number> {
    const row = await this.db.get(
      "SELECT balance FROM merchants WHERE id = ?",
      [merchantId]
    );
    return row ? row.balance : 0;
  }

  async updateBalance(
    merchantId: string,
    amount: number,
    transactionId: string,
    transactionType: string
  ): Promise<Merchant | null> {
    const currentMerchant = await this.findById(merchantId);
    if (!currentMerchant) {
      throw new Error("Merchant not found");
    }

    // Idempotency: if this transaction has already been applied, return current merchant untouched
    const existing = await this.db.get(
      `SELECT 1 FROM balance_history WHERE transaction_type = ? AND transaction_id = ? LIMIT 1`,
      [transactionType, transactionId]
    );
    if (existing) {
      return currentMerchant;
    }

    const balanceBefore = currentMerchant.balance;
    const balanceAfter = balanceBefore + amount;

    if (balanceAfter < 0) {
      throw new Error("Insufficient balance");
    }

    // Update merchant balance in a transaction
    await this.db.run("BEGIN TRANSACTION");

    try {
      // Update merchant balance
      await this.db.run(
        `UPDATE merchants SET balance = ?, balance_updated_at = ?, updated_at = ? WHERE id = ?`,
        [
          balanceAfter,
          new Date().toISOString(),
          new Date().toISOString(),
          merchantId,
        ]
      );

      // Record balance history for auditing
      await this.db.run(
        `INSERT INTO balance_history (merchant_id, transaction_type, transaction_id, amount_change, balance_before, balance_after, description, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          merchantId,
          transactionType,
          transactionId,
          amount,
          balanceBefore,
          balanceAfter,
          `Balance ${amount > 0 ? "credit" : "debit"} from ${transactionType}`,
          new Date().toISOString(),
        ]
      );

      await this.db.run("COMMIT");

      return this.findById(merchantId);
    } catch (error) {
      await this.db.run("ROLLBACK");
      throw error;
    }
  }

  async validateSufficientBalance(
    merchantId: string,
    amount: number
  ): Promise<boolean> {
    const balance = await this.getBalance(merchantId);
    return balance >= amount;
  }

  async delete(id: string): Promise<boolean> {
    const result = await this.db.run("DELETE FROM merchants WHERE id = ?", [
      id,
    ]);
    return result.changes! > 0;
  }

  private mapRowToMerchant(row: any): Merchant {
    return {
      id: row.id,
      email: row.email,
      name: row.name,
      business_name: row.business_name,
      api_key_hash: row.api_key_hash,
      password_hash: row.password_hash,
      webhook_url: row.webhook_url,
      webhook_secret: row.webhook_secret,
      balance: row.balance || 0,
      balance_updated_at: new Date(row.balance_updated_at || row.created_at),
      created_at: new Date(row.created_at),
      updated_at: new Date(row.updated_at),
    };
  }
}
