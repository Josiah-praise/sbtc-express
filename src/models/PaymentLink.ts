import { getDatabase } from "../utils/database";
import { generateId } from "../utils/crypto";
import { config } from "../utils/config";

export interface PaymentLink {
  id: string;
  merchant_id: string;
  name: string;
  description?: string;
  amount: number;
  currency: "sbtc";
  active: boolean;
  url: string;
  redirect_url?: string; // Optional URL to redirect to after payment confirmation
  metadata?: Record<string, any>;
  expires_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface CreatePaymentLinkData {
  name: string;
  description?: string;
  amount: number;
  currency?: "sbtc";
  active?: boolean;
  redirect_url?: string; // Optional URL to redirect to after payment confirmation
  metadata?: Record<string, any>;
  expires_at?: string | null; // ISO string or null
  merchant_id: string;
}

export class PaymentLinkModel {
  private db = getDatabase(config.databasePath);

  async create(data: CreatePaymentLinkData): Promise<PaymentLink> {
    const id = generateId("plink");
    const url = `${config.frontendBaseUrl}/pay/${id}`;
    const now = new Date().toISOString();

    const paymentLink: PaymentLink = {
      id,
      merchant_id: data.merchant_id,
      name: data.name,
      description: data.description,
      amount: data.amount,
      currency: "sbtc",
      active: data.active !== false,
      url,
      redirect_url: data.redirect_url,
      metadata: data.metadata,
      expires_at: data.expires_at ?? null,
      created_at: now,
      updated_at: now,
    };

    await this.db.run(
      `INSERT INTO payment_links (
        id, merchant_id, name, description, amount, currency, active, url, redirect_url, metadata, expires_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        paymentLink.id,
        paymentLink.merchant_id,
        paymentLink.name,
        paymentLink.description || null,
        paymentLink.amount,
        paymentLink.currency,
        paymentLink.active ? 1 : 0,
        paymentLink.url,
        paymentLink.redirect_url || null,
        JSON.stringify(paymentLink.metadata || {}),
        paymentLink.expires_at || null,
        paymentLink.created_at,
        paymentLink.updated_at,
      ]
    );

    console.log("🔗 PAYMENT LINK CREATED - Full Object:");
    console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
    console.log(JSON.stringify(paymentLink, null, 2));
    console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
    return paymentLink;
  }

  async findById(
    id: string,
    merchant_id?: string
  ): Promise<PaymentLink | null> {
    let query = "SELECT * FROM payment_links WHERE id = ?";
    const params: any[] = [id];

    if (merchant_id) {
      query += " AND merchant_id = ?";
      params.push(merchant_id);
    }

    const row = await this.db.get(query, params);
    return row ? this.mapRowToPaymentLink(row) : null;
  }

  async findAll(options?: {
    limit?: number;
    offset?: number;
    active?: boolean;
    search?: string;
    merchant_id?: string;
  }): Promise<PaymentLink[]> {
    const {
      limit = 50,
      offset = 0,
      active,
      search,
      merchant_id,
    } = options || {};

    let query = "SELECT * FROM payment_links";
    const where: string[] = [];
    const params: any[] = [];

    // Always filter by merchant_id if provided
    if (merchant_id) {
      where.push("merchant_id = ?");
      params.push(merchant_id);
    }

    if (active !== undefined) {
      // If filtering by active, consider expiration: active AND (expires_at IS NULL OR expires_at > now)
      where.push("active = ?");
      params.push(active ? 1 : 0);
      if (active) {
        where.push("(expires_at IS NULL OR expires_at > ?)");
        params.push(new Date().toISOString());
      }
    }

    if (search) {
      where.push("(name LIKE ? OR description LIKE ?)");
      params.push(`%${search}%`, `%${search}%`);
    }

    if (where.length > 0) {
      query += " WHERE " + where.join(" AND ");
    }

    query += " ORDER BY created_at DESC LIMIT ? OFFSET ?";
    params.push(limit, offset);

    const rows = await this.db.all(query, params);
    return rows.map(this.mapRowToPaymentLink);
  }

  async update(
    id: string,
    data: Partial<CreatePaymentLinkData>,
    merchant_id?: string
  ): Promise<PaymentLink | null> {
    const fields: string[] = [];
    const values: any[] = [];

    if (data.name !== undefined) {
      fields.push("name = ?");
      values.push(data.name);
    }

    if (data.description !== undefined) {
      fields.push("description = ?");
      values.push(data.description);
    }

    if (data.amount !== undefined) {
      fields.push("amount = ?");
      values.push(data.amount);
    }

    if (data.redirect_url !== undefined) {
      fields.push("redirect_url = ?");
      values.push(data.redirect_url || null);
    }

    if (data.active !== undefined) {
      fields.push("active = ?");
      values.push(data.active ? 1 : 0);
    }

    if (data.metadata !== undefined) {
      fields.push("metadata = ?");
      values.push(JSON.stringify(data.metadata || {}));
    }

    if (data.expires_at !== undefined) {
      fields.push("expires_at = ?");
      values.push(data.expires_at || null);
    }

    if (fields.length === 0) {
      return this.findById(id, merchant_id);
    }

    fields.push("updated_at = ?");
    values.push(new Date().toISOString());
    values.push(id);

    let query = `UPDATE payment_links SET ${fields.join(", ")} WHERE id = ?`;

    if (merchant_id) {
      query += " AND merchant_id = ?";
      values.push(merchant_id);
    }

    await this.db.run(query, values);
    return this.findById(id, merchant_id);
  }

  async delete(id: string, merchant_id?: string): Promise<boolean> {
    let query = "DELETE FROM payment_links WHERE id = ?";
    const params: any[] = [id];

    if (merchant_id) {
      query += " AND merchant_id = ?";
      params.push(merchant_id);
    }

    const result = await this.db.run(query, params);
    return result.changes > 0;
  }

  async getStats(merchant_id?: string): Promise<{
    totalLinks: number;
    activeLinks: number;
    totalPayments: number;
  }> {
    let linkQuery = `
      SELECT 
        COUNT(*) as totalLinks,
        SUM(CASE WHEN active = 1 THEN 1 ELSE 0 END) as activeLinks
      FROM payment_links
    `;
    const linkParams: any[] = [];

    if (merchant_id) {
      linkQuery += " WHERE merchant_id = ?";
      linkParams.push(merchant_id);
    }

    const linkStats = await this.db.get(linkQuery, linkParams);

    let paymentQuery = `
      SELECT COUNT(*) as totalPayments
      FROM payments
      WHERE payment_link_id IS NOT NULL
    `;
    const paymentParams: any[] = [];

    if (merchant_id) {
      paymentQuery += ` AND payment_link_id IN (
        SELECT id FROM payment_links WHERE merchant_id = ?
      )`;
      paymentParams.push(merchant_id);
    }

    const paymentStats = await this.db.get(paymentQuery, paymentParams);

    return {
      totalLinks: linkStats.totalLinks || 0,
      activeLinks: linkStats.activeLinks || 0,
      totalPayments: paymentStats.totalPayments || 0,
    };
  }

  private mapRowToPaymentLink(row: any): PaymentLink {
    return {
      id: row.id,
      merchant_id: row.merchant_id,
      name: row.name,
      description: row.description,
      amount: row.amount,
      currency: row.currency,
      active: row.active === 1,
      url: row.url,
      redirect_url: row.redirect_url || undefined,
      metadata: row.metadata ? JSON.parse(row.metadata) : undefined,
      expires_at: row.expires_at ?? null,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  }
}
