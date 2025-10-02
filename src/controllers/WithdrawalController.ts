import { Request, Response } from "express";
import { WithdrawalService } from "../services/WithdrawalService";
import { BalanceService } from "../services/BalanceService";
import { GasFeeService } from "../services/GasFeeService";
import { WalletService } from "../services/WalletService";
import { ApiResponse, ApiError, Withdrawal } from "../types";

export class WithdrawalController {
  private withdrawalService = new WithdrawalService();
  private balanceService = new BalanceService();
  private gasFeeService = GasFeeService.getInstance();
  private walletService = WalletService.getInstance();

  /**
   * Create a new withdrawal
   * POST /api/withdrawals
   */
  createWithdrawal = async (req: Request, res: Response): Promise<void> => {
    try {
      const { amount, destination_address, description } = req.body;

      // Validate required fields
      if (!amount || !destination_address) {
        res.status(400).json({
          error: {
            code: "MISSING_REQUIRED_FIELDS",
            message: "Amount and destination_address are required",
            retry: false,
          },
        } as ApiError);
        return;
      }

      // Validate amount is positive number
      if (typeof amount !== "number" || amount <= 0) {
        res.status(400).json({
          error: {
            code: "INVALID_AMOUNT",
            message: "Amount must be a positive number",
            retry: false,
          },
        } as ApiError);
        return;
      }

      const withdrawal = await this.withdrawalService.createWithdrawal({
        merchant_id: req.merchant.id,
        amount,
        destination_address,
        description,
      });

      res.status(201).json({
        success: true,
        data: withdrawal,
      } as ApiResponse<Withdrawal>);
    } catch (error: any) {
      console.error("Error creating withdrawal:", error);

      if (error.message === "Insufficient balance") {
        res.status(400).json({
          error: {
            code: "INSUFFICIENT_BALANCE",
            message: "Insufficient balance for withdrawal",
            retry: false,
          },
        } as ApiError);
        return;
      }

      if (error.message.includes("Invalid destination address")) {
        res.status(400).json({
          error: {
            code: "INVALID_ADDRESS",
            message: error.message,
            retry: false,
          },
        } as ApiError);
        return;
      }

      res.status(500).json({
        error: {
          code: "INTERNAL_ERROR",
          message: "Failed to create withdrawal",
          retry: true,
        },
      } as ApiError);
    }
  };

  /**
   * Get a specific withdrawal
   * GET /api/withdrawals/:id
   */
  getWithdrawal = async (req: Request, res: Response): Promise<void> => {
    try {
      const withdrawal = await this.withdrawalService.getWithdrawal(
        req.params.id,
        req.merchant.id
      );

      if (!withdrawal) {
        res.status(404).json({
          error: {
            code: "WITHDRAWAL_NOT_FOUND",
            message: "Withdrawal not found",
            retry: false,
          },
        } as ApiError);
        return;
      }

      res.json({
        success: true,
        data: withdrawal,
      } as ApiResponse<Withdrawal>);
    } catch (error) {
      console.error("Error fetching withdrawal:", error);
      res.status(500).json({
        error: {
          code: "INTERNAL_ERROR",
          message: "Failed to fetch withdrawal",
          retry: true,
        },
      } as ApiError);
    }
  };

  /**
   * List withdrawals for merchant
   * GET /api/withdrawals
   */
  listWithdrawals = async (req: Request, res: Response): Promise<void> => {
    try {
      const limit = Math.min(parseInt(req.query.limit as string) || 50, 100);
      const offset = parseInt(req.query.offset as string) || 0;
      const status = req.query.status as string;
      const search = req.query.search as string;
      const start_date = req.query.start_date as string;
      const end_date = req.query.end_date as string;

      // Validate status if provided
      if (status && !["pending", "processing", "confirmed", "failed"].includes(status)) {
        res.status(400).json({
          error: {
            code: "INVALID_STATUS",
            message: "Status must be one of: pending, processing, confirmed, failed",
            retry: false,
          },
        } as ApiError);
        return;
      }

      const result = await this.withdrawalService.listWithdrawals(req.merchant.id, {
        limit,
        offset,
        status: status as any,
        search,
        start_date,
        end_date,
      });

      res.json({
        success: true,
        data: {
          withdrawals: result.withdrawals,
          pagination: {
            limit,
            offset,
            total: result.total,
            has_more: result.has_more,
          },
        },
      } as ApiResponse<{
        withdrawals: Withdrawal[];
        pagination: {
          limit: number;
          offset: number;
          total: number;
          has_more: boolean;
        };
      }>);
    } catch (error) {
      console.error("Error listing withdrawals:", error);
      res.status(500).json({
        error: {
          code: "INTERNAL_ERROR",
          message: "Failed to list withdrawals",
          retry: true,
        },
      } as ApiError);
    }
  };

  /**
   * Cancel a pending withdrawal
   * DELETE /api/withdrawals/:id
   */
  cancelWithdrawal = async (req: Request, res: Response): Promise<void> => {
    try {
      const withdrawal = await this.withdrawalService.cancelWithdrawal(
        req.params.id,
        req.merchant.id
      );

      if (!withdrawal) {
        res.status(404).json({
          error: {
            code: "WITHDRAWAL_NOT_FOUND",
            message: "Withdrawal not found",
            retry: false,
          },
        } as ApiError);
        return;
      }

      res.json({
        success: true,
        data: withdrawal,
      } as ApiResponse<Withdrawal>);
    } catch (error: any) {
      console.error("Error cancelling withdrawal:", error);

      if (error.message === "Can only cancel pending withdrawals") {
        res.status(400).json({
          error: {
            code: "CANNOT_CANCEL",
            message: "Can only cancel pending withdrawals",
            retry: false,
          },
        } as ApiError);
        return;
      }

      res.status(500).json({
        error: {
          code: "INTERNAL_ERROR",
          message: "Failed to cancel withdrawal",
          retry: true,
        },
      } as ApiError);
    }
  };

  /**
   * Get withdrawal statistics for merchant
   * GET /api/withdrawals/stats
   */
  getWithdrawalStats = async (req: Request, res: Response): Promise<void> => {
    try {
      const stats = await this.withdrawalService.getMerchantWithdrawalStats(
        req.merchant.id
      );

      res.json({
        success: true,
        data: stats,
      } as ApiResponse<typeof stats>);
    } catch (error) {
      console.error("Error fetching withdrawal stats:", error);
      res.status(500).json({
        error: {
          code: "INTERNAL_ERROR",
          message: "Failed to fetch withdrawal statistics",
          retry: true,
        },
      } as ApiError);
    }
  };

  /**
   * Get merchant balance
   * GET /api/balance
   */
  getBalance = async (req: Request, res: Response): Promise<void> => {
    try {
      const balance = await this.balanceService.getBalance(req.merchant.id);

      res.json({
        success: true,
        data: {
          balance,
          currency: "sbtc",
          last_updated: new Date().toISOString(),
        },
      } as ApiResponse<{
        balance: number;
        currency: string;
        last_updated: string;
      }>);
    } catch (error) {
      console.error("Error fetching balance:", error);
      res.status(500).json({
        error: {
          code: "INTERNAL_ERROR",
          message: "Failed to fetch balance",
          retry: true,
        },
      } as ApiError);
    }
  };

  /**
   * Calculate withdrawal fees (preview)
   * POST /api/withdrawals/calculate-fees
   */
  calculateFees = async (req: Request, res: Response): Promise<void> => {
    try {
      const { amount } = req.body;

      if (!amount || typeof amount !== "number" || amount <= 0) {
        res.status(400).json({
          error: {
            code: "INVALID_AMOUNT",
            message: "Amount must be a positive number",
            retry: false,
          },
        } as ApiError);
        return;
      }

      const fee = this.withdrawalService.calculateFee(amount);
      const netAmount = this.withdrawalService.calculateNetAmount(amount);

      res.json({
        success: true,
        data: {
          amount,
          fee,
          net_amount: netAmount,
          currency: "sbtc",
        },
      } as ApiResponse<{
        amount: number;
        fee: number;
        net_amount: number;
        currency: string;
      }>);
    } catch (error) {
      console.error("Error calculating fees:", error);
      res.status(500).json({
        error: {
          code: "INTERNAL_ERROR",
          message: "Failed to calculate fees",
          retry: true,
        },
      } as ApiError);
    }
  };

  /**
   * Enhanced withdrawal listing with pagination
   * GET /api/withdrawals/paginated
   */
  listWithdrawalsPaginated = async (req: Request, res: Response): Promise<void> => {
    try {
      const page = Math.max(parseInt(req.query.page as string) || 1, 1);
      const limit = Math.min(Math.max(parseInt(req.query.limit as string) || 20, 1), 100);
      const status = req.query.status as string;
      const search = req.query.search as string;
      const dateFrom = req.query.dateFrom as string;
      const dateTo = req.query.dateTo as string;

      // Validate status if provided
      const validStatuses = ['pending', 'processing', 'broadcasted', 'confirmed', 'failed', 'cancelled'];
      if (status && !validStatuses.includes(status)) {
        res.status(400).json({
          error: {
            code: "INVALID_STATUS",
            message: `Status must be one of: ${validStatuses.join(', ')}`,
            retry: false,
          },
        } as ApiError);
        return;
      }

      const result = await this.withdrawalService.listWithdrawalsPaginated(req.merchant.id, {
        page,
        limit,
        status,
        search,
        dateFrom,
        dateTo,
      });

      res.json({
        success: true,
        data: result,
      } as ApiResponse<typeof result>);
    } catch (error) {
      console.error("Error listing withdrawals paginated:", error);
      res.status(500).json({
        error: {
          code: "INTERNAL_ERROR",
          message: "Failed to list withdrawals",
          retry: true,
        },
      } as ApiError);
    }
  };

  /**
   * Search withdrawals
   * GET /api/withdrawals/search
   */
  searchWithdrawals = async (req: Request, res: Response): Promise<void> => {
    try {
      const { q } = req.query;

      if (!q || typeof q !== 'string' || q.trim().length < 2) {
        res.status(400).json({
          error: {
            code: "INVALID_SEARCH_QUERY",
            message: "Search query must be at least 2 characters",
            retry: false,
          },
        } as ApiError);
        return;
      }

      const withdrawals = await this.withdrawalService.searchWithdrawals(
        req.merchant.id, 
        q.trim()
      );

      res.json({
        success: true,
        data: {
          withdrawals,
          count: withdrawals.length,
          query: q.trim(),
        },
      } as ApiResponse<{
        withdrawals: Withdrawal[];
        count: number;
        query: string;
      }>);
    } catch (error) {
      console.error("Error searching withdrawals:", error);
      res.status(500).json({
        error: {
          code: "INTERNAL_ERROR",
          message: "Failed to search withdrawals",
          retry: true,
        },
      } as ApiError);
    }
  };

  /**
   * Get withdrawals by date range
   * GET /api/withdrawals/date-range
   */
  getWithdrawalsByDateRange = async (req: Request, res: Response): Promise<void> => {
    try {
      const { from, to } = req.query;

      if (!from || !to) {
        res.status(400).json({
          error: {
            code: "MISSING_DATE_RANGE",
            message: "Both 'from' and 'to' parameters are required",
            retry: false,
          },
        } as ApiError);
        return;
      }

      const fromDate = new Date(from as string);
      const toDate = new Date(to as string);

      if (isNaN(fromDate.getTime()) || isNaN(toDate.getTime())) {
        res.status(400).json({
          error: {
            code: "INVALID_DATE_FORMAT",
            message: "Invalid date format. Use ISO format (YYYY-MM-DD)",
            retry: false,
          },
        } as ApiError);
        return;
      }

      const withdrawals = await this.withdrawalService.getWithdrawalsByDateRange(
        req.merchant.id,
        fromDate,
        toDate
      );

      res.json({
        success: true,
        data: {
          withdrawals,
          count: withdrawals.length,
          dateRange: {
            from: fromDate.toISOString(),
            to: toDate.toISOString(),
          },
        },
      } as ApiResponse<{
        withdrawals: Withdrawal[];
        count: number;
        dateRange: { from: string; to: string };
      }>);
    } catch (error) {
      console.error("Error getting withdrawals by date range:", error);
      res.status(500).json({
        error: {
          code: "INTERNAL_ERROR",
          message: "Failed to get withdrawals by date range",
          retry: true,
        },
      } as ApiError);
    }
  };

  /**
   * Get enhanced withdrawal statistics
   * GET /api/withdrawals/enhanced-stats
   */
  getEnhancedStats = async (req: Request, res: Response): Promise<void> => {
    try {
      const stats = await this.withdrawalService.getEnhancedWithdrawalStats(req.merchant.id);

      res.json({
        success: true,
        data: stats,
      } as ApiResponse<typeof stats>);
    } catch (error) {
      console.error("Error fetching enhanced withdrawal stats:", error);
      res.status(500).json({
        error: {
          code: "INTERNAL_ERROR",
          message: "Failed to fetch enhanced withdrawal statistics",
          retry: true,
        },
      } as ApiError);
    }
  };

  /**
   * Estimate withdrawal fees using GasFeeService
   * POST /api/withdrawals/estimate-fees
   */
  estimateWithdrawalFees = async (req: Request, res: Response): Promise<void> => {
    try {
      const { amount, urgency = 'medium' } = req.body;

      if (!amount || typeof amount !== "number" || amount <= 0) {
        res.status(400).json({
          error: {
            code: "INVALID_AMOUNT",
            message: "Amount must be a positive number",
            retry: false,
          },
        } as ApiError);
        return;
      }

      const validUrgencies = ['low', 'medium', 'high', 'urgent'];
      if (!validUrgencies.includes(urgency)) {
        res.status(400).json({
          error: {
            code: "INVALID_URGENCY",
            message: `Urgency must be one of: ${validUrgencies.join(', ')}`,
            retry: false,
          },
        } as ApiError);
        return;
      }

      // Get merchant balance for validation
      const balance = await this.balanceService.getBalance(req.merchant.id);

      // Validate withdrawal amount
      const validation = await this.gasFeeService.validateWithdrawalAmount(
        amount, 
        balance, 
        urgency
      );

      if (!validation.valid) {
        res.status(400).json({
          error: {
            code: "INVALID_WITHDRAWAL_AMOUNT",
            message: validation.reason,
            retry: false,
          },
        } as ApiError);
        return;
      }

      // Get fee recommendation
      const feeRecommendation = await this.gasFeeService.getFeeRecommendation(urgency);

      res.json({
        success: true,
        data: {
          amount,
          urgency,
          costs: validation.costs,
          feeRecommendation,
          validation: validation.valid,
        },
      } as ApiResponse<{
        amount: number;
        urgency: string;
        costs: any;
        feeRecommendation: any;
        validation: boolean;
      }>);
    } catch (error) {
      console.error("Error estimating withdrawal fees:", error);
      res.status(500).json({
        error: {
          code: "INTERNAL_ERROR",
          message: "Failed to estimate withdrawal fees",
          retry: true,
        },
      } as ApiError);
    }
  };

  /**
   * Get current gas fee estimates
   * GET /api/withdrawals/gas-fees
   */
  getCurrentGasFees = async (req: Request, res: Response): Promise<void> => {
    try {
      const gasFees = await this.gasFeeService.getCurrentGasFees();
      const networkConditions = await this.gasFeeService.getNetworkConditions();

      res.json({
        success: true,
        data: {
          gasFees,
          networkConditions,
          lastUpdated: new Date().toISOString(),
        },
      } as ApiResponse<{
        gasFees: any;
        networkConditions: any;
        lastUpdated: string;
      }>);
    } catch (error) {
      console.error("Error getting gas fees:", error);
      res.status(500).json({
        error: {
          code: "INTERNAL_ERROR",
          message: "Failed to get current gas fees",
          retry: true,
        },
      } as ApiError);
    }
  };

  /**
   * Get detailed withdrawal information
   * GET /api/withdrawals/:id/details
   */
  getWithdrawalDetails = async (req: Request, res: Response): Promise<void> => {
    try {
      const withdrawal = await this.withdrawalService.getWithdrawal(
        req.params.id,
        req.merchant.id
      );

      if (!withdrawal) {
        res.status(404).json({
          error: {
            code: "WITHDRAWAL_NOT_FOUND",
            message: "Withdrawal not found",
            retry: false,
          },
        } as ApiError);
        return;
      }

      // Get transaction status if transaction hash exists
      let transactionStatus = null;
      if (withdrawal.transaction_hash) {
        try {
          transactionStatus = await this.walletService.checkTransactionStatus(withdrawal.transaction_hash);
        } catch (error) {
          console.warn(`Could not fetch transaction status for ${withdrawal.transaction_hash}:`, error);
        }
      }

      res.json({
        success: true,
        data: {
          withdrawal,
          transactionStatus,
          explorerUrl: withdrawal.transaction_hash 
            ? `https://explorer.${process.env.STACKS_NETWORK === 'mainnet' ? 'stacks' : 'testnet.hiro'}.co/txid/${withdrawal.transaction_hash}`
            : null,
        },
      } as ApiResponse<{
        withdrawal: Withdrawal;
        transactionStatus: any;
        explorerUrl: string | null;
      }>);
    } catch (error) {
      console.error("Error fetching withdrawal details:", error);
      res.status(500).json({
        error: {
          code: "INTERNAL_ERROR",
          message: "Failed to fetch withdrawal details",
          retry: true,
        },
      } as ApiError);
    }
  };

  /**
   * Validate withdrawal parameters before creation
   * POST /api/withdrawals/validate
   */
  validateWithdrawal = async (req: Request, res: Response): Promise<void> => {
    try {
      const { amount, destination_address } = req.body;

      if (!amount || !destination_address) {
        res.status(400).json({
          error: {
            code: "MISSING_REQUIRED_FIELDS",
            message: "Amount and destination_address are required",
            retry: false,
          },
        } as ApiError);
        return;
      }

      // Get merchant balance
      const balance = await this.balanceService.getBalance(req.merchant.id);

      // Validate withdrawal amount with WalletService
      const validation = await this.walletService.validateWithdrawalAmount(balance, amount);

      // Validate destination address
      const isValidAddress = this.walletService.isValidStacksAddress(destination_address);

      res.json({
        success: true,
        data: {
          valid: validation.valid && isValidAddress,
          amountValidation: validation,
          addressValidation: {
            valid: isValidAddress,
            reason: isValidAddress ? null : 'Invalid Stacks address format'
          },
          merchantBalance: balance,
        },
      } as ApiResponse<{
        valid: boolean;
        amountValidation: any;
        addressValidation: { valid: boolean; reason: string | null };
        merchantBalance: number;
      }>);
    } catch (error) {
      console.error("Error validating withdrawal:", error);
      res.status(500).json({
        error: {
          code: "INTERNAL_ERROR",
          message: "Failed to validate withdrawal",
          retry: true,
        },
      } as ApiError);
    }
  };
}