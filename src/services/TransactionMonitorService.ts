import { WithdrawalModel } from "../models/Withdrawal";
import { WalletService } from "./WalletService";
import { WithdrawalService } from "./WithdrawalService";
import WebSocketService, { WithdrawalStatusUpdate } from "./WebSocketService";
import { config } from "../utils/config";

export interface TransactionStatus {
  txid: string;
  status: 'pending' | 'confirmed' | 'failed';
  confirmations: number;
  blockHeight?: number;
  failureReason?: string;
  fee?: number;
}

export class TransactionMonitorService {
  private static instance: TransactionMonitorService;
  private withdrawalModel = new WithdrawalModel();
  private walletService = WalletService.getInstance();
  private webSocketService = WebSocketService.getInstance();
  private monitoringInterval: NodeJS.Timeout | null = null;
  private isMonitoring = false;

  // Monitoring configuration
  private readonly MONITORING_INTERVAL = 10000; // 10 seconds as requested
  private readonly MAX_MONITORING_TIME = 24 * 60 * 60 * 1000; // 24 hours max monitoring
  private readonly MIN_CONFIRMATIONS = 1; // Minimum confirmations to consider confirmed

  private constructor() {}

  public static getInstance(): TransactionMonitorService {
    if (!TransactionMonitorService.instance) {
      TransactionMonitorService.instance = new TransactionMonitorService();
    }
    return TransactionMonitorService.instance;
  }

  /**
   * Start the transaction monitoring service
   */
  public startMonitoring(): void {
    if (this.isMonitoring) {
      console.log('⚠️ Transaction monitoring service is already running');
      return;
    }

    this.isMonitoring = true;
    console.log(`🚀 Starting transaction monitoring service (every ${this.MONITORING_INTERVAL}ms)`);

    this.monitoringInterval = setInterval(async () => {
      await this.monitorAllPendingTransactions();
    }, this.MONITORING_INTERVAL);
  }

  /**
   * Stop the transaction monitoring service
   */
  public stopMonitoring(): void {
    if (this.monitoringInterval) {
      clearInterval(this.monitoringInterval);
      this.monitoringInterval = null;
    }
    this.isMonitoring = false;
    console.log('🛑 Transaction monitoring service stopped');
  }

  /**
   * Monitor all pending/processing withdrawals
   */
  private async monitorAllPendingTransactions(): Promise<void> {
    try {
      // Get all withdrawals that need monitoring
      const pendingWithdrawals = await this.withdrawalModel.getProcessingWithdrawals(100);
      
      if (pendingWithdrawals.length === 0) {
        return; // No withdrawals to monitor
      }

      console.log(`🔍 Monitoring ${pendingWithdrawals.length} withdrawal transactions`);

      // Monitor each withdrawal
      const monitoringPromises = pendingWithdrawals.map(withdrawal => 
        this.monitorSingleWithdrawal(withdrawal.id, withdrawal.transaction_hash!)
      );

      await Promise.allSettled(monitoringPromises);

    } catch (error) {
      console.error('❌ Error in transaction monitoring service:', error);
    }
  }

  /**
   * Monitor a single withdrawal transaction
   */
  private async monitorSingleWithdrawal(withdrawalId: string, txid: string): Promise<void> {
    if (!txid) {
      console.warn(`⚠️ Withdrawal ${withdrawalId} has no transaction hash`);
      return;
    }

    try {
      // Check if withdrawal has been monitored too long
      const withdrawal = await this.withdrawalModel.findById(withdrawalId);
      if (!withdrawal) {
        console.warn(`⚠️ Withdrawal ${withdrawalId} not found`);
        return;
      }

      // Check if monitoring timeout reached
      const monitoringTime = Date.now() - (withdrawal.broadcasted_at?.getTime() || withdrawal.created_at.getTime());
      if (monitoringTime > this.MAX_MONITORING_TIME) {
        console.warn(`⏰ Withdrawal ${withdrawalId} monitoring timeout (${Math.round(monitoringTime / 1000 / 60)} minutes)`);
        
        // Mark as failed due to timeout
        await this.updateWithdrawalStatus(withdrawalId, {
          status: 'failed',
          failureReason: 'Transaction monitoring timeout - transaction may still complete',
          confirmations: 0
        });
        return;
      }

      // Check transaction status on blockchain
      const txStatus = await this.walletService.checkTransactionStatus(txid);

      if (txStatus.confirmed && txStatus.confirmations >= this.MIN_CONFIRMATIONS) {
        console.log(`✅ Withdrawal ${withdrawalId} confirmed with ${txStatus.confirmations} confirmations`);
        
        await this.updateWithdrawalStatus(withdrawalId, {
          status: 'confirmed',
          confirmations: txStatus.confirmations,
          blockHeight: txStatus.blockHeight,
          fee: txStatus.fee
        });

      } else if (txStatus.failed) {
        console.log(`❌ Withdrawal ${withdrawalId} failed: ${txStatus.failureReason}`);
        
        await this.updateWithdrawalStatus(withdrawalId, {
          status: 'failed',
          failureReason: txStatus.failureReason || 'Transaction failed on blockchain',
          confirmations: 0
        });

        // Refund the withdrawal amount
        await this.refundFailedWithdrawal(withdrawal);

      } else {
        // Still pending, update confirmations if available
        if (txStatus.confirmations > 0 && txStatus.confirmations !== withdrawal.confirmations) {
          await this.withdrawalModel.updateWithTransaction(withdrawalId, {
            confirmations: txStatus.confirmations,
            status: withdrawal.status, // Keep current status
            transaction_hash: txid
          });

          console.log(`🔄 Withdrawal ${withdrawalId} has ${txStatus.confirmations} confirmations (pending)`);
        }
      }

    } catch (error) {
      console.error(`❌ Error monitoring withdrawal ${withdrawalId}:`, error);
    }
  }

  /**
   * Update withdrawal status and broadcast WebSocket update
   */
  private async updateWithdrawalStatus(
    withdrawalId: string, 
    statusData: {
      status: 'confirmed' | 'failed';
      confirmations: number;
      failureReason?: string;
      blockHeight?: number;
      fee?: number;
    }
  ): Promise<void> {
    try {
      const updateData: any = {
        status: statusData.status,
        confirmations: statusData.confirmations,
        transaction_hash: '', // Will be preserved by updateWithTransaction
      };

      if (statusData.status === 'confirmed') {
        updateData.confirmed_at = new Date();
      } else if (statusData.status === 'failed') {
        updateData.failed_at = new Date();
        updateData.failure_reason = statusData.failureReason;
      }

      if (statusData.blockHeight) {
        updateData.block_height = statusData.blockHeight;
      }

      if (statusData.fee) {
        updateData.network_fee = statusData.fee;
      }

      // Update in database
      const updatedWithdrawal = await this.withdrawalModel.updateWithTransaction(withdrawalId, updateData);

      // Broadcast WebSocket update
      if (updatedWithdrawal) {
        const wsUpdate: WithdrawalStatusUpdate = {
          withdrawalId: updatedWithdrawal.id,
          status: updatedWithdrawal.status as any,
          transactionHash: updatedWithdrawal.transaction_hash,
          confirmations: updatedWithdrawal.confirmations || 0,
          errorMessage: updatedWithdrawal.failure_reason,
          timestamp: Date.now(),
        };

        this.webSocketService.broadcastWithdrawalUpdate(wsUpdate);
      }

    } catch (error) {
      console.error(`❌ Error updating withdrawal status for ${withdrawalId}:`, error);
    }
  }

  /**
   * Refund failed withdrawal
   */
  private async refundFailedWithdrawal(withdrawal: any): Promise<void> {
    try {
      // Import BalanceService to refund the amount
      const { BalanceService } = await import('./BalanceService');
      const balanceService = new BalanceService();

      await balanceService.refundBalance(
        withdrawal.merchant_id,
        withdrawal.amount,
        withdrawal.id
      );

      console.log(`💰 Refunded ${withdrawal.amount} satoshis to merchant ${withdrawal.merchant_id} for failed withdrawal ${withdrawal.id}`);

    } catch (error) {
      console.error(`❌ Error refunding withdrawal ${withdrawal.id}:`, error);
    }
  }

  /**
   * Get monitoring statistics
   */
  public async getMonitoringStats(): Promise<{
    isMonitoring: boolean;
    processingWithdrawals: number;
    totalMonitoringTime: string;
    nextCheckIn: string;
  }> {
    const processingWithdrawals = await this.withdrawalModel.getProcessingWithdrawals();
    
    return {
      isMonitoring: this.isMonitoring,
      processingWithdrawals: processingWithdrawals.length,
      totalMonitoringTime: `${this.MAX_MONITORING_TIME / 1000 / 60 / 60} hours`,
      nextCheckIn: `${this.MONITORING_INTERVAL / 1000} seconds`,
    };
  }

  /**
   * Manually check a specific transaction
   */
  public async checkSpecificTransaction(withdrawalId: string): Promise<TransactionStatus | null> {
    try {
      const withdrawal = await this.withdrawalModel.findById(withdrawalId);
      if (!withdrawal || !withdrawal.transaction_hash) {
        return null;
      }

      const txStatus = await this.walletService.checkTransactionStatus(withdrawal.transaction_hash);

      return {
        txid: withdrawal.transaction_hash,
        status: txStatus.confirmed ? 'confirmed' : (txStatus.failed ? 'failed' : 'pending'),
        confirmations: txStatus.confirmations,
        blockHeight: txStatus.blockHeight,
        failureReason: txStatus.failureReason,
        fee: txStatus.fee,
      };

    } catch (error) {
      console.error(`Error checking transaction for withdrawal ${withdrawalId}:`, error);
      return null;
    }
  }

  /**
   * Force check all pending transactions (manual trigger)
   */
  public async forceCheckAllTransactions(): Promise<void> {
    console.log('🔄 Force checking all pending transactions...');
    await this.monitorAllPendingTransactions();
  }

  /**
   * Get Stacks API URL based on network configuration
   */
  private getStacksApiUrl(): string {
    return config.stacksNetwork === "mainnet"
      ? "https://api.stacks.co"
      : "https://api.testnet.hiro.so";
  }

  /**
   * Check if service is healthy
   */
  public isHealthy(): boolean {
    return this.isMonitoring && this.monitoringInterval !== null;
  }
}

export default TransactionMonitorService;