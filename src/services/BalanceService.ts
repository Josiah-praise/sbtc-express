import { MerchantModel } from "../models/Merchant";
import { Merchant } from "../types";

export class BalanceService {
  private merchantModel = new MerchantModel();

  /**
   * Credit merchant balance when a payment is confirmed
   */
  async creditBalance(
    merchantId: string,
    amount: number,
    transactionId: string
  ): Promise<Merchant> {
    const merchant = await this.merchantModel.updateBalance(
      merchantId,
      amount,
      transactionId,
      "payment_confirmed"
    );

    if (!merchant) {
      throw new Error("Merchant not found");
    }

    return merchant;
  }

  /**
   * Debit merchant balance for withdrawal
   */
  async debitBalance(
    merchantId: string,
    amount: number,
    transactionId: string
  ): Promise<Merchant> {
    // Validate sufficient balance first
    const hasSufficientBalance = await this.merchantModel.validateSufficientBalance(
      merchantId,
      amount
    );

    if (!hasSufficientBalance) {
      throw new Error("Insufficient balance");
    }

    const merchant = await this.merchantModel.updateBalance(
      merchantId,
      -amount, // Negative amount for debit
      transactionId,
      "withdrawal_requested"
    );

    if (!merchant) {
      throw new Error("Merchant not found");
    }

    return merchant;
  }

  /**
   * Refund balance when withdrawal fails
   */
  async refundBalance(
    merchantId: string,
    amount: number,
    transactionId: string
  ): Promise<Merchant> {
    const merchant = await this.merchantModel.updateBalance(
      merchantId,
      amount, // Positive amount for refund
      transactionId,
      "withdrawal_failed"
    );

    if (!merchant) {
      throw new Error("Merchant not found");
    }

    return merchant;
  }

  /**
   * Get current balance for merchant
   */
  async getBalance(merchantId: string): Promise<number> {
    return this.merchantModel.getBalance(merchantId);
  }

  /**
   * Validate if merchant has sufficient balance for withdrawal
   */
  async validateSufficientBalance(
    merchantId: string,
    amount: number
  ): Promise<boolean> {
    return this.merchantModel.validateSufficientBalance(merchantId, amount);
  }

  /**
   * Get merchant with current balance
   */
  async getMerchantWithBalance(merchantId: string): Promise<Merchant | null> {
    return this.merchantModel.findById(merchantId);
  }
}