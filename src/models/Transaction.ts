import { getDatabase } from "../utils/database";
import { Transaction, TransactionStatus } from "../types";
import { generateTransactionId } from "../utils/crypto";
import { config } from "../utils/config";

export class TransactionModel {
  private db = getDatabase(config.databasePath);

  async create(data: {
    paymentId: string;
    amount: number;
    txid?: string;
  }): Promise<Transaction> {
    const transaction: Transaction = {
      id: generateTransactionId(),
      payment_id: data.paymentId,
      txid: data.txid,
      amount: data.amount,
      status: "pending",
      confirmations: 0,
      created_at: new Date(),
      updated_at: new Date(),
    };

    await this.db.run(
      `INSERT INTO transactions (id, payment_id, txid, amount, status, confirmations, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        transaction.id,
        transaction.payment_id,
        transaction.txid,
        transaction.amount,
        transaction.status,
        transaction.confirmations,
        transaction.created_at.toISOString(),
        transaction.updated_at.toISOString(),
      ]
    );

    return transaction;
  }

  async findById(id: string): Promise<Transaction | null> {
    const row = await this.db.get("SELECT * FROM transactions WHERE id = ?", [
      id,
    ]);
    return row ? this.mapRowToTransaction(row) : null;
  }

  async findByPaymentId(paymentId: string): Promise<Transaction[]> {
    const rows = await this.db.all(
      "SELECT * FROM transactions WHERE payment_id = ? ORDER BY created_at DESC",
      [paymentId]
    );
    return rows.map(this.mapRowToTransaction);
  }

  async findByTxid(txid: string): Promise<Transaction | null> {
    const row = await this.db.get("SELECT * FROM transactions WHERE txid = ?", [
      txid,
    ]);
    return row ? this.mapRowToTransaction(row) : null;
  }

  async updateStatus(
    id: string,
    status: TransactionStatus,
    data?: {
      confirmations?: number;
      blockHeight?: number;
      txid?: string;
    }
  ): Promise<Transaction | null> {
    const updates = ["status = ?", "updated_at = ?"];
    const values: any[] = [status, new Date().toISOString()];

    if (data?.confirmations !== undefined) {
      updates.push("confirmations = ?");
      values.push(data.confirmations);
    }

    if (data?.blockHeight !== undefined) {
      updates.push("block_height = ?");
      values.push(data.blockHeight);
    }

    if (data?.txid !== undefined) {
      updates.push("txid = ?");
      values.push(data.txid);
    }

    values.push(id);

    await this.db.run(
      `UPDATE transactions SET ${updates.join(", ")} WHERE id = ?`,
      values
    );

    return this.findById(id);
  }

  async findPendingTransactions(): Promise<Transaction[]> {
    const rows = await this.db.all(
      "SELECT * FROM transactions WHERE status IN (?, ?) AND txid IS NOT NULL",
      ["pending", "broadcast"]
    );
    return rows.map(this.mapRowToTransaction);
  }

  async getTransactionsByTimeRange(
    startDate: Date,
    endDate: Date,
    status?: TransactionStatus
  ): Promise<Transaction[]> {
    let sql =
      "SELECT * FROM transactions WHERE created_at >= ? AND created_at <= ?";
    const params: any[] = [startDate.toISOString(), endDate.toISOString()];

    if (status) {
      sql += " AND status = ?";
      params.push(status);
    }

    sql += " ORDER BY created_at DESC";

    const rows = await this.db.all(sql, params);
    return rows.map(this.mapRowToTransaction);
  }

  private mapRowToTransaction(row: any): Transaction {
    return {
      id: row.id,
      payment_id: row.payment_id,
      txid: row.txid,
      amount: row.amount,
      status: row.status,
      confirmations: row.confirmations,
      block_height: row.block_height,
      created_at: new Date(row.created_at),
      updated_at: new Date(row.updated_at),
    };
  }
}
