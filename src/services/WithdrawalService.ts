import { WithdrawalModel } from "../models/Withdrawal";
import { BalanceService } from "./BalanceService";
import { Withdrawal, WithdrawalStatus } from "../types";
import {
  makeContractCall,
  makeSTXTokenTransfer,
  broadcastTransaction,
  AnchorMode,
  PostConditionMode,
  FungibleConditionCode,
  standardPrincipalCV,
  uintCV,
  getAddressFromPrivateKey,
} from '@stacks/transactions';
import { STACKS_TESTNET, STACKS_MAINNET } from '@stacks/network';
import { config } from '../utils/config';
import { WalletService } from './WalletService';
import WebSocketService, { WithdrawalStatusUpdate } from './WebSocketService';

export class WithdrawalService {
  private withdrawalModel = new WithdrawalModel();
  private balanceService = new BalanceService();
  private network: any;
  private walletService: WalletService;
  private webSocketService: WebSocketService;
  
  // sBTC contract details (these would be different for mainnet/testnet)
  private sbtcContractAddress: string;
  private sbtcContractName: string;

  constructor() {
    this.network = config.stacksNetwork === 'mainnet' 
      ? STACKS_MAINNET 
      : STACKS_TESTNET;
      
    this.walletService = WalletService.getInstance();
    this.webSocketService = WebSocketService.getInstance();
    
    // sBTC contract details (example - would need actual contract addresses)
    this.sbtcContractAddress = config.stacksNetwork === 'mainnet'
      ? 'SP3DX3H4FEYZJZ586MFBS25ZW3HZDMEW92260R2PR' // Example mainnet
      : 'ST1PQHQKV0RJXZFY1DGX8MNSNYVE3VGZJSRTPGZGM'; // Example testnet
      
    this.sbtcContractName = 'sbtc-token';
  }

  /**
   * Create a new withdrawal request
   */
  async createWithdrawal(data: {
    merchant_id: string;
    amount: number;
    destination_address: string;
    description?: string;
  }): Promise<Withdrawal> {
    // Validate amount
    if (data.amount <= 0) {
      throw new Error("Amount must be greater than 0");
    }

    // Validate destination address (basic validation)
    if (!data.destination_address || data.destination_address.trim().length < 10) {
      throw new Error("Invalid destination address");
    }

    // Check if merchant has sufficient balance
    const hasSufficientBalance = await this.balanceService.validateSufficientBalance(
      data.merchant_id,
      data.amount
    );

    if (!hasSufficientBalance) {
      throw new Error("Insufficient balance");
    }

    // Create withdrawal record
    const withdrawal = await this.withdrawalModel.create({
      merchant_id: data.merchant_id,
      amount: data.amount,
      destination_address: data.destination_address.trim(),
      description: data.description?.trim(),
    });

    // Debit merchant balance
    await this.balanceService.debitBalance(
      data.merchant_id,
      data.amount,
      withdrawal.id
    );

    // Broadcast WebSocket update
    this.broadcastWithdrawalUpdate(withdrawal);

    return withdrawal;
  }

  /**
   * Get withdrawal by ID
   */
  async getWithdrawal(
    withdrawalId: string,
    merchantId?: string
  ): Promise<Withdrawal | null> {
    return this.withdrawalModel.findById(withdrawalId, merchantId);
  }

  /**
   * List withdrawals for a merchant
   */
  async listWithdrawals(
    merchantId: string,
    options: {
      limit?: number;
      offset?: number;
      status?: WithdrawalStatus;
      search?: string;
      start_date?: string;
      end_date?: string;
    } = {}
  ): Promise<{
    withdrawals: Withdrawal[];
    total: number;
    has_more: boolean;
  }> {
    const withdrawals = await this.withdrawalModel.findByMerchant(merchantId, options);
    const total = await this.withdrawalModel.countByMerchant(merchantId, options);
    const limit = options.limit || 50;
    const offset = options.offset || 0;
    
    return {
      withdrawals,
      total,
      has_more: offset + withdrawals.length < total,
    };
  }

  /**
   * Update withdrawal status (for processing system)
   */
  async updateWithdrawalStatus(
    withdrawalId: string,
    status: WithdrawalStatus,
    data?: {
      transaction_hash?: string;
      failure_reason?: string;
    }
  ): Promise<Withdrawal | null> {
    const now = new Date();
    
    const updateData: any = {};

    if (status === "processing") {
      updateData.processed_at = now;
    } else if (status === "confirmed") {
      updateData.confirmed_at = now;
      if (!updateData.processed_at) {
        updateData.processed_at = now;
      }
    }

    if (data?.transaction_hash) {
      updateData.transaction_hash = data.transaction_hash;
    }

    if (data?.failure_reason) {
      updateData.failure_reason = data.failure_reason;
    }

    const withdrawal = await this.withdrawalModel.updateStatus(
      withdrawalId,
      status,
      updateData
    );

    // If withdrawal failed, refund the balance
    if (status === "failed" && withdrawal) {
      await this.balanceService.refundBalance(
        withdrawal.merchant_id,
        withdrawal.amount,
        withdrawal.id
      );
    }

    return withdrawal;
  }

  /**
   * Cancel a pending withdrawal
   */
  async cancelWithdrawal(
    withdrawalId: string,
    merchantId: string
  ): Promise<Withdrawal | null> {
    const withdrawal = await this.withdrawalModel.findById(withdrawalId, merchantId);
    
    if (!withdrawal) {
      throw new Error("Withdrawal not found");
    }

    if (withdrawal.status !== "pending") {
      throw new Error("Can only cancel pending withdrawals");
    }

    // Update status to failed with cancellation reason
    const updatedWithdrawal = await this.withdrawalModel.updateStatus(
      withdrawalId,
      "failed",
      {
        failure_reason: "Cancelled by merchant",
      }
    );

    // Refund the balance
    if (updatedWithdrawal) {
      await this.balanceService.refundBalance(
        withdrawal.merchant_id,
        withdrawal.amount,
        withdrawal.id
      );
    }

    return updatedWithdrawal;
  }

  /**
   * Get withdrawal statistics for a merchant
   */
  async getMerchantWithdrawalStats(merchantId: string) {
    return this.withdrawalModel.getMerchantStats(merchantId);
  }

  /**
   * Get pending withdrawals for processing (admin/system use)
   */
  async getPendingWithdrawals(limit = 100): Promise<Withdrawal[]> {
    return this.withdrawalModel.findByStatus("pending", limit);
  }

  /**
   * Get processing withdrawals (admin/system use)
   */
  async getProcessingWithdrawals(limit = 100): Promise<Withdrawal[]> {
    return this.withdrawalModel.findByStatus("processing", limit);
  }

  /**
   * Calculate withdrawal fee (including network fee)
   */
  calculateFee(amount: number): number {
    // Base withdrawal fee (1% of amount, minimum 1000 sats)
    const baseFee = Math.max(Math.floor(amount * 0.01), 1000);
    
    // Network fee for the Stacks transaction (in STX, converted to sats equivalent)
    const networkFee = 2000; // 2000 microSTX = ~0.002 STX
    
    return baseFee + networkFee;
  }

  /**
   * Get net amount after fees
   */
  calculateNetAmount(amount: number): number {
    const fee = this.calculateFee(amount);
    return amount - fee;
  }

  /**
   * Validate withdrawal amount including fees
   */
  validateWithdrawalAmount(amount: number, availableBalance: number): {
    valid: boolean;
    error?: string;
    fee?: number;
    netAmount?: number;
  } {
    if (amount <= 0) {
      return { valid: false, error: "Amount must be greater than 0" };
    }

    const fee = this.calculateFee(amount);
    const totalRequired = amount + fee;

    if (totalRequired > availableBalance) {
      return {
        valid: false,
        error: `Insufficient balance. Required: ${totalRequired} sats (amount: ${amount} + fee: ${fee}), available: ${availableBalance} sats`,
        fee,
      };
    }

    const netAmount = this.calculateNetAmount(amount);
    
    if (netAmount <= 0) {
      return {
        valid: false,
        error: "Amount too small after fees",
        fee,
      };
    }

    return {
      valid: true,
      fee,
      netAmount,
    };
  }

  /**
   * Validate withdrawal data
   */
  private validateWithdrawalData(data: {
    amount: number;
    destination_address: string;
  }): void {
    if (data.amount <= 0) {
      throw new Error("Amount must be greater than 0");
    }

    if (!data.destination_address || data.destination_address.trim().length < 10) {
      throw new Error("Invalid destination address");
    }

    // Add more specific address validation here if needed
    // For sBTC, we might want to validate Bitcoin address format
  }

  /**
   * Process a withdrawal by creating and broadcasting the Stacks transaction
   */
  async processWithdrawalTransaction(withdrawalId: string): Promise<void> {
    const withdrawal = await this.withdrawalModel.findById(withdrawalId);
    if (!withdrawal) {
      throw new Error('Withdrawal not found');
    }

    if (withdrawal.status !== 'pending') {
      throw new Error(`Cannot process withdrawal with status: ${withdrawal.status}`);
    }

    try {
      // Update status to processing
      await this.updateWithdrawalStatus(withdrawalId, 'processing');

      // Get merchant's wallet private key for signing
      const merchantWallet = await this.getMerchantWallet(withdrawal.merchant_id);
      
      // Get current nonce for the merchant account
      const nonce = await this.getAccountNonce(merchantWallet.address);

      // Create the sBTC transfer transaction
      const transaction = await this.createSBTCTransferTransaction(
        merchantWallet.privateKey,
        withdrawal.destination_address,
        withdrawal.amount,
        nonce
      );

      // Broadcast the transaction
      const txResult = await broadcastTransaction({ 
        transaction,
        network: this.network
      });
      
      if ('error' in txResult) {
        throw new Error(`Transaction broadcast failed: ${txResult.error}`);
      }

      // Update withdrawal with transaction hash
      await this.updateWithdrawalStatus(withdrawalId, 'processing', {
        transaction_hash: txResult.txid
      });

      console.log(`📡 Withdrawal ${withdrawalId} broadcasted with txid: ${txResult.txid}`);

      // Start monitoring the transaction
      this.monitorWithdrawalTransaction(withdrawalId, txResult.txid);

    } catch (error) {
      console.error(`❌ Withdrawal processing failed for ${withdrawalId}:`, error);
      await this.updateWithdrawalStatus(withdrawalId, 'failed', {
        failure_reason: (error as Error).message
      });
    }
  }

  /**
   * Create sBTC transfer transaction
   */
  private async createSBTCTransferTransaction(
    privateKey: string,
    destinationAddress: string,
    amount: number,
    nonce: number
  ) {
    // Get sender address from private key
    const senderAddress = getAddressFromPrivateKey(
      privateKey,
      this.network.version
    );

    console.log(`🔐 Creating sBTC transfer transaction:`, {
      from: senderAddress,
      to: destinationAddress,
      amount,
      nonce
    });

    // Create the contract call transaction for sBTC transfer
    const txOptions = {
      contractAddress: this.sbtcContractAddress,
      contractName: this.sbtcContractName,
      functionName: 'transfer',
      functionArgs: [
        uintCV(amount), // amount in smallest unit
        standardPrincipalCV(senderAddress), // sender address (derived from private key)
        standardPrincipalCV(destinationAddress), // recipient address
        // Some sBTC contracts might need a memo, uncomment if needed:
        // someCV('withdrawal')
      ],
      senderKey: privateKey,
      network: this.network,
      anchorMode: AnchorMode.Any,
      fee: 2000n, // 2000 microSTX fee (higher for contract calls)
      nonce: nonce,
      postConditionMode: PostConditionMode.Allow,
    };

    return makeContractCall(txOptions);
  }

  /**
   * Monitor withdrawal transaction for confirmations
   */
  private async monitorWithdrawalTransaction(withdrawalId: string, txHash: string): Promise<void> {
    console.log(`🔍 Starting monitoring for withdrawal ${withdrawalId} with txid ${txHash}`);
    
    const apiUrl = config.stacksNetwork === 'mainnet' 
      ? 'https://api.mainnet.hiro.so' 
      : 'https://api.testnet.hiro.so';
    
    const maxRetries = 30; // Check for 5 minutes (30 * 10 seconds)
    let retries = 0;

    const checkTransactionStatus = async (): Promise<void> => {
      try {
        const response = await fetch(`${apiUrl}/extended/v1/tx/${txHash}`);
        
        if (!response.ok) {
          if (retries < maxRetries) {
            retries++;
            console.log(`🕐 Transaction ${txHash} not found yet, retry ${retries}/${maxRetries}`);
            setTimeout(checkTransactionStatus, 10000); // Check every 10 seconds
            return;
          } else {
            throw new Error(`Transaction not found after ${maxRetries} retries`);
          }
        }

        const txData = await response.json() as any;
        
        if (txData.tx_status === 'success') {
          console.log(`✅ Transaction ${txHash} confirmed successfully`);
          await this.updateWithdrawalStatus(withdrawalId, 'confirmed');
        } else if (txData.tx_status === 'abort_by_response' || txData.tx_status === 'abort_by_post_condition') {
          console.log(`❌ Transaction ${txHash} failed: ${txData.tx_status}`);
          await this.updateWithdrawalStatus(withdrawalId, 'failed', {
            failure_reason: `Transaction failed: ${txData.tx_status}`
          });
        } else {
          // Still pending, continue monitoring
          if (retries < maxRetries) {
            retries++;
            console.log(`⏳ Transaction ${txHash} status: ${txData.tx_status}, retry ${retries}/${maxRetries}`);
            setTimeout(checkTransactionStatus, 10000);
          } else {
            console.log(`⚠️ Transaction ${txHash} monitoring timeout`);
            // Don't mark as failed, might still succeed later
          }
        }
      } catch (error) {
        console.error(`❌ Error monitoring transaction ${txHash}:`, error);
        if (retries < maxRetries) {
          retries++;
          setTimeout(checkTransactionStatus, 10000);
        } else {
          await this.updateWithdrawalStatus(withdrawalId, 'failed', {
            failure_reason: `Monitoring failed: ${(error as Error).message}`
          });
        }
      }
    };

    // Start monitoring after 5 seconds to allow transaction to propagate
    setTimeout(checkTransactionStatus, 5000);
  }

  /**
   * Get account nonce for transaction sequencing
   */
  private async getAccountNonce(address: string): Promise<number> {
    try {
      console.log(`📊 Getting nonce for address ${address}`);
      
      // Use Stacks API to get the current nonce
      const apiUrl = config.stacksNetwork === 'mainnet' 
        ? 'https://api.mainnet.hiro.so' 
        : 'https://api.testnet.hiro.so';
        
      const response = await fetch(`${apiUrl}/extended/v1/address/${address}/nonces`);
      
      if (!response.ok) {
        console.warn(`Failed to fetch nonce from API, using 0 as fallback`);
        return 0;
      }
      
      const data = await response.json() as any;
      const nonce = data.possible_next_nonce || data.last_executed_tx_nonce + 1 || 0;
      
      console.log(`✅ Retrieved nonce ${nonce} for address ${address}`);
      return nonce;
    } catch (error) {
      console.error('Error getting account nonce:', error);
      // Return 0 as fallback
      return 0;
    }
  }

  /**
   * Get merchant wallet details
   */
  private async getMerchantWallet(merchantId: string): Promise<{
    address: string;
    privateKey: string;
    publicKey: string;
  }> {
    // Use the wallet service to derive merchant-specific wallet
    const paymentData = await this.walletService.generatePaymentAddress(merchantId);
    
    return {
      address: paymentData.address,
      privateKey: paymentData.privateKey,
      publicKey: paymentData.publicKey,
    };
  }

  /**
   * Broadcast withdrawal status update via WebSocket
   */
  private broadcastWithdrawalUpdate(withdrawal: Withdrawal): void {
    const update: WithdrawalStatusUpdate = {
      withdrawalId: withdrawal.id,
      status: withdrawal.status,
      transactionHash: withdrawal.transaction_hash,
      confirmations: 0, // Would need to implement confirmation tracking
      errorMessage: withdrawal.failure_reason,
      timestamp: Date.now(),
    };

    this.webSocketService.broadcastWithdrawalUpdate(update);
  }

  /**
   * Start the withdrawal processing service
   * This should be called on server startup
   */
  startProcessingService(intervalMs: number = 30000): void {
    console.log(`🚀 Starting withdrawal processing service (interval: ${intervalMs}ms)`);
    
    setInterval(async () => {
      await this.processNextPendingWithdrawal();
    }, intervalMs);
  }

  /**
   * Process the next pending withdrawal in queue
   */
  private async processNextPendingWithdrawal(): Promise<void> {
    try {
      const pendingWithdrawals = await this.getPendingWithdrawals(1);
      
      if (pendingWithdrawals.length === 0) {
        // No pending withdrawals
        return;
      }

      const withdrawal = pendingWithdrawals[0];
      console.log(`🔄 Processing pending withdrawal ${withdrawal.id}`);
      
      await this.processWithdrawalTransaction(withdrawal.id);
    } catch (error) {
      console.error('❌ Error in withdrawal processing service:', error);
    }
  }

  /**
   * Get withdrawal fee estimate for UI display
   */
  getWithdrawalFeeEstimate(amount: number): {
    fee: number;
    netAmount: number;
    feePercentage: number;
  } {
    const fee = this.calculateFee(amount);
    const netAmount = this.calculateNetAmount(amount);
    const feePercentage = (fee / amount) * 100;

    return {
      fee,
      netAmount,
      feePercentage: Math.round(feePercentage * 100) / 100, // Round to 2 decimal places
    };
  }

  /**
   * Process withdrawal using enhanced WalletService
   */
  async processWithdrawal(withdrawalId: string): Promise<void> {
    const withdrawal = await this.withdrawalModel.findById(withdrawalId);
    if (!withdrawal) {
      throw new Error('Withdrawal not found');
    }

    if (withdrawal.status !== 'pending') {
      throw new Error(`Cannot process withdrawal with status: ${withdrawal.status}`);
    }

    try {
      // Update status to processing
      await this.withdrawalModel.updateStatus(withdrawalId, 'processing', {
        processed_at: new Date()
      });

      // Get merchant wallet for signing
      const merchantWallet = await this.getMerchantWallet(withdrawal.merchant_id);
      
      // Transfer sBTC using WalletService
      const transferResult = await this.walletService.transferSBTC(
        merchantWallet.privateKey,
        withdrawal.destination_address,
        withdrawal.amount,
        withdrawal.description
      );

      // Update withdrawal with transaction details
      await this.withdrawalModel.updateWithTransaction(withdrawalId, {
        transaction_hash: transferResult.txid,
        status: 'broadcasted',
        network_fee: transferResult.fee,
        broadcasted_at: new Date()
      });

      console.log(`✅ Withdrawal ${withdrawalId} broadcasted: ${transferResult.txid}`);

      // Broadcast WebSocket update
      const updatedWithdrawal = await this.withdrawalModel.findById(withdrawalId);
      if (updatedWithdrawal) {
        this.broadcastWithdrawalUpdate(updatedWithdrawal);
      }

    } catch (error) {
      console.error(`❌ Withdrawal processing failed for ${withdrawalId}:`, error);
      
      // Update withdrawal to failed status
      await this.withdrawalModel.updateWithTransaction(withdrawalId, {
        status: 'failed',
        failure_reason: (error as Error).message,
        failed_at: new Date(),
        transaction_hash: '' // Clear any partial transaction hash
      });

      // Refund balance
      await this.balanceService.refundBalance(
        withdrawal.merchant_id,
        withdrawal.amount,
        withdrawalId
      );

      // Broadcast failure update
      const failedWithdrawal = await this.withdrawalModel.findById(withdrawalId);
      if (failedWithdrawal) {
        this.broadcastWithdrawalUpdate(failedWithdrawal);
      }
    }
  }

  /**
   * Monitor all processing withdrawals (called periodically)
   */
  async monitorWithdrawalTransactions(): Promise<void> {
    try {
      const processingWithdrawals = await this.withdrawalModel.getProcessingWithdrawals();
      
      console.log(`🔍 Monitoring ${processingWithdrawals.length} processing withdrawals`);

      for (const withdrawal of processingWithdrawals) {
        if (!withdrawal.transaction_hash) continue;

        try {
          const txStatus = await this.walletService.checkTransactionStatus(withdrawal.transaction_hash);

          if (txStatus.confirmed) {
            await this.withdrawalModel.updateWithTransaction(withdrawal.id, {
              status: 'confirmed',
              confirmations: txStatus.confirmations,
              confirmed_at: new Date(),
              transaction_hash: withdrawal.transaction_hash
            });

            console.log(`✅ Withdrawal ${withdrawal.id} confirmed with ${txStatus.confirmations} confirmations`);
            
            // Broadcast confirmation update
            const confirmedWithdrawal = await this.withdrawalModel.findById(withdrawal.id);
            if (confirmedWithdrawal) {
              this.broadcastWithdrawalUpdate(confirmedWithdrawal);
            }
          } else if (txStatus.failed) {
            await this.withdrawalModel.updateWithTransaction(withdrawal.id, {
              status: 'failed',
              failure_reason: txStatus.failureReason || 'Transaction failed on blockchain',
              failed_at: new Date(),
              transaction_hash: withdrawal.transaction_hash
            });

            console.log(`❌ Withdrawal ${withdrawal.id} failed: ${txStatus.failureReason}`);
            
            // Refund balance
            await this.balanceService.refundBalance(
              withdrawal.merchant_id,
              withdrawal.amount,
              withdrawal.id
            );

            // Broadcast failure update
            const failedWithdrawal = await this.withdrawalModel.findById(withdrawal.id);
            if (failedWithdrawal) {
              this.broadcastWithdrawalUpdate(failedWithdrawal);
            }
          } else {
            // Still processing, update confirmations if available
            if (txStatus.confirmations > 0) {
              await this.withdrawalModel.updateWithTransaction(withdrawal.id, {
                confirmations: txStatus.confirmations,
                status: withdrawal.status, // Keep current status
                transaction_hash: withdrawal.transaction_hash
              });
            }
          }
        } catch (error) {
          console.error(`Error checking status for withdrawal ${withdrawal.id}:`, error);
        }
      }
    } catch (error) {
      console.error('Error in withdrawal transaction monitoring:', error);
    }
  }

  /**
   * Calculate withdrawal fees using WalletService
   */
  async calculateWithdrawalFees(amount: number): Promise<{
    platformFee: number;
    networkFee: number; 
    totalFees: number;
    netAmount: number;
  }> {
    return this.walletService.calculateWithdrawalFees(amount);
  }

  /**
   * Check transaction status
   */
  async checkTransactionStatus(txid: string): Promise<{
    confirmed: boolean;
    confirmations: number;
    failed: boolean;
    failureReason?: string;
  }> {
    return this.walletService.checkTransactionStatus(txid);
  }

  /**
   * Process all pending withdrawals in batch
   */
  async processPendingWithdrawals(): Promise<void> {
    try {
      const pendingWithdrawals = await this.withdrawalModel.getPendingWithdrawals();
      
      console.log(`🔄 Processing ${pendingWithdrawals.length} pending withdrawals`);

      // Process withdrawals sequentially to avoid nonce conflicts
      for (const withdrawal of pendingWithdrawals) {
        try {
          await this.processWithdrawal(withdrawal.id);
          
          // Add small delay between withdrawals to avoid overwhelming the network
          await new Promise(resolve => setTimeout(resolve, 1000));
        } catch (error) {
          console.error(`Error processing withdrawal ${withdrawal.id}:`, error);
          continue;
        }
      }
    } catch (error) {
      console.error('Error in batch withdrawal processing:', error);
    }
  }

  /**
   * Enhanced pagination support
   */
  async listWithdrawalsPaginated(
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
    return this.withdrawalModel.findByMerchantIdPaginated(merchantId, options);
  }

  /**
   * Enhanced search functionality
   */
  async searchWithdrawals(merchantId: string, searchTerm: string): Promise<Withdrawal[]> {
    return this.withdrawalModel.searchWithdrawals(merchantId, searchTerm);
  }

  /**
   * Get withdrawals by date range
   */
  async getWithdrawalsByDateRange(merchantId: string, from: Date, to: Date): Promise<Withdrawal[]> {
    return this.withdrawalModel.getWithdrawalsByDateRange(merchantId, from, to);
  }

  /**
   * Get enhanced withdrawal statistics
   */
  async getEnhancedWithdrawalStats(merchantId: string) {
    return this.withdrawalModel.getWithdrawalStats(merchantId);
  }

  /**
   * Estimate withdrawal fees for UI
   */
  async estimateWithdrawalFees(amount: number): Promise<{
    platformFee: number;
    networkFee: number;
    totalFees: number;
    netAmount: number;
  }> {
    return this.calculateWithdrawalFees(amount);
  }

  /**
   * Start withdrawal monitoring service (polls every 10 seconds as requested)
   */
  startMonitoringService(): void {
    console.log('🚀 Starting withdrawal monitoring service (every 10 seconds)');
    
    setInterval(async () => {
      await this.monitorWithdrawalTransactions();
    }, 10000); // 10 seconds as requested
  }

}