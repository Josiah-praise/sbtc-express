import { Request, Response } from "express";
import { PaymentModel } from "../models/Payment";
import { BalanceService } from "../services/BalanceService";
import { WithdrawalService } from "../services/WithdrawalService";
import { ApiResponse } from "../types";
import { formatBalance, formatSatoshis, formatAmountForAPI } from "../utils/formatting";

export class DashboardController {
  private paymentModel = new PaymentModel();
  private balanceService = new BalanceService();
  private withdrawalService = new WithdrawalService();

  // GET /v1/dashboard/overview
  overview = async (req: Request, res: Response): Promise<void> => {
    const merchant = req.merchant;

    // Basic stats using model (exclude archived/deleted for dashboard display)
    const stats = await this.paymentModel.getStats(merchant.id, undefined, undefined, {
      includeArchived: false,
      excludeDeleted: true
    });
    const recent = await this.paymentModel.findByMerchantId(merchant.id, {
      limit: 5,
      includeArchived: false,
      includeDeleted: false,
    });

    // Get balance and withdrawal stats
    const balance = await this.balanceService.getBalance(merchant.id);
    const withdrawalStats = await this.withdrawalService.getMerchantWithdrawalStats(merchant.id);

    const data = {
      total_revenue: stats.successfulAmount,
      total_payments: stats.totalPayments,
      successful_payments: stats.successfulPayments,
      pending_payments: Math.max(
        0,
        stats.totalPayments - stats.successfulPayments
      ),
      balance: {
        current: balance,
        current_display: formatBalance(balance),
        currency: "sbtc",
      },
      withdrawals: {
        total_count: withdrawalStats.total_withdrawals,
        total_amount: withdrawalStats.total_amount,
        pending_count: withdrawalStats.pending_count,
        pending_amount: withdrawalStats.pending_amount,
        confirmed_count: withdrawalStats.confirmed_count,
        confirmed_amount: withdrawalStats.confirmed_amount,
        failed_count: withdrawalStats.failed_count,
        failed_amount: withdrawalStats.failed_amount,
      },
      recent_payments: recent.map((p) => ({
        id: p.id,
        amount: p.amount, // Backward compatibility
        expected_amount: p.expected_amount || p.amount,
        received_amount: p.received_amount,
        amount_display: formatSatoshis(p.received_amount || p.expected_amount || p.amount),
        currency: p.currency,
        status: p.status,
        description: p.description,
        created_at: p.created_at.toISOString(),
      })),
    };

    const response: ApiResponse<typeof data> = { success: true, data };
    res.json(response);
  };

  // GET /v1/dashboard/recent-payments
  recentPayments = async (req: Request, res: Response): Promise<void> => {
    const merchant = req.merchant;
    const limit = parseInt((req.query.limit as string) || "10", 10);

    const recent = await this.paymentModel.findByMerchantId(merchant.id, {
      limit,
      includeArchived: false,
      includeDeleted: false,
    });

    const data = {
      data: recent.map((p) => ({
        id: p.id,
        amount: p.amount, // Backward compatibility
        expected_amount: p.expected_amount || p.amount,
        received_amount: p.received_amount,
        amount_display: formatSatoshis(p.received_amount || p.expected_amount || p.amount),
        currency: p.currency,
        status: p.status,
        description: p.description,
        created_at: p.created_at.toISOString(),
      })),
    };

    const response: ApiResponse<typeof data> = { success: true, data };
    res.json(response);
  };

  // GET /v1/dashboard/monthly-analytics
  monthlyAnalytics = async (req: Request, res: Response): Promise<void> => {
    const merchant = req.merchant;
    
    // Get current month start and end dates
    const now = new Date();
    const thisMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const thisMonthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
    
    // Get last month start and end dates
    const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const lastMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);

    // Get stats for current month
    const thisMonthStats = await this.paymentModel.getStats(merchant.id, thisMonthStart, thisMonthEnd, {
      includeArchived: false,
      excludeDeleted: true
    });

    // Get stats for last month
    const lastMonthStats = await this.paymentModel.getStats(merchant.id, lastMonthStart, lastMonthEnd, {
      includeArchived: false,
      excludeDeleted: true
    });

    // Calculate percentage changes
    const calculateChange = (current: number, previous: number): number => {
      if (previous === 0) return current > 0 ? 100 : 0;
      return ((current - previous) / previous) * 100;
    };

    // Calculate success rates
    const thisMonthSuccessRate = thisMonthStats.totalPayments > 0 
      ? (thisMonthStats.successfulPayments / thisMonthStats.totalPayments) * 100 
      : 0;
      
    const lastMonthSuccessRate = lastMonthStats.totalPayments > 0 
      ? (lastMonthStats.successfulPayments / lastMonthStats.totalPayments) * 100 
      : 0;

    // Calculate average payment amounts
    const thisMonthAverage = thisMonthStats.successfulPayments > 0 
      ? thisMonthStats.successfulAmount / thisMonthStats.successfulPayments 
      : 0;
      
    const lastMonthAverage = lastMonthStats.successfulPayments > 0 
      ? lastMonthStats.successfulAmount / lastMonthStats.successfulPayments 
      : 0;

    const data = {
      current_month: {
        revenue: thisMonthStats.successfulAmount,
        payments: thisMonthStats.totalPayments,
        successful_payments: thisMonthStats.successfulPayments,
        success_rate: thisMonthSuccessRate,
        average_payment: thisMonthAverage,
      },
      last_month: {
        revenue: lastMonthStats.successfulAmount,
        payments: lastMonthStats.totalPayments,
        successful_payments: lastMonthStats.successfulPayments,
        success_rate: lastMonthSuccessRate,
        average_payment: lastMonthAverage,
      },
      changes: {
        revenue_change: calculateChange(thisMonthStats.successfulAmount, lastMonthStats.successfulAmount),
        payments_change: calculateChange(thisMonthStats.totalPayments, lastMonthStats.totalPayments),
        success_rate_change: calculateChange(thisMonthSuccessRate, lastMonthSuccessRate),
        average_payment_change: calculateChange(thisMonthAverage, lastMonthAverage),
      }
    };

    const response: ApiResponse<typeof data> = { success: true, data };
    res.json(response);
  };
}
