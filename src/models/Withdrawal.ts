import { getDatabase } from "../utils/database";
import { Withdrawal } from "../types";
import { config } from "../utils/config";

export class WithdrawalModel {
  private db = getDatabase(config.databasePath);

  async create(data: {
    merchant_id: string;
    amount: number;
    destination_address: string;
    description?: string;
  }): Promise<Withdrawal> {
    const withdrawalId = `wth_${Math.random().toString(36).substring(2, 15)}`;
    const now = new Date();
    
    // Calculate fee (simple 1% fee for now, can be made configurable)
    const fee_amount = Math.floor(data.amount * 0.01);
    const net_amount = data.amount - fee_amount;

    const withdrawal: Withdrawal = {
      id: withdrawalId,
      merchant_id: data.merchant_id,
      amount: data.amount,
      destination_address: data.destination_address,
      description: data.description,
      status: "pending",
      fee_amount,
      net_amount,
      requested_at: now,
      created_at: now,
      updated_at: now,
    };

    await this.db.run(
      `INSERT INTO withdrawals (
        id, merchant_id, amount, destination_address, description, 
        status, fee_amount, net_amount, requested_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        withdrawal.id,
        withdrawal.merchant_id,
        withdrawal.amount,
        withdrawal.destination_address,
        withdrawal.description,
        withdrawal.status,
        withdrawal.fee_amount,
        withdrawal.net_amount,
        withdrawal.requested_at.toISOString(),
        withdrawal.created_at.toISOString(),
        withdrawal.updated_at.toISOString(),
      ]
    );

    return withdrawal;
  }

  async findById(id: string, merchantId?: string): Promise<Withdrawal | null> {
    let query = "SELECT * FROM withdrawals WHERE id = ?";
    let params: any[] = [id];

    if (merchantId) {
      query += " AND merchant_id = ?";
      params.push(merchantId);
    }

    const row = await this.db.get(query, params);
    return row ? this.mapRowToWithdrawal(row) : null;
  }

  async findByMerchant(
    merchantId: string,
    options: {
      limit?: number;
      offset?: number;
      status?: string;
      search?: string;
      start_date?: string;
      end_date?: string;
    } = {}
  ): Promise<Withdrawal[]> {
    const {
      limit = 50,
      offset = 0,
      status,
      search,
      start_date,
      end_date,
    } = options;

    let query = "SELECT * FROM withdrawals WHERE merchant_id = ?";
    const params: any[] = [merchantId];

    // Add status filter
    if (status) {
      query += " AND status = ?";
      params.push(status);
    }

    // Add search filter (searches in description and destination_address)
    if (search) {
      query += " AND (description LIKE ? OR destination_address LIKE ?)";
      params.push(`%${search}%`, `%${search}%`);
    }

    // Add date range filters
    if (start_date) {
      query += " AND created_at >= ?";
      params.push(start_date);
    }
    if (end_date) {
      query += " AND created_at <= ?";
      params.push(end_date);
    }

    // Order by most recent first
    query += " ORDER BY created_at DESC LIMIT ? OFFSET ?";
    params.push(limit, offset);

    const rows = await this.db.all(query, params);
    return rows.map(row => this.mapRowToWithdrawal(row));
  }

  async countByMerchant(
    merchantId: string,
    options: {
      status?: string;
      search?: string;
      start_date?: string;
      end_date?: string;
    } = {}
  ): Promise<number> {
    const { status, search, start_date, end_date } = options;

    let query = "SELECT COUNT(*) as count FROM withdrawals WHERE merchant_id = ?";
    const params: any[] = [merchantId];

    if (status) {
      query += " AND status = ?";
      params.push(status);
    }

    if (search) {
      query += " AND (description LIKE ? OR destination_address LIKE ?)";
      params.push(`%${search}%`, `%${search}%`);
    }

    if (start_date) {
      query += " AND created_at >= ?";
      params.push(start_date);
    }
    if (end_date) {
      query += " AND created_at <= ?";
      params.push(end_date);
    }

    const row = await this.db.get(query, params);
    return row ? row.count : 0;
  }

  async updateStatus(
    id: string,
    status: string,
    data?: {
      transaction_hash?: string;
      failure_reason?: string;
      processed_at?: Date;
      confirmed_at?: Date;
    }
  ): Promise<Withdrawal | null> {
    const updates: string[] = ["status = ?", "updated_at = ?"];
    const values: any[] = [status, new Date().toISOString()];

    if (data?.transaction_hash) {
      updates.push("transaction_hash = ?");
      values.push(data.transaction_hash);
    }

    if (data?.failure_reason) {
      updates.push("failure_reason = ?");
      values.push(data.failure_reason);
    }

    if (data?.processed_at) {
      updates.push("processed_at = ?");
      values.push(data.processed_at.toISOString());
    }

    if (data?.confirmed_at) {
      updates.push("confirmed_at = ?");
      values.push(data.confirmed_at.toISOString());
    }

    values.push(id);

    await this.db.run(
      `UPDATE withdrawals SET ${updates.join(", ")} WHERE id = ?`,
      values
    );

    return this.findById(id);
  }

  async delete(id: string, merchantId?: string): Promise<boolean> {
    let query = "DELETE FROM withdrawals WHERE id = ?";
    let params: any[] = [id];

    if (merchantId) {
      query += " AND merchant_id = ?";
      params.push(merchantId);
    }

    const result = await this.db.run(query, params);
    return result.changes! > 0;
  }

  // Get withdrawals by status (for processing)
  async findByStatus(status: string, limit = 100): Promise<Withdrawal[]> {
    const rows = await this.db.all(
      "SELECT * FROM withdrawals WHERE status = ? ORDER BY created_at ASC LIMIT ?",
      [status, limit]
    );
    return rows.map(row => this.mapRowToWithdrawal(row));
  }

  // Get merchant withdrawal statistics
  async getMerchantStats(merchantId: string): Promise<{
    total_withdrawals: number;
    total_amount: number;
    total_fees: number;
    pending_count: number;
    pending_amount: number;
    confirmed_count: number;
    confirmed_amount: number;
    failed_count: number;
    failed_amount: number;
  }> {
    const stats = await this.db.get(
      `SELECT 
        COUNT(*) as total_withdrawals,
        COALESCE(SUM(amount), 0) as total_amount,
        COALESCE(SUM(fee_amount), 0) as total_fees,
        COALESCE(SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END), 0) as pending_count,
        COALESCE(SUM(CASE WHEN status = 'pending' THEN amount ELSE 0 END), 0) as pending_amount,
        COALESCE(SUM(CASE WHEN status = 'confirmed' THEN 1 ELSE 0 END), 0) as confirmed_count,
        COALESCE(SUM(CASE WHEN status = 'confirmed' THEN amount ELSE 0 END), 0) as confirmed_amount,
        COALESCE(SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END), 0) as failed_count,
        COALESCE(SUM(CASE WHEN status = 'failed' THEN amount ELSE 0 END), 0) as failed_amount
      FROM withdrawals WHERE merchant_id = ?`,
      [merchantId]
    );

    return stats || {
      total_withdrawals: 0,
      total_amount: 0,
      total_fees: 0,
      pending_count: 0,
      pending_amount: 0,
      confirmed_count: 0,
      confirmed_amount: 0,
      failed_count: 0,
      failed_amount: 0,
    };
  }

  // Enhanced pagination support with total count
  async findByMerchantIdPaginated(
    merchantId: string,
    options: {
      page: number;
      limit: number;
      status?: string;
      search?: string;
      dateFrom?: string;
      dateTo?: string;
    }
  ): Promise<{data: Withdrawal[], total: number, totalPages: number}> {
    const { page, limit, status, search, dateFrom, dateTo } = options;
    const offset = (page - 1) * limit;
    
    // Get total count
    const total = await this.countByMerchant(merchantId, {
      status,
      search,
      start_date: dateFrom,
      end_date: dateTo
    });
    
    // Get paginated data
    const data = await this.findByMerchant(merchantId, {
      limit,
      offset,
      status,
      search,
      start_date: dateFrom,
      end_date: dateTo
    });
    
    const totalPages = Math.ceil(total / limit);
    
    return { data, total, totalPages };
  }

  // Advanced date range filtering
  async getWithdrawalsByDateRange(
    merchantId: string, 
    from: Date, 
    to: Date
  ): Promise<Withdrawal[]> {
    return this.findByMerchant(merchantId, {
      start_date: from.toISOString(),
      end_date: to.toISOString()
    });
  }

  // Status-based filtering
  async getWithdrawalsByStatus(
    merchantId: string, 
    status: string
  ): Promise<Withdrawal[]> {
    return this.findByMerchant(merchantId, { status });
  }

  // Enhanced search functionality
  async searchWithdrawals(
    merchantId: string, 
    searchTerm: string
  ): Promise<Withdrawal[]> {
    const rows = await this.db.all(
      `SELECT * FROM withdrawals 
       WHERE merchant_id = ? 
       AND (
         id LIKE ? OR
         description LIKE ? OR 
         destination_address LIKE ? OR
         transaction_hash LIKE ?
       )
       ORDER BY created_at DESC`,
      [
        merchantId, 
        `%${searchTerm}%`,
        `%${searchTerm}%`,
        `%${searchTerm}%`,
        `%${searchTerm}%`
      ]
    );
    return rows.map(row => this.mapRowToWithdrawal(row));
  }

  // Enhanced statistics with more details
  async getWithdrawalStats(merchantId: string): Promise<{
    total_withdrawals: number;
    total_amount: number;
    total_fees: number;
    pending_count: number;
    pending_amount: number;
    processing_count: number;
    processing_amount: number;
    confirmed_count: number;
    confirmed_amount: number;
    failed_count: number;
    failed_amount: number;
    cancelled_count: number;
    cancelled_amount: number;
    average_withdrawal: number;
    success_rate: number;
  }> {
    const stats = await this.db.get(
      `SELECT 
        COUNT(*) as total_withdrawals,
        COALESCE(SUM(amount), 0) as total_amount,
        COALESCE(SUM(fee_amount), 0) as total_fees,
        COALESCE(SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END), 0) as pending_count,
        COALESCE(SUM(CASE WHEN status = 'pending' THEN amount ELSE 0 END), 0) as pending_amount,
        COALESCE(SUM(CASE WHEN status = 'processing' THEN 1 ELSE 0 END), 0) as processing_count,
        COALESCE(SUM(CASE WHEN status = 'processing' THEN amount ELSE 0 END), 0) as processing_amount,
        COALESCE(SUM(CASE WHEN status = 'confirmed' THEN 1 ELSE 0 END), 0) as confirmed_count,
        COALESCE(SUM(CASE WHEN status = 'confirmed' THEN amount ELSE 0 END), 0) as confirmed_amount,
        COALESCE(SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END), 0) as failed_count,
        COALESCE(SUM(CASE WHEN status = 'failed' THEN amount ELSE 0 END), 0) as failed_amount,
        COALESCE(SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END), 0) as cancelled_count,
        COALESCE(SUM(CASE WHEN status = 'cancelled' THEN amount ELSE 0 END), 0) as cancelled_amount,
        COALESCE(AVG(amount), 0) as average_withdrawal
      FROM withdrawals WHERE merchant_id = ?`,
      [merchantId]
    );

    const total = stats?.total_withdrawals || 0;
    const confirmed = stats?.confirmed_count || 0;
    const success_rate = total > 0 ? (confirmed / total) * 100 : 0;

    return {
      total_withdrawals: stats?.total_withdrawals || 0,
      total_amount: stats?.total_amount || 0,
      total_fees: stats?.total_fees || 0,
      pending_count: stats?.pending_count || 0,
      pending_amount: stats?.pending_amount || 0,
      processing_count: stats?.processing_count || 0,
      processing_amount: stats?.processing_amount || 0,
      confirmed_count: stats?.confirmed_count || 0,
      confirmed_amount: stats?.confirmed_amount || 0,
      failed_count: stats?.failed_count || 0,
      failed_amount: stats?.failed_amount || 0,
      cancelled_count: stats?.cancelled_count || 0,
      cancelled_amount: stats?.cancelled_amount || 0,
      average_withdrawal: stats?.average_withdrawal || 0,
      success_rate: Math.round(success_rate * 100) / 100
    };
  }

  // Get pending withdrawals for processing (used by background service)
  async getPendingWithdrawals(limit = 50): Promise<Withdrawal[]> {
    return this.findByStatus('pending', limit);
  }

  // Get processing withdrawals for status monitoring  
  async getProcessingWithdrawals(limit = 100): Promise<Withdrawal[]> {
    const rows = await this.db.all(
      `SELECT * FROM withdrawals 
       WHERE status IN ('processing', 'broadcasted') 
       ORDER BY created_at ASC 
       LIMIT ?`,
      [limit]
    );
    return rows.map(row => this.mapRowToWithdrawal(row));
  }

  // Update withdrawal with transaction details
  async updateWithTransaction(
    id: string,
    data: {
      transaction_hash: string;
      status: string;
      network_fee?: number;
      confirmations?: number;
      broadcasted_at?: Date;
      confirmed_at?: Date;
      failed_at?: Date;
      failure_reason?: string;
    }
  ): Promise<Withdrawal | null> {
    const updates: string[] = ['updated_at = ?'];
    const values: any[] = [new Date().toISOString()];

    // Build dynamic update query
    Object.entries(data).forEach(([key, value]) => {
      if (value !== undefined) {
        updates.push(`${key} = ?`);
        values.push(value instanceof Date ? value.toISOString() : value);
      }
    });

    values.push(id);

    await this.db.run(
      `UPDATE withdrawals SET ${updates.join(', ')} WHERE id = ?`,
      values
    );

    return this.findById(id);
  }

  // Cancel withdrawal and update status
  async cancelWithdrawal(
    id: string, 
    merchantId: string, 
    reason?: string
  ): Promise<Withdrawal | null> {
    return this.updateStatus(id, 'cancelled', {
      failure_reason: reason || 'Cancelled by user'
    });
  }

  // Get withdrawal history for a specific address
  async getWithdrawalsByAddress(
    merchantId: string,
    address: string
  ): Promise<Withdrawal[]> {
    const rows = await this.db.all(
      `SELECT * FROM withdrawals 
       WHERE merchant_id = ? AND destination_address = ?
       ORDER BY created_at DESC`,
      [merchantId, address]
    );
    return rows.map(row => this.mapRowToWithdrawal(row));
  }

  private mapRowToWithdrawal(row: any): Withdrawal {
    return {
      id: row.id,
      merchant_id: row.merchant_id,
      amount: row.amount,
      destination_address: row.destination_address,
      description: row.description,
      status: row.status,
      transaction_hash: row.transaction_hash,
      fee_amount: row.fee_amount,
      net_amount: row.net_amount,
      failure_reason: row.failure_reason,
      requested_at: new Date(row.requested_at),
      processed_at: row.processed_at ? new Date(row.processed_at) : undefined,
      confirmed_at: row.confirmed_at ? new Date(row.confirmed_at) : undefined,
      created_at: new Date(row.created_at),
      updated_at: new Date(row.updated_at),
      // New fields that may exist
      network_fee: row.network_fee || 0,
      confirmations: row.confirmations || 0,
      broadcasted_at: row.broadcasted_at ? new Date(row.broadcasted_at) : undefined,
      failed_at: row.failed_at ? new Date(row.failed_at) : undefined,
    };
  }
}