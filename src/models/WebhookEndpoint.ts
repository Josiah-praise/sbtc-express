import { getDatabase } from "../utils/database";
import { config } from "../utils/config";
import crypto from "crypto";

export interface WebhookEndpoint {
  id: string;
  merchant_id: string;
  url: string;
  events: string[]; // Column name in DB is 'events'
  description?: string;
  secret: string;
  enabled: boolean; // Changed from status to enabled
  created_at: Date;
  updated_at: Date;
  last_delivery_at?: Date;
  last_delivery_status?: number;
}

export interface CreateWebhookEndpointData {
  url: string;
  enabled_events: string[];
  description?: string;
  merchantId?: string; // Added by controller
}

export interface WebhookDelivery {
  id: string;
  endpoint_id: string;
  event_id: string;
  event_type: string;
  delivery_attempt: number;
  response_status_code?: number;
  response_body?: string;
  success: boolean;
  attempted_at: Date;
  delivered_at?: Date;
}

export class WebhookEndpointModel {
  private db = getDatabase(config.databasePath);

  async create(
    data: CreateWebhookEndpointData & { merchantId: string }
  ): Promise<WebhookEndpoint> {
    const webhookEndpoint: WebhookEndpoint = {
      id: `we_${crypto.randomBytes(16).toString("hex")}`,
      merchant_id: data.merchantId,
      url: data.url,
      events: data.enabled_events,
      description: data.description,
      secret: `whsec_${crypto.randomBytes(32).toString("hex")}`,
      enabled: true,
      created_at: new Date(),
      updated_at: new Date(),
    };

    await this.db.run(
      `INSERT INTO webhook_endpoints (id, merchant_id, url, events, description, secret, enabled, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        webhookEndpoint.id,
        webhookEndpoint.merchant_id,
        webhookEndpoint.url,
        JSON.stringify(webhookEndpoint.events),
        webhookEndpoint.description,
        webhookEndpoint.secret,
        webhookEndpoint.enabled ? 1 : 0,
        webhookEndpoint.created_at.toISOString(),
        webhookEndpoint.updated_at.toISOString(),
      ]
    );

    return webhookEndpoint;
  }

  async findById(id: string): Promise<WebhookEndpoint | null> {
    const row = await this.db.get(
      "SELECT * FROM webhook_endpoints WHERE id = ?",
      [id]
    );
    return row ? this.mapRowToWebhookEndpoint(row) : null;
  }

  async findByIdAndMerchant(
    id: string,
    merchantId: string
  ): Promise<WebhookEndpoint | null> {
    const row = await this.db.get(
      "SELECT * FROM webhook_endpoints WHERE id = ? AND merchant_id = ?",
      [id, merchantId]
    );
    return row ? this.mapRowToWebhookEndpoint(row) : null;
  }

  async findByMerchantId(
    merchantId: string,
    options: {
      limit?: number;
      offset?: number;
      enabled?: boolean;
    } = {}
  ): Promise<WebhookEndpoint[]> {
    const { limit = 50, offset = 0, enabled } = options;

    let query = "SELECT * FROM webhook_endpoints WHERE merchant_id = ?";
    const params: any[] = [merchantId];

    if (enabled !== undefined) {
      query += " AND enabled = ?";
      params.push(enabled ? 1 : 0);
    }

    query += " ORDER BY created_at DESC LIMIT ? OFFSET ?";
    params.push(limit, offset);

    const rows = await this.db.all(query, params);
    return rows.map(this.mapRowToWebhookEndpoint);
  }

  async updateByIdAndMerchant(
    id: string,
    merchantId: string,
    data: Partial<
      CreateWebhookEndpointData & { secret?: string; enabled?: boolean }
    >
  ): Promise<WebhookEndpoint | null> {
    const fields: string[] = [];
    const values: any[] = [];

    if (data.url !== undefined) {
      fields.push("url = ?");
      values.push(data.url);
    }

    if (data.enabled_events !== undefined) {
      fields.push("events = ?");
      values.push(JSON.stringify(data.enabled_events));
    }

    if (data.description !== undefined) {
      fields.push("description = ?");
      values.push(data.description);
    }

    if (data.secret !== undefined) {
      fields.push("secret = ?");
      values.push(data.secret);
    }

    if (data.enabled !== undefined) {
      fields.push("enabled = ?");
      values.push(data.enabled ? 1 : 0);
    }

    if (fields.length === 0) {
      return this.findByIdAndMerchant(id, merchantId);
    }

    fields.push("updated_at = ?");
    values.push(new Date().toISOString());
    values.push(id, merchantId);

    const query = `UPDATE webhook_endpoints SET ${fields.join(
      ", "
    )} WHERE id = ? AND merchant_id = ?`;

    const result = await this.db.run(query, values);

    if (result.changes === 0) {
      return null;
    }

    return this.findByIdAndMerchant(id, merchantId);
  }

  async deleteByIdAndMerchant(
    id: string,
    merchantId: string
  ): Promise<boolean> {
    const result = await this.db.run(
      "DELETE FROM webhook_endpoints WHERE id = ? AND merchant_id = ?",
      [id, merchantId]
    );
    return result.changes > 0;
  }

  async findEnabledEndpointsForEvent(
    merchantId: string,
    eventType: string
  ): Promise<WebhookEndpoint[]> {
    const rows = await this.db.all(
      `SELECT * FROM webhook_endpoints 
       WHERE merchant_id = ? 
       AND enabled = 1 
       AND events LIKE '%' || ? || '%'`,
      [merchantId, eventType]
    );

    // Filter to ensure exact event match (not substring)
    return rows
      .map(this.mapRowToWebhookEndpoint)
      .filter((endpoint) => endpoint.events.includes(eventType));
  }

  async getDeliveryLogs(
    endpointId: string,
    options: {
      limit?: number;
      offset?: number;
      success?: boolean;
    } = {}
  ): Promise<WebhookDelivery[]> {
    const { limit = 50, offset = 0, success } = options;

    let query = `
      SELECT wl.*, we.url as endpoint_url
      FROM webhook_logs wl
      JOIN webhook_endpoints we ON we.merchant_id = wl.merchant_id
      WHERE we.id = ?
    `;
    const params: any[] = [endpointId];

    if (success !== undefined) {
      query += " AND wl.success = ?";
      params.push(success ? 1 : 0);
    }

    query += " ORDER BY wl.created_at DESC LIMIT ? OFFSET ?";
    params.push(limit, offset);

    const rows = await this.db.all(query, params);

    return rows.map((row) => ({
      id: row.id,
      endpoint_id: endpointId,
      event_id: row.payload?.id || "unknown",
      event_type: row.payload?.type || "unknown",
      delivery_attempt: row.attempts,
      response_status_code: row.response_status,
      response_body: row.response_body,
      success: row.success === 1,
      attempted_at: new Date(row.created_at),
      delivered_at: row.success === 1 ? new Date(row.updated_at) : undefined,
    }));
  }

  async getEndpointStats(endpointId: string): Promise<{
    totalDeliveries: number;
    successfulDeliveries: number;
    failedDeliveries: number;
    averageResponseTime: number;
  }> {
    const row = await this.db.get(
      `
      SELECT 
        COUNT(*) as total_deliveries,
        SUM(CASE WHEN wl.success = 1 THEN 1 ELSE 0 END) as successful_deliveries,
        SUM(CASE WHEN wl.success = 0 THEN 1 ELSE 0 END) as failed_deliveries
      FROM webhook_logs wl
      JOIN webhook_endpoints we ON we.merchant_id = wl.merchant_id
      WHERE we.id = ?
    `,
      [endpointId]
    );

    return {
      totalDeliveries: row.total_deliveries || 0,
      successfulDeliveries: row.successful_deliveries || 0,
      failedDeliveries: row.failed_deliveries || 0,
      averageResponseTime: 0, // TODO: Add response time tracking
    };
  }

  private mapRowToWebhookEndpoint(row: any): WebhookEndpoint {
    return {
      id: row.id,
      merchant_id: row.merchant_id,
      url: row.url,
      events: JSON.parse(row.events || "[]"),
      description: row.description,
      secret: row.secret,
      enabled: row.enabled === 1,
      created_at: new Date(row.created_at),
      updated_at: new Date(row.updated_at),
      last_delivery_at: row.last_delivery_at
        ? new Date(row.last_delivery_at)
        : undefined,
      last_delivery_status: row.last_delivery_status,
    };
  }
}
