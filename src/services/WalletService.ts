import * as bitcoin from "bitcoinjs-lib";
import { BIP32Factory, BIP32Interface } from "bip32";
import * as ecc from "tiny-secp256k1";
import * as bip39 from "bip39";
import * as crypto from "crypto";
import { config } from "../utils/config";
import { 
  getAddressFromPrivateKey,
  makeContractCall,
  broadcastTransaction,
  AnchorMode,
  PostConditionMode,
  // createAssetInfo, // Not available in current Stacks version
  // makeStandardFungiblePostCondition, // Not available in current Stacks version
  FungibleConditionCode,
  uintCV,
  stringAsciiCV,
  someCV,
  noneCV
} from "@stacks/transactions";
import { 
  STACKS_TESTNET,
  STACKS_MAINNET 
} from "@stacks/network";

// Initialize BIP32 with secp256k1
const bip32 = BIP32Factory(ecc);

export interface PaymentAddressData {
  address: string; // Stacks address for sBTC
  privateKey: string;
  publicKey: string;
  derivationPath: string;
  index: number;
  bitcoinAddress?: string; // Optional Bitcoin address for reference
}

export interface WalletSweepResult {
  txid: string;
  amountSwept: number;
  fees: number;
}

export interface TransferResult {
  txid: string;
  broadcastResult: any;
  fee: number;
}

export interface FeeEstimate {
  low: number;
  medium: number;
  high: number;
}

export interface WithdrawalFees {
  networkFee: number;
  platformFee: number;
  totalFees: number;
  netAmount: number;
}

export class WalletService {
  private static instance: WalletService;
  private masterSeed: Buffer;
  private hdRoot: BIP32Interface;
  private network: bitcoin.Network;
  private stacksNetwork: any;

  private constructor() {
    // Use testnet for development
    this.network =
      config.stacksNetwork === "mainnet"
        ? bitcoin.networks.bitcoin
        : bitcoin.networks.testnet;

    // Initialize Stacks network
    this.stacksNetwork = 
      config.stacksNetwork === "mainnet"
        ? STACKS_MAINNET
        : STACKS_TESTNET;

    // Initialize master seed from environment or generate one
    this.masterSeed = this.getMasterSeed();
    this.hdRoot = this.initializeHDWallet();

    console.log(`✅ HD Wallet initialized for Stacks ${config.stacksNetwork}`);
  }

  public static getInstance(): WalletService {
    if (!WalletService.instance) {
      WalletService.instance = new WalletService();
    }
    return WalletService.instance;
  }

  /**
   * Get or generate master seed for HD wallet
   */
  private getMasterSeed(): Buffer {
    const envSeed = process.env.WALLET_MASTER_SEED;

    if (envSeed) {
      console.log("🔑 Using master seed from environment");
      return Buffer.from(envSeed, "hex");
    }

    // Generate new seed for development
    console.log("🔑 Generating new master seed for development");
    const newSeed = crypto.randomBytes(32);

    // Log the seed for development (NEVER do this in production)
    if (config.stacksNetwork === "testnet") {
      console.log(
        `⚠️  DEVELOPMENT ONLY - Master seed: ${newSeed.toString("hex")}`
      );
      console.log(
        "⚠️  Save this seed to WALLET_MASTER_SEED environment variable"
      );
    }

    return newSeed;
  }

  /**
   * Initialize HD wallet from master seed
   */
  private initializeHDWallet(): BIP32Interface {
    try {
      // Create HD root from seed
      const hdRoot = bip32.fromSeed(this.masterSeed, this.network);

      if (!hdRoot) {
        throw new Error("Failed to create HD root from seed");
      }

      return hdRoot;
    } catch (error) {
      console.error("Error initializing HD wallet:", error);
      throw new Error("Failed to initialize HD wallet");
    }
  }

  /**
   * Convert payment ID to deterministic index
   */
  private paymentIdToIndex(paymentId: string): number {
    // Create deterministic but unpredictable index from payment ID
    const hash = crypto.createHash("sha256").update(paymentId).digest();
    // Use first 4 bytes as index (supports 4B+ unique payments)
    const index = hash.readUInt32BE(0);

    // Ensure positive number within reasonable range
    return Math.abs(index) % 2147483647; // Max 31-bit positive integer
  }

  /**
   * Generate unique payment address for a payment ID (Stacks address for sBTC)
   */
  public async generatePaymentAddress(
    paymentId: string
  ): Promise<PaymentAddressData> {
    try {
      // Create deterministic index from payment ID
      const paymentIndex = this.paymentIdToIndex(paymentId);

      // HD derivation path: m/44'/5757'/0'/0/{paymentIndex}
      // 44' = BIP44 standard
      // 5757' = Stacks coin type (registered coin type)
      // 0' = Account 0
      // 0 = External chain (receiving addresses)
      // paymentIndex = Unique per payment
      const derivationPath = `m/44'/5757'/0'/0/${paymentIndex}`;

      // Derive child key for this specific payment
      const childNode = this.hdRoot.derivePath(derivationPath);

      if (!childNode.privateKey || !childNode.publicKey) {
        throw new Error("Failed to derive private/public key pair");
      }

      const privateKeyHex = Buffer.from(childNode.privateKey!).toString("hex");
      const publicKeyHex = Buffer.from(childNode.publicKey).toString("hex");

      // Generate Stacks address from private key
      const networkType = config.stacksNetwork === "mainnet" ? "mainnet" : "testnet";
      
      const stacksAddress = getAddressFromPrivateKey(
        privateKeyHex,
        networkType
      );

      // Also generate Bitcoin address for reference (in case needed for sBTC bridging)
      const bitcoinPayment = bitcoin.payments.p2wpkh({
        pubkey: Buffer.from(childNode.publicKey),
        network: this.network,
      });

      const result: PaymentAddressData = {
        address: stacksAddress, // Primary Stacks address for sBTC
        privateKey: privateKeyHex,
        publicKey: publicKeyHex,
        derivationPath,
        index: paymentIndex,
        bitcoinAddress: bitcoinPayment.address, // Reference Bitcoin address
      };

      console.log(
        `✅ Generated Stacks address ${result.address} for payment ${paymentId} (index: ${paymentIndex})`
      );
      console.log(
        `🔗 Bitcoin reference address: ${result.bitcoinAddress}`
      );

      return result;
    } catch (error) {
      console.error("Error generating payment address:", error);
      throw new Error(
        `Failed to generate payment address: ${
          error instanceof Error ? error.message : "Unknown error"
        }`
      );
    }
  }

  /**
   * Get sBTC balance for a Stacks address
   */
  public async getAddressBalance(address: string): Promise<number> {
    try {
      // Check if it's a Stacks address
      if (address.startsWith('ST') || address.startsWith('SP')) {
        // Use Stacks API to get sBTC balance
        const apiUrl = config.stacksNetwork === "mainnet" 
          ? "https://api.stacks.co"
          : "https://api.testnet.hiro.so";
        
        // Query sBTC token balance for the address
        // The sBTC contract address varies by network
        const sbtcContract = config.stacksNetwork === "mainnet"
          ? "SP3DX3H4FEYZJZ586MFBS25ZW3HZDMEW92260R2PR.Wrapped-Bitcoin" // Mainnet sBTC contract (example)
          : "ST1PQHQKV0RJXZFY1DGX8MNSNYVE3VGZJSRTPGZGM.sbtc-token"; // Testnet sBTC contract (example)

        const response = await fetch(
          `${apiUrl}/extended/v1/address/${address}/balances`
        );

        if (response.ok) {
          const data: any = await response.json();
          // Look for sBTC token balance in fungible tokens
          const sbtcBalance = data.fungible_tokens?.[sbtcContract]?.balance || "0";
          return parseInt(sbtcBalance, 10);
        }
      }

      // Fallback to 0 for now
      console.log(`⚠️  sBTC balance check not fully implemented for ${address}`);
      return 0;
    } catch (error) {
      console.error("Error getting sBTC balance:", error);
      return 0;
    }
  }

  /**
   * Sweep funds from payment address to merchant's main wallet
   */
  public async sweepPaymentFunds(
    paymentId: string,
    merchantAddress: string
  ): Promise<WalletSweepResult> {
    try {
      // Get payment address details
      const paymentWallet = await this.generatePaymentAddress(paymentId);

      // Check balance on payment address
      const balance = await this.getAddressBalance(paymentWallet.address);

      if (balance <= 0) {
        throw new Error("No funds to sweep");
      }

      // For now, this is a placeholder implementation
      // In a real implementation, we would:
      // 1. Create a Bitcoin transaction
      // 2. Add inputs from the payment address
      // 3. Add output to merchant address
      // 4. Sign with the payment address private key
      // 5. Broadcast the transaction

      console.log(
        `💰 Would sweep ${balance} satoshis from ${paymentWallet.address} to ${merchantAddress}`
      );

      // Simulated transaction ID for now
      const simulatedTxid = crypto.randomBytes(32).toString("hex");

      return {
        txid: simulatedTxid,
        amountSwept: balance,
        fees: 1000, // Estimated 1000 sats fee
      };
    } catch (error) {
      console.error("Error sweeping payment funds:", error);
      throw new Error(
        `Failed to sweep funds: ${
          error instanceof Error ? error.message : "Unknown error"
        }`
      );
    }
  }

  /**
   * Validate Stacks address format
   */
  public isValidStacksAddress(address: string): boolean {
    try {
      // Basic Stacks address validation
      const isMainnet = address.startsWith('SP');
      const isTestnet = address.startsWith('ST');
      const hasValidLength = address.length >= 40 && address.length <= 50;
      
      return (isMainnet || isTestnet) && hasValidLength;
    } catch {
      return false;
    }
  }

  /**
   * Validate Bitcoin address format (for reference)
   */
  public isValidBitcoinAddress(address: string): boolean {
    try {
      bitcoin.address.toOutputScript(address, this.network);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Get wallet network information
   */
  public getNetworkInfo(): {
    name: string;
    isTestnet: boolean;
    stacksAddressPrefix: string;
    bitcoinAddressPrefix: string;
  } {
    const isTestnet = this.network === bitcoin.networks.testnet;
    return {
      name: isTestnet ? "testnet" : "mainnet",
      isTestnet,
      stacksAddressPrefix: isTestnet ? "ST" : "SP",
      bitcoinAddressPrefix: isTestnet ? "tb1" : "bc1",
    };
  }

  /**
   * Recover all payment addresses for a merchant (for backup/recovery)
   */
  public async recoverPaymentAddresses(
    paymentIds: string[]
  ): Promise<PaymentAddressData[]> {
    const addresses: PaymentAddressData[] = [];

    for (const paymentId of paymentIds) {
      try {
        const addressData = await this.generatePaymentAddress(paymentId);
        addresses.push(addressData);
      } catch (error) {
        console.error(
          `Failed to recover address for payment ${paymentId}:`,
          error
        );
      }
    }

    return addresses;
  }

  /**
   * Validate master seed and HD wallet integrity
   */
  public validateWalletIntegrity(): boolean {
    try {
      // Test derivation of a known path
      const testPath = "m/44'/1'/0'/0/0";
      const testChild = this.hdRoot.derivePath(testPath);

      return !!(testChild.privateKey && testChild.publicKey);
    } catch {
      return false;
    }
  }

  /**
   * Get wallet statistics
   */
  public getWalletStats(): {
    networkName: string;
    isTestnet: boolean;
    walletIntegrity: boolean;
    supportedDerivations: string[];
    stacksNetwork: string;
  } {
    return {
      networkName: this.getNetworkInfo().name,
      isTestnet: this.getNetworkInfo().isTestnet,
      walletIntegrity: this.validateWalletIntegrity(),
      supportedDerivations: ["BIP44 for Stacks (m/44'/5757')", "sBTC Address Generation"],
      stacksNetwork: config.stacksNetwork,
    };
  }

  /**
   * Transfer sBTC tokens using custodial wallet
   */
  public async transferSBTC(
    fromPrivateKey: string,
    toAddress: string,
    amount: number,
    memo?: string
  ): Promise<TransferResult> {
    try {
      // sBTC contract details (these would be configurable)
      const sbtcContract = config.stacksNetwork === "mainnet"
        ? "SP3DX3H4FEYZJZ586MFBS25ZW3HZDMEW92260R2PR.Wrapped-Bitcoin" // Example mainnet sBTC
        : "ST1PQHQKV0RJXZFY1DGX8MNSNYVE3VGZJSRTPGZGM.sbtc-token"; // Example testnet sBTC

      const [contractAddress, contractName] = sbtcContract.split('.');

      // Get current nonce for the sender
      const senderAddress = getAddressFromPrivateKey(
        fromPrivateKey, 
        config.stacksNetwork === "mainnet" ? "mainnet" : "testnet"
      );

      const accountUrl = `${this.getStacksApiUrl()}/extended/v1/address/${senderAddress}/nonces`;
      const nonceResponse = await fetch(accountUrl);
      const nonceData = await nonceResponse.json();
      const nonce = (nonceData as any)?.possible_next_nonce || 0;

      // Estimate fees
      const estimatedFee = await this.estimateTransferFee(amount);

      // Note: Post conditions commented out due to Stacks library version compatibility
      // TODO: Add post conditions when Stacks library is updated
      // const assetInfo = createAssetInfo(contractAddress, contractName, "sbtc");
      // const postCondition = makeStandardFungiblePostCondition(
      //   senderAddress,
      //   FungibleConditionCode.Equal,
      //   amount,
      //   assetInfo
      // );

      // Create transfer transaction
      const txOptions = {
        contractAddress,
        contractName,
        functionName: "transfer",
        functionArgs: [
          uintCV(amount),
          stringAsciiCV(senderAddress),
          stringAsciiCV(toAddress),
          memo ? someCV(stringAsciiCV(memo)) : noneCV()
        ],
        senderKey: fromPrivateKey,
        network: this.stacksNetwork,
        anchorMode: AnchorMode.Any,
        postConditionMode: PostConditionMode.Allow, // Allow mode for now
        // postConditions: [postCondition], // Commented out due to library compatibility
        fee: estimatedFee,
        nonce
      };

      const transaction = await makeContractCall(txOptions);

      // Broadcast transaction
      const broadcastResult = await broadcastTransaction({ 
        transaction
      });

      if ('error' in broadcastResult) {
        throw new Error(`Transaction broadcast failed: ${broadcastResult.error}`);
      }

      console.log(`✅ sBTC transfer broadcasted: ${broadcastResult.txid}`);
      
      return {
        txid: broadcastResult.txid,
        broadcastResult,
        fee: estimatedFee
      };
    } catch (error) {
      console.error("Error transferring sBTC:", error);
      throw new Error(
        `Failed to transfer sBTC: ${error instanceof Error ? error.message : "Unknown error"}`
      );
    }
  }

  /**
   * Estimate transfer fee based on current network conditions
   */
  public async estimateTransferFee(amount: number): Promise<number> {
    try {
      const feeUrl = `${this.getStacksApiUrl()}/extended/v1/fee_rate`;
      const response = await fetch(feeUrl);
      
      if (response.ok) {
        const feeData = await response.json();
        // Base fee for contract call + some buffer for sBTC transfer
        const baseFee = parseInt((feeData as any)?.fee_rate || "1000");
        return Math.max(baseFee * 2, 10000); // Minimum 10k microSTX (0.01 STX)
      }
      
      // Fallback fee if API unavailable
      return 50000; // 0.05 STX
    } catch (error) {
      console.error("Error estimating fee:", error);
      return 50000; // Fallback to 0.05 STX
    }
  }

  /**
   * Get current gas fees from network
   */
  public async getCurrentGasFees(): Promise<FeeEstimate> {
    try {
      const feeUrl = `${this.getStacksApiUrl()}/extended/v1/fee_rate`;
      const response = await fetch(feeUrl);
      
      if (response.ok) {
        const feeData = await response.json();
        const baseFee = parseInt((feeData as any)?.fee_rate || "1000");
        
        return {
          low: baseFee,
          medium: baseFee * 2,
          high: baseFee * 3
        };
      }
      
      // Fallback fees
      return {
        low: 10000,   // 0.01 STX
        medium: 25000, // 0.025 STX
        high: 50000    // 0.05 STX
      };
    } catch (error) {
      console.error("Error getting current gas fees:", error);
      return {
        low: 10000,
        medium: 25000,
        high: 50000
      };
    }
  }

  /**
   * Calculate withdrawal fees including platform and network fees
   */
  public async calculateWithdrawalFees(amount: number): Promise<WithdrawalFees> {
    try {
      // Get current network fees
      const gasFees = await this.getCurrentGasFees();
      const networkFee = gasFees.medium; // Use medium priority by default
      
      // Platform fee (configurable, e.g., 1%)
      const platformFeeRate = parseFloat(process.env.PLATFORM_FEE_RATE || "0.01");
      const platformFee = Math.floor(amount * platformFeeRate);
      
      const totalFees = networkFee + platformFee;
      const netAmount = amount - totalFees;
      
      return {
        networkFee,
        platformFee,
        totalFees,
        netAmount: Math.max(0, netAmount)
      };
    } catch (error) {
      console.error("Error calculating withdrawal fees:", error);
      throw new Error("Failed to calculate withdrawal fees");
    }
  }

  /**
   * Check if merchant has sufficient balance for withdrawal including fees
   */
  public async validateWithdrawalAmount(merchantBalance: number, withdrawalAmount: number): Promise<{
    valid: boolean;
    reason?: string;
    fees?: WithdrawalFees;
  }> {
    try {
      const fees = await this.calculateWithdrawalFees(withdrawalAmount);
      
      if (merchantBalance < withdrawalAmount + fees.totalFees) {
        return {
          valid: false,
          reason: `Insufficient balance. Required: ${withdrawalAmount + fees.totalFees} satoshis (including fees), Available: ${merchantBalance} satoshis`,
          fees
        };
      }
      
      if (withdrawalAmount <= 0) {
        return {
          valid: false,
          reason: "Withdrawal amount must be greater than zero"
        };
      }
      
      // Minimum withdrawal amount (configurable)
      const minWithdrawal = parseInt(process.env.MIN_WITHDRAWAL_AMOUNT || "100000"); // 0.001 sBTC default
      if (withdrawalAmount < minWithdrawal) {
        return {
          valid: false,
          reason: `Minimum withdrawal amount is ${minWithdrawal} satoshis`
        };
      }
      
      return {
        valid: true,
        fees
      };
    } catch (error) {
      return {
        valid: false,
        reason: "Failed to validate withdrawal amount"
      };
    }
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
   * Check transaction status on Stacks blockchain
   */
  public async checkTransactionStatus(txid: string): Promise<{
    confirmed: boolean;
    confirmations: number;
    failed: boolean;
    failureReason?: string;
    blockHeight?: number;
    fee?: number;
  }> {
    try {
      const txUrl = `${this.getStacksApiUrl()}/extended/v1/tx/${txid}`;
      const response = await fetch(txUrl);
      
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
      
      const txData = await response.json();
      
      const txInfo = txData as any;
      const confirmed = txInfo?.tx_status === 'success';
      const failed = txInfo?.tx_status === 'abort_by_response' || txInfo?.tx_status === 'abort_by_post_condition';
      
      // Get current block height for confirmation count
      const blockUrl = `${this.getStacksApiUrl()}/extended/v1/block`;
      const blockResponse = await fetch(blockUrl);
      const blockData = await blockResponse.json();
      const blockInfo = blockData as any;
      const currentHeight = blockInfo?.results?.[0]?.height || 0;
      
      const confirmations = txInfo?.block_height ? currentHeight - txInfo.block_height + 1 : 0;
      
      return {
        confirmed,
        confirmations: Math.max(0, confirmations),
        failed,
        failureReason: failed ? txInfo?.tx_result?.repr || "Transaction failed" : undefined,
        blockHeight: txInfo?.block_height,
        fee: parseInt(txInfo?.fee_rate || "0")
      };
    } catch (error) {
      console.error(`Error checking transaction status for ${txid}:`, error);
      return {
        confirmed: false,
        confirmations: 0,
        failed: false
      };
    }
  }
}

export default WalletService;
