import { getDatabase } from "../utils/database";
import { ApiKey } from "../types";
import { generateId, generateApiKey, hashApiKey } from "../utils/crypto";
import { config } from "../utils/config";

export class ApiKeyModel {
  private db = getDatabase(config.databasePath);

  async create(data: {
    merchant_id: string;
    name: string;
    expires_at?: Date;
  }): Promise<{ apiKey: ApiKey; plainTextKey: string }> {
    const plainTextKey = generateApiKey();
    const keyHash = await hashApiKey(plainTextKey);

    const apiKey: ApiKey = {
      id: generateId("ak"),
      merchant_id: data.merchant_id,
      name: data.name,
      key_hash: keyHash,
      created_at: new Date(),
      expires_at: data.expires_at,
      is_active: true,
    };

    await this.db.run(
      `INSERT INTO api_keys (id, merchant_id, name, key_hash, created_at, expires_at, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        apiKey.id,
        apiKey.merchant_id,
        apiKey.name,
        apiKey.key_hash,
        apiKey.created_at.toISOString(),
        apiKey.expires_at?.toISOString(),
        apiKey.is_active ? 1 : 0,
      ]
    );

    return { apiKey, plainTextKey };
  }

  async findById(id: string): Promise<ApiKey | null> {
    const row = await this.db.get("SELECT * FROM api_keys WHERE id = ?", [id]);
    return row ? this.mapRowToApiKey(row) : null;
  }

  async findByMerchantId(merchantId: string): Promise<ApiKey[]> {
    const rows = await this.db.all(
      "SELECT * FROM api_keys WHERE merchant_id = ? ORDER BY created_at DESC",
      [merchantId]
    );
    return rows.map(this.mapRowToApiKey);
  }

  async findByKeyHash(keyHash: string): Promise<ApiKey | null> {
    const row = await this.db.get(
      "SELECT * FROM api_keys WHERE key_hash = ? AND is_active = 1",
      [keyHash]
    );
    return row ? this.mapRowToApiKey(row) : null;
  }

  async findAllActive(): Promise<ApiKey[]> {
    const rows = await this.db.all(
      "SELECT * FROM api_keys WHERE is_active = 1"
    );
    return rows.map(this.mapRowToApiKey);
  }

  async updateLastUsed(id: string): Promise<void> {
    await this.db.run("UPDATE api_keys SET last_used_at = ? WHERE id = ?", [
      new Date().toISOString(),
      id,
    ]);
  }

  async deactivate(id: string): Promise<boolean> {
    const result = await this.db.run(
      "UPDATE api_keys SET is_active = 0 WHERE id = ?",
      [id]
    );
    return result.changes! > 0;
  }

  async delete(id: string): Promise<boolean> {
    const result = await this.db.run("DELETE FROM api_keys WHERE id = ?", [id]);
    return result.changes! > 0;
  }

  private mapRowToApiKey(row: any): ApiKey {
    return {
      id: row.id,
      merchant_id: row.merchant_id,
      name: row.name,
      key_hash: row.key_hash,
      created_at: new Date(row.created_at),
      last_used_at: row.last_used_at ? new Date(row.last_used_at) : undefined,
      expires_at: row.expires_at ? new Date(row.expires_at) : undefined,
      is_active: Boolean(row.is_active),
    };
  }
}
