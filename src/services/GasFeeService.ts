import { config } from "../utils/config";

export interface GasFeeEstimate {
  slow: number;      // Low priority fee (microSTX)
  standard: number;  // Medium priority fee (microSTX)
  fast: number;      // High priority fee (microSTX)
  fastest: number;   // Urgent fee (microSTX)
}

export interface FeeRecommendation {
  recommended: number;  // Recommended fee in microSTX
  tier: 'slow' | 'standard' | 'fast' | 'fastest';
  estimatedTime: string; // Estimated confirmation time
  description: string;
}

export interface NetworkCondition {
  congestion: 'low' | 'medium' | 'high' | 'critical';
  pendingTransactions: number;
  avgBlockTime: number; // seconds
  lastUpdated: Date;
}

export class GasFeeService {
  private static instance: GasFeeService;
  private feeCache: {
    fees: GasFeeEstimate | null;
    lastUpdated: number;
    cacheTime: number;
  } = {
    fees: null,
    lastUpdated: 0,
    cacheTime: 30000 // 30 seconds cache
  };

  private networkConditionCache: {
    condition: NetworkCondition | null;
    lastUpdated: number;
    cacheTime: number;
  } = {
    condition: null,
    lastUpdated: 0,
    cacheTime: 60000 // 1 minute cache
  };

  // Base fees in microSTX
  private readonly BASE_FEES = {
    slow: 10000,      // 0.01 STX
    standard: 25000,  // 0.025 STX
    fast: 50000,      // 0.05 STX
    fastest: 100000   // 0.1 STX
  };

  private constructor() {}

  public static getInstance(): GasFeeService {
    if (!GasFeeService.instance) {
      GasFeeService.instance = new GasFeeService();
    }
    return GasFeeService.instance;
  }

  /**
   * Get current gas fee estimates from Stacks network
   */
  public async getCurrentGasFees(): Promise<GasFeeEstimate> {
    // Check cache first
    if (this.feeCache.fees && (Date.now() - this.feeCache.lastUpdated) < this.feeCache.cacheTime) {
      return this.feeCache.fees;
    }

    try {
      const apiUrl = this.getStacksApiUrl();
      const response = await fetch(`${apiUrl}/extended/v1/fee_rate`);

      if (response.ok) {
        const feeData = await response.json() as { fee_rate?: string };
        const baseFee = parseInt(feeData.fee_rate || "1000");
        
        // Calculate dynamic fees based on network conditions
        const networkCondition = await this.getNetworkConditions();
        const multiplier = this.getFeeMultiplier(networkCondition.congestion);
        
        const fees: GasFeeEstimate = {
          slow: Math.max(baseFee * multiplier.slow, this.BASE_FEES.slow),
          standard: Math.max(baseFee * multiplier.standard, this.BASE_FEES.standard),
          fast: Math.max(baseFee * multiplier.fast, this.BASE_FEES.fast),
          fastest: Math.max(baseFee * multiplier.fastest, this.BASE_FEES.fastest)
        };

        // Cache the result
        this.feeCache = {
          fees,
          lastUpdated: Date.now(),
          cacheTime: this.feeCache.cacheTime
        };

        console.log(`✅ Updated gas fee estimates:`, fees);
        return fees;
      }
    } catch (error) {
      console.error('Error fetching gas fees from network:', error);
    }

    // Fallback to base fees
    return this.getFallbackFees();
  }

  /**
   * Get fee recommendation based on urgency and network conditions
   */
  public async getFeeRecommendation(
    urgency: 'low' | 'medium' | 'high' | 'urgent' = 'medium'
  ): Promise<FeeRecommendation> {
    const fees = await this.getCurrentGasFees();
    const networkCondition = await this.getNetworkConditions();

    const recommendations = {
      low: {
        fee: fees.slow,
        tier: 'slow' as const,
        estimatedTime: this.getEstimatedTime('slow', networkCondition),
        description: 'Economy rate - may take longer during network congestion'
      },
      medium: {
        fee: fees.standard,
        tier: 'standard' as const,
        estimatedTime: this.getEstimatedTime('standard', networkCondition),
        description: 'Standard rate - good balance of cost and speed'
      },
      high: {
        fee: fees.fast,
        tier: 'fast' as const,
        estimatedTime: this.getEstimatedTime('fast', networkCondition),
        description: 'Fast rate - priority processing'
      },
      urgent: {
        fee: fees.fastest,
        tier: 'fastest' as const,
        estimatedTime: this.getEstimatedTime('fastest', networkCondition),
        description: 'Urgent rate - highest priority'
      }
    };

    const selected = recommendations[urgency];
    
    return {
      recommended: selected.fee,
      tier: selected.tier,
      estimatedTime: selected.estimatedTime,
      description: selected.description
    };
  }

  /**
   * Get network conditions to adjust fee calculations
   */
  public async getNetworkConditions(): Promise<NetworkCondition> {
    // Check cache first
    if (this.networkConditionCache.condition && 
        (Date.now() - this.networkConditionCache.lastUpdated) < this.networkConditionCache.cacheTime) {
      return this.networkConditionCache.condition;
    }

    try {
      const apiUrl = this.getStacksApiUrl();
      
      // Get mempool info
      const mempoolResponse = await fetch(`${apiUrl}/extended/v1/tx/mempool/stats`);
      const blockResponse = await fetch(`${apiUrl}/extended/v1/block?limit=10`);

      let pendingTransactions = 0;
      let avgBlockTime = 600; // Default 10 minutes

      if (mempoolResponse.ok) {
        const mempoolData = await mempoolResponse.json() as { tx_count_total?: number };
        pendingTransactions = mempoolData.tx_count_total || 0;
      }

      if (blockResponse.ok) {
        const blockData = await blockResponse.json() as { results?: Array<{ burn_block_time_iso: string }> };
        if (blockData.results && blockData.results.length >= 2) {
          const blocks = blockData.results;
          const timeDiffs = [];
          
          for (let i = 0; i < blocks.length - 1; i++) {
            const currentTime = new Date(blocks[i].burn_block_time_iso).getTime();
            const nextTime = new Date(blocks[i + 1].burn_block_time_iso).getTime();
            timeDiffs.push(Math.abs(currentTime - nextTime) / 1000);
          }
          
          avgBlockTime = timeDiffs.reduce((sum, time) => sum + time, 0) / timeDiffs.length;
        }
      }

      // Determine congestion level
      let congestion: 'low' | 'medium' | 'high' | 'critical' = 'low';
      
      if (pendingTransactions > 1000) congestion = 'critical';
      else if (pendingTransactions > 500) congestion = 'high';
      else if (pendingTransactions > 100) congestion = 'medium';
      
      // Adjust based on block times
      if (avgBlockTime > 900) { // > 15 minutes
        congestion = congestion === 'low' ? 'medium' : 'high';
      }

      const condition: NetworkCondition = {
        congestion,
        pendingTransactions,
        avgBlockTime,
        lastUpdated: new Date()
      };

      // Cache the result
      this.networkConditionCache = {
        condition,
        lastUpdated: Date.now(),
        cacheTime: this.networkConditionCache.cacheTime
      };

      console.log(`📊 Network conditions updated:`, condition);
      return condition;

    } catch (error) {
      console.error('Error fetching network conditions:', error);
      
      // Fallback condition
      return {
        congestion: 'medium',
        pendingTransactions: 0,
        avgBlockTime: 600,
        lastUpdated: new Date()
      };
    }
  }

  /**
   * Calculate platform fee for withdrawal (separate from network fees)
   */
  public calculatePlatformFee(amount: number): number {
    const feeRate = parseFloat(process.env.PLATFORM_FEE_RATE || "0.01"); // 1% default
    const minFee = parseInt(process.env.MIN_PLATFORM_FEE || "1000"); // 1000 sats minimum
    const maxFee = parseInt(process.env.MAX_PLATFORM_FEE || "100000"); // 0.001 sBTC maximum

    const calculatedFee = Math.floor(amount * feeRate);
    return Math.max(minFee, Math.min(calculatedFee, maxFee));
  }

  /**
   * Calculate total withdrawal cost including all fees
   */
  public async calculateTotalWithdrawalCost(
    amount: number, 
    urgency: 'low' | 'medium' | 'high' | 'urgent' = 'medium'
  ): Promise<{
    amount: number;
    platformFee: number;
    networkFee: number;
    totalFees: number;
    totalCost: number;
    netAmount: number;
  }> {
    const platformFee = this.calculatePlatformFee(amount);
    const feeRecommendation = await this.getFeeRecommendation(urgency);
    const networkFee = feeRecommendation.recommended;

    const totalFees = platformFee + networkFee;
    const totalCost = amount + totalFees;
    const netAmount = amount; // Amount user receives

    return {
      amount,
      platformFee,
      networkFee,
      totalFees,
      totalCost,
      netAmount
    };
  }

  /**
   * Validate if amount is sufficient for withdrawal including fees
   */
  public async validateWithdrawalAmount(
    amount: number, 
    availableBalance: number,
    urgency: 'low' | 'medium' | 'high' | 'urgent' = 'medium'
  ): Promise<{
    valid: boolean;
    reason?: string;
    costs?: any;
  }> {
    if (amount <= 0) {
      return { valid: false, reason: 'Amount must be greater than zero' };
    }

    const costs = await this.calculateTotalWithdrawalCost(amount, urgency);

    if (costs.totalCost > availableBalance) {
      return {
        valid: false,
        reason: `Insufficient balance. Required: ${costs.totalCost} satoshis (${amount} + ${costs.totalFees} fees), Available: ${availableBalance} satoshis`,
        costs
      };
    }

    // Check minimum withdrawal amount
    const minWithdrawal = parseInt(process.env.MIN_WITHDRAWAL_AMOUNT || "10000"); // 0.0001 sBTC
    if (amount < minWithdrawal) {
      return {
        valid: false,
        reason: `Minimum withdrawal amount is ${minWithdrawal} satoshis`,
        costs
      };
    }

    return { valid: true, costs };
  }

  /**
   * Get fee multiplier based on network congestion
   */
  private getFeeMultiplier(congestion: string) {
    switch (congestion) {
      case 'critical':
        return { slow: 3, standard: 5, fast: 8, fastest: 12 };
      case 'high':
        return { slow: 2, standard: 3, fast: 5, fastest: 8 };
      case 'medium':
        return { slow: 1.5, standard: 2, fast: 3, fastest: 5 };
      default: // low
        return { slow: 1, standard: 1.5, fast: 2, fastest: 3 };
    }
  }

  /**
   * Get estimated confirmation time based on fee tier and network conditions
   */
  private getEstimatedTime(tier: string, networkCondition: NetworkCondition): string {
    const baseBlockTime = networkCondition.avgBlockTime;
    const congestionMultiplier = this.getCongestionMultiplier(networkCondition.congestion);

    let estimatedBlocks: number;
    switch (tier) {
      case 'fastest': estimatedBlocks = 1; break;
      case 'fast': estimatedBlocks = 2; break;
      case 'standard': estimatedBlocks = 3; break;
      default: estimatedBlocks = 5; break;
    }

    const estimatedTime = (estimatedBlocks * baseBlockTime * congestionMultiplier) / 60; // Convert to minutes

    if (estimatedTime < 5) return '~2-5 minutes';
    if (estimatedTime < 15) return '~5-15 minutes';
    if (estimatedTime < 30) return '~15-30 minutes';
    if (estimatedTime < 60) return '~30-60 minutes';
    return `~${Math.round(estimatedTime / 60)} hours`;
  }

  /**
   * Get congestion multiplier for time estimation
   */
  private getCongestionMultiplier(congestion: string): number {
    switch (congestion) {
      case 'critical': return 3;
      case 'high': return 2;
      case 'medium': return 1.5;
      default: return 1;
    }
  }

  /**
   * Get fallback fees when network is unavailable
   */
  private getFallbackFees(): GasFeeEstimate {
    console.log('⚠️ Using fallback gas fee estimates');
    return { ...this.BASE_FEES };
  }

  /**
   * Get Stacks API URL based on network
   */
  private getStacksApiUrl(): string {
    return config.stacksNetwork === "mainnet"
      ? "https://api.stacks.co"
      : "https://api.testnet.hiro.so";
  }

  /**
   * Clear fee cache (useful for testing or manual refresh)
   */
  public clearCache(): void {
    this.feeCache = {
      fees: null,
      lastUpdated: 0,
      cacheTime: this.feeCache.cacheTime
    };
    this.networkConditionCache = {
      condition: null,
      lastUpdated: 0,
      cacheTime: this.networkConditionCache.cacheTime
    };
    console.log('🗑️ Gas fee cache cleared');
  }

  /**
   * Get fee statistics for monitoring
   */
  public getFeeStats(): {
    cacheAge: number;
    networkConditionAge: number;
    lastFees: GasFeeEstimate | null;
    lastNetworkCondition: NetworkCondition | null;
  } {
    return {
      cacheAge: Date.now() - this.feeCache.lastUpdated,
      networkConditionAge: Date.now() - this.networkConditionCache.lastUpdated,
      lastFees: this.feeCache.fees,
      lastNetworkCondition: this.networkConditionCache.condition
    };
  }
}

export default GasFeeService;