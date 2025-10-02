import { getDatabase } from "../utils/database";
import { WebhookLog } from "../types";
import { generateWebhookId } from "../utils/crypto";
import { config } from "../utils/config";

export class WebhookLogModel {
  private db = getDatabase(config.databasePath);

  async create(data: {
    merchantId: string;
    paymentId: string;
    url: string;
    payload: Record<string, any>;
    responseStatus?: number;
    responseBody?: string;
    success?: boolean;
    attempts?: number;
  }): Promise<WebhookLog> {
    const webhookLog: WebhookLog = {
      id: generateWebhookId(),
      merchant_id: data.merchantId,
      payment_id: data.paymentId,
      url: data.url,
      payload: data.payload,
      response_status: data.responseStatus,
      response_body: data.responseBody,
      attempts: data.attempts || 1,
      success: data.success || false,
      created_at: new Date(),
      updated_at: new Date(),
    };

    await this.db.run(
      `INSERT INTO webhook_logs (id, merchant_id, payment_id, url, payload, response_status, response_body, attempts, success, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        webhookLog.id,
        webhookLog.merchant_id,
        webhookLog.payment_id,
        webhookLog.url,
        JSON.stringify(webhookLog.payload),
        webhookLog.response_status,
        webhookLog.response_body,
        webhookLog.attempts,
        webhookLog.success ? 1 : 0,
        webhookLog.created_at.toISOString(),
        webhookLog.updated_at.toISOString(),
      ]
    );

    return webhookLog;
  }

  async findById(id: string): Promise<WebhookLog | null> {
    const row = await this.db.get("SELECT * FROM webhook_logs WHERE id = ?", [
      id,
    ]);
    return row ? this.mapRowToWebhookLog(row) : null;
  }

  async findByPaymentId(paymentId: string): Promise<WebhookLog[]> {
    const rows = await this.db.all(
      "SELECT * FROM webhook_logs WHERE payment_id = ? ORDER BY created_at DESC",
      [paymentId]
    );
    return rows.map(this.mapRowToWebhookLog);
  }

  async findByMerchantId(
    merchantId: string,
    options: {
      limit?: number;
      offset?: number;
      success?: boolean;
    } = {}
  ): Promise<WebhookLog[]> {
    let sql = "SELECT * FROM webhook_logs WHERE merchant_id = ?";
    const params: any[] = [merchantId];

    if (options.success !== undefined) {
      sql += " AND success = ?";
      params.push(options.success ? 1 : 0);
    }

    sql += " ORDER BY created_at DESC";

    if (options.limit) {
      sql += " LIMIT ?";
      params.push(options.limit);

      if (options.offset) {
        sql += " OFFSET ?";
        params.push(options.offset);
      }
    }

    const rows = await this.db.all(sql, params);
    return rows.map(this.mapRowToWebhookLog);
  }

  async updateResult(
    id: string,
    data: {
      responseStatus: number;
      responseBody: string;
      success: boolean;
      attempts?: number;
    }
  ): Promise<WebhookLog | null> {
    const updates = [
      "response_status = ?",
      "response_body = ?",
      "success = ?",
      "updated_at = ?",
    ];
    const values: any[] = [
      data.responseStatus,
      data.responseBody,
      data.success ? 1 : 0,
      new Date().toISOString(),
    ];

    if (data.attempts !== undefined) {
      updates.push("attempts = ?");
      values.push(data.attempts);
    }

    values.push(id);

    await this.db.run(
      `UPDATE webhook_logs SET ${updates.join(", ")} WHERE id = ?`,
      values
    );

    return this.findById(id);
  }

  async incrementAttempts(id: string): Promise<WebhookLog | null> {
    await this.db.run(
      "UPDATE webhook_logs SET attempts = attempts + 1, updated_at = ? WHERE id = ?",
      [new Date().toISOString(), id]
    );

    return this.findById(id);
  }

  async findFailedWebhooks(maxAttempts: number = 3): Promise<WebhookLog[]> {
    const rows = await this.db.all(
      "SELECT * FROM webhook_logs WHERE success = 0 AND attempts < ? ORDER BY created_at ASC",
      [maxAttempts]
    );
    return rows.map(this.mapRowToWebhookLog);
  }

  async getWebhookStats(
    merchantId: string,
    startDate?: Date,
    endDate?: Date
  ): Promise<{
    totalWebhooks: number;
    successfulWebhooks: number;
    failedWebhooks: number;
    averageAttempts: number;
  }> {
    let sql = `
      SELECT 
        COUNT(*) as total_webhooks,
        SUM(CASE WHEN success = 1 THEN 1 ELSE 0 END) as successful_webhooks,
        SUM(CASE WHEN success = 0 THEN 1 ELSE 0 END) as failed_webhooks,
        AVG(attempts) as average_attempts
      FROM webhook_logs 
      WHERE merchant_id = ?
    `;
    const params: any[] = [merchantId];

    if (startDate) {
      sql += " AND created_at >= ?";
      params.push(startDate.toISOString());
    }

    if (endDate) {
      sql += " AND created_at <= ?";
      params.push(endDate.toISOString());
    }

    const row = await this.db.get(sql, params);

    return {
      totalWebhooks: row.total_webhooks || 0,
      successfulWebhooks: row.successful_webhooks || 0,
      failedWebhooks: row.failed_webhooks || 0,
      averageAttempts: parseFloat(row.average_attempts) || 0,
    };
  }

  private mapRowToWebhookLog(row: any): WebhookLog {
    return {
      id: row.id,
      merchant_id: row.merchant_id,
      payment_id: row.payment_id,
      url: row.url,
      payload: JSON.parse(row.payload),
      response_status: row.response_status,
      response_body: row.response_body,
      attempts: row.attempts,
      success: row.success === 1,
      created_at: new Date(row.created_at),
      updated_at: new Date(row.updated_at),
    };
  }
}
