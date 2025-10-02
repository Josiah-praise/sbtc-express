import { getDatabase } from "../utils/database";
import { Payment, PaymentStatus } from "../types";
import { generatePaymentId } from "../utils/crypto";
import { config } from "../utils/config";
import { WalletService } from "../services/WalletService";

export class PaymentModel {
  private db = getDatabase(config.databasePath);

  async create(data: {
    merchantId: string;
    amount: number;
    description?: string;
    metadata?: Record<string, any>;
    redirect_url?: string; // Optional URL to redirect to after payment confirmation
    expiresIn?: number; // seconds, default 5 minutes for individual payment expiry
  }): Promise<Payment> {
    const expiresAt = new Date();
    // INDIVIDUAL PAYMENT EXPIRY: 5 minutes (300 seconds) 
    // This is separate from payment link expiry - each payment expires quickly for resource efficiency
    // while payment links can remain active longer for reusability
    expiresAt.setSeconds(expiresAt.getSeconds() + (data.expiresIn || 300));

    const paymentId = generatePaymentId();

    // Generate unique payment address using HD wallet
    const walletService = WalletService.getInstance();
    const addressData = await walletService.generatePaymentAddress(paymentId);

    const payment: Payment = {
      id: paymentId,
      merchant_id: data.merchantId,
      amount: data.amount, // Keep for backward compatibility
      expected_amount: data.amount, // Amount merchant expects to receive
      received_amount: undefined, // Will be set when payment is received
      currency: "sbtc",
      status: "pending",
      description: data.description,
      metadata: data.metadata,
      payment_address: addressData.address,
      redirect_url: data.redirect_url, // Optional redirect URL
      expires_at: expiresAt,
      created_at: new Date(),
      updated_at: new Date(),
    };

    // Check if new columns exist before using them
    const columns = await this.db.all(`PRAGMA table_info(payments)`);
    const hasArchivedCol = columns.some((col: any) => col.name === 'archived');
    
    if (hasArchivedCol) {
      // Use new schema with archived/deleted columns
      await this.db.run(
        `INSERT INTO payments (id, merchant_id, amount, expected_amount, received_amount, currency, status, description, metadata, payment_address, redirect_url, archived, deleted, archived_at, deleted_at, expires_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          payment.id,
          payment.merchant_id,
          payment.amount,
          payment.expected_amount,
          payment.received_amount,
          payment.currency,
          payment.status,
          payment.description,
          JSON.stringify(payment.metadata),
          payment.payment_address,
          payment.redirect_url,
          false, // archived
          false, // deleted
          null,  // archived_at
          null,  // deleted_at
          payment.expires_at.toISOString(),
          payment.created_at.toISOString(),
          payment.updated_at.toISOString(),
        ]
      );
    } else {
      // Use legacy schema without archived/deleted columns
      await this.db.run(
        `INSERT INTO payments (id, merchant_id, amount, expected_amount, received_amount, currency, status, description, metadata, payment_address, redirect_url, expires_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          payment.id,
          payment.merchant_id,
          payment.amount,
          payment.expected_amount,
          payment.received_amount,
          payment.currency,
          payment.status,
          payment.description,
          JSON.stringify(payment.metadata),
          payment.payment_address,
          payment.redirect_url,
          payment.expires_at.toISOString(),
          payment.created_at.toISOString(),
          payment.updated_at.toISOString(),
        ]
      );
    }

    console.log("📝 PAYMENT CREATED - Full Object:");
    console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
    console.log(JSON.stringify(payment, null, 2));
    console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
    return payment;
  }

  async findById(id: string): Promise<Payment | null> {
    const row = await this.db.get("SELECT * FROM payments WHERE id = ?", [id]);
    return row ? this.mapRowToPayment(row) : null;
  }

  async findByAddress(address: string): Promise<Payment | null> {
    const row = await this.db.get(
      "SELECT * FROM payments WHERE payment_address = ?",
      [address]
    );
    return row ? this.mapRowToPayment(row) : null;
  }

  async findByMerchantId(
    merchantId: string,
    options: {
      limit?: number;
      offset?: number;
      status?: PaymentStatus;
      from?: string;
      to?: string;
      search?: string;
      includeArchived?: boolean;
      includeDeleted?: boolean;
    } = {}
  ): Promise<Payment[]> {
    let sql = "SELECT * FROM payments WHERE merchant_id = ?";
    const params: any[] = [merchantId];

    // Default behavior: exclude archived and deleted payments unless explicitly requested
    if (!options.includeArchived) {
      sql += " AND (archived = 0 OR archived IS NULL)";
    }
    if (!options.includeDeleted) {
      sql += " AND (deleted = 0 OR deleted IS NULL)";
    }

    if (options.status) {
      sql += " AND status = ?";
      params.push(options.status);
    }

    // Search functionality - search by payment ID, description, or payment address
    if (options.search) {
      sql += " AND (id LIKE ? OR description LIKE ? OR payment_address LIKE ?)";
      const searchTerm = `%${options.search}%`;
      params.push(searchTerm, searchTerm, searchTerm);
    }

    // Date range filtering
    if (options.from) {
      sql += " AND DATE(created_at) >= ?";
      params.push(options.from);
    }

    if (options.to) {
      sql += " AND DATE(created_at) <= ?";
      params.push(options.to);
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
    return rows.map(this.mapRowToPayment);
  }

  async findByStatus(status: PaymentStatus): Promise<Payment[]> {
    const rows = await this.db.all(
      "SELECT * FROM payments WHERE status = ? ORDER BY created_at DESC",
      [status]
    );
    return rows.map(this.mapRowToPayment);
  }

  async updateStatus(
    id: string,
    status: PaymentStatus,
    confirmedAt?: Date
  ): Promise<Payment | null> {
    const updates = ["status = ?", "updated_at = ?"];
    const values = [status, new Date().toISOString()];

    if (confirmedAt && status === "confirmed") {
      updates.push("confirmed_at = ?");
      values.push(confirmedAt.toISOString());
    }

    values.push(id);

    await this.db.run(
      `UPDATE payments SET ${updates.join(", ")} WHERE id = ?`,
      values
    );

    return this.findById(id);
  }
  
  // Update payment with received amount when detected
  async updateWithReceivedAmount(
    paymentId: string,
    receivedAmount: number,
    status: PaymentStatus,
    confirmedAt?: Date
  ): Promise<Payment | null> {
    const now = new Date();
    
    await this.db.run(
      `UPDATE payments 
       SET received_amount = ?, status = ?, confirmed_at = ?, updated_at = ?
       WHERE id = ?`,
      [
        receivedAmount,
        status,
        confirmedAt?.toISOString() || null,
        now.toISOString(),
        paymentId
      ]
    );
    
    return await this.findById(paymentId);
  }

  async findExpiredPayments(): Promise<Payment[]> {
    const rows = await this.db.all(
      "SELECT * FROM payments WHERE status = ? AND expires_at < ?",
      ["pending", new Date().toISOString()]
    );
    return rows.map(this.mapRowToPayment);
  }

  async markExpiredAsFailed(): Promise<number> {
    const result = await this.db.run(
      "UPDATE payments SET status = ?, updated_at = ? WHERE status = ? AND expires_at < ?",
      ["failed", new Date().toISOString(), "pending", new Date().toISOString()]
    );
    return result.changes || 0;
  }

  async getStats(
    merchantId: string,
    startDate?: Date,
    endDate?: Date,
    options: {
      includeArchived?: boolean;
      excludeDeleted?: boolean;
    } = { includeArchived: true, excludeDeleted: true }
  ): Promise<{
    totalPayments: number;
    successfulPayments: number;
    totalAmount: number;
    successfulAmount: number;
  }> {
    let sql = `
      SELECT 
        COUNT(*) as total_payments,
        SUM(CASE WHEN status = 'confirmed' THEN 1 ELSE 0 END) as successful_payments,
        SUM(COALESCE(expected_amount, amount)) as total_amount,
        SUM(CASE WHEN status = 'confirmed' THEN COALESCE(received_amount, expected_amount, amount) ELSE 0 END) as successful_amount
      FROM payments 
      WHERE merchant_id = ?
    `;
    const params: any[] = [merchantId];

    // Include archived by default for analytics, but exclude deleted
    if (options.excludeDeleted) {
      sql += " AND (deleted = 0 OR deleted IS NULL)";
    }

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
      totalPayments: row.total_payments || 0,
      successfulPayments: row.successful_payments || 0,
      totalAmount: row.total_amount || 0,
      successfulAmount: row.successful_amount || 0,
    };
  }

  // Archive a payment (hide from dashboard but keep for analytics)
  async archive(id: string): Promise<Payment | null> {
    const now = new Date();
    await this.db.run(
      `UPDATE payments SET archived = ?, archived_at = ?, updated_at = ? WHERE id = ? AND deleted = 0`,
      [true, now.toISOString(), now.toISOString(), id]
    );
    
    return this.findById(id);
  }

  // Unarchive a payment (show in dashboard again)
  async unarchive(id: string): Promise<Payment | null> {
    const now = new Date();
    await this.db.run(
      `UPDATE payments SET archived = ?, archived_at = ?, updated_at = ? WHERE id = ? AND deleted = 0`,
      [false, null, now.toISOString(), id]
    );
    
    return this.findById(id);
  }

  // Permanently delete a payment (complete removal from system)
  async delete(id: string): Promise<boolean> {
    const result = await this.db.run(
      `DELETE FROM payments WHERE id = ?`,
      [id]
    );
    
    return (result.changes || 0) > 0;
  }

  // Soft delete a payment (mark as deleted but keep in database)
  async softDelete(id: string): Promise<Payment | null> {
    const now = new Date();
    await this.db.run(
      `UPDATE payments SET deleted = ?, deleted_at = ?, updated_at = ? WHERE id = ?`,
      [true, now.toISOString(), now.toISOString(), id]
    );
    
    return this.findById(id);
  }

  // Restore a soft-deleted payment
  async restore(id: string): Promise<Payment | null> {
    const now = new Date();
    await this.db.run(
      `UPDATE payments SET deleted = ?, deleted_at = ?, updated_at = ? WHERE id = ?`,
      [false, null, now.toISOString(), id]
    );
    
    return this.findById(id);
  }

  private mapRowToPayment(row: any): Payment {
    return {
      id: row.id,
      merchant_id: row.merchant_id,
      amount: row.amount || row.expected_amount, // Backward compatibility
      expected_amount: row.expected_amount || row.amount, // Handle legacy data
      received_amount: row.received_amount || undefined,
      currency: row.currency,
      status: row.status,
      description: row.description,
      metadata: row.metadata ? JSON.parse(row.metadata) : undefined,
      payment_address: row.payment_address,
      redirect_url: row.redirect_url || undefined,
      archived: row.hasOwnProperty('archived') ? Boolean(row.archived) : false,
      deleted: row.hasOwnProperty('deleted') ? Boolean(row.deleted) : false,
      archived_at: row.archived_at ? new Date(row.archived_at) : undefined,
      deleted_at: row.deleted_at ? new Date(row.deleted_at) : undefined,
      expires_at: new Date(row.expires_at),
      confirmed_at: row.confirmed_at ? new Date(row.confirmed_at) : undefined,
      created_at: new Date(row.created_at),
      updated_at: new Date(row.updated_at),
    };
  }
}
