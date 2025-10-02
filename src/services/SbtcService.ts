import { StacksNetwork, STACKS_TESTNET, STACKS_MAINNET } from "@stacks/network";
import {
  makeContractCall,
  broadcastTransaction,
  AnchorMode,
  PostConditionMode,
  Cl,
  cvToJSON,
  cvToString,
  fetchCallReadOnlyFunction,
  ContractCallOptions,
} from "@stacks/transactions";
import { config } from "../utils/config";
import { StacksTransaction } from "../types";
import { formatSatoshis } from "../utils/formatting";

interface SbtcContractAddresses {
  token: string;
  deposit: string;
  withdrawal: string;
  registry: string;
}

interface SbtcTransferEvent {
  txid: string;
  amount: bigint;
  sender: string;
  recipient: string;
  memo?: string;
}

export class SbtcService {
  private network: StacksNetwork;
  private apiUrl: string;
  private contractAddresses: SbtcContractAddresses;

  constructor() {
    this.network =
      config.stacksNetwork === "mainnet" ? STACKS_MAINNET : STACKS_TESTNET;
    this.apiUrl = config.stacksApiUrl;

    // Real sBTC contract addresses based on research
    this.contractAddresses =
      config.stacksNetwork === "mainnet"
        ? {
            token: "SM3VDXK3WZZSA84XXFKAFAF15NNZX32CTSG82JFQ4.sbtc-token",
            deposit: "SM3VDXK3WZZSA84XXFKAFAF15NNZX32CTSG82JFQ4.sbtc-deposit",
            withdrawal:
              "SM3VDXK3WZZSA84XXFKAFAF15NNZX32CTSG82JFQ4.sbtc-withdrawal",
            registry: "SM3VDXK3WZZSA84XXFKAFAF15NNZX32CTSG82JFQ4.sbtc-registry",
          }
        : {
            // Testnet addresses - real sBTC contract on Stacks testnet
            token: "ST1F7QA2MDF17S807EPA36TSS8AMEFY4KA9TVGWXT.sbtc-token",
            deposit: "ST1F7QA2MDF17S807EPA36TSS8AMEFY4KA9TVGWXT.sbtc-deposit",
            withdrawal:
              "ST1F7QA2MDF17S807EPA36TSS8AMEFY4KA9TVGWXT.sbtc-withdrawal",
            registry: "ST1F7QA2MDF17S807EPA36TSS8AMEFY4KA9TVGWXT.sbtc-registry",
          };
  }

  // Get transaction details from Stacks API
  async getTransaction(txid: string, retries: number = 3): Promise<StacksTransaction | null> {
    for (let attempt = 1; attempt <= retries; attempt++) {
      try {
        // Create AbortController for timeout
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 10000); // 10 second timeout
        
        const response = await fetch(`${this.apiUrl}/extended/v1/tx/${txid}`, {
          signal: controller.signal
        });
        
        clearTimeout(timeoutId);

        if (!response.ok) {
          if (response.status === 404) {
            return null; // Transaction not found
          }
          if (response.status >= 500 && attempt < retries) {
            await new Promise(resolve => setTimeout(resolve, 1000 * attempt)); // exponential backoff
            continue;
          }
          throw new Error(`Failed to fetch transaction: ${response.status} ${response.statusText}`);
        }

        const txData = await response.json();
        return txData as StacksTransaction;
      } catch (error) {
        if (attempt === retries) {
          console.error(`Failed to fetch transaction ${txid}:`, error instanceof Error ? error.message : error);
          return null;
        }
        // Wait before retrying
        await new Promise(resolve => setTimeout(resolve, 1000 * attempt));
      }
    }
    return null;
  }

  // Monitor address for incoming transactions
  async getAddressTransactions(
    address: string,
    limit: number = 20,  // Reduced limit to avoid rate limits
    offset: number = 0
  ): Promise<StacksTransaction[]> {
    const maxRetries = 2;
    let delay = 2000; // Start with 2 second delay
    
    for (let attempt = 0; attempt < maxRetries; attempt++) {
      try {
        // Add delay to avoid rate limiting
        await new Promise(resolve => setTimeout(resolve, 500));
        
        const response = await fetch(
          `${this.apiUrl}/extended/v1/address/${address}/transactions?limit=${limit}&offset=${offset}`
        );

        if (response.status === 429) {
          if (attempt < maxRetries - 1) {
            console.log(`Rate limited, waiting ${delay}ms before retry`);
            await new Promise(resolve => setTimeout(resolve, delay));
            delay *= 2; // Exponential backoff
            continue;
          }
          return []; // Return empty array instead of throwing
        }

        if (!response.ok) {
          if (response.status === 404) {
            return [];
          }
          throw new Error(
            `Failed to fetch address transactions: ${response.statusText}`
          );
        }

        const data: any = await response.json();
        const transactions = data.results || [];
        
        // Filter for recent transactions only (last 24 hours) to avoid processing old ones
        const oneDayAgo = Date.now() - (24 * 60 * 60 * 1000);
        const recentTransactions = transactions.filter((tx: any) => {
          const txTime = tx.burn_block_time ? tx.burn_block_time * 1000 : Date.now();
          return txTime > oneDayAgo;
        });
        
        return recentTransactions;
      } catch (error) {
        if (attempt === maxRetries - 1) {
          console.error("Error fetching address transactions:", error);
          return [];
        }
        // Wait before retrying
        await new Promise(resolve => setTimeout(resolve, delay));
        delay *= 2;
      }
    }
    
    return [];
  }

  // Get current block height
  async getCurrentBlockHeight(): Promise<number> {
    try {
      const response = await fetch(`${this.apiUrl}/extended/v1/block?limit=1`);

      if (!response.ok) {
        throw new Error(
          `Failed to fetch current block: ${response.statusText}`
        );
      }

      const data: any = await response.json();
      return data.results?.[0]?.height || 0;
    } catch (error) {
      console.error("Error fetching current block height:", error);
      return 0;
    }
  }

  // Check if transaction is confirmed
  isTransactionConfirmed(
    transaction: StacksTransaction,
    requiredConfirmations: number = 1
  ): boolean {
    if (!transaction.block_height) {
      return false;
    }

    return transaction.tx_status === "success" && !!transaction.block_height;
  }

  // Get transaction confirmations
  async getTransactionConfirmations(txid: string): Promise<number> {
    try {
      const transaction = await this.getTransaction(txid);
      if (!transaction || !transaction.block_height) {
        return 0;
      }

      const currentHeight = await this.getCurrentBlockHeight();
      return Math.max(0, currentHeight - transaction.block_height + 1);
    } catch (error) {
      console.error("Error getting transaction confirmations:", error);
      return 0;
    }
  }

  // Validate sBTC address format
  isValidSbtcAddress(address: string): boolean {
    // Stacks addresses are typically 39-41 characters long 
    // ST/SP prefix + 38-40 base58check characters
    const mainnetPattern = /^SP[0-9A-HJKMNP-TV-Z]{38,40}$/;
    const testnetPattern = /^ST[0-9A-HJKMNP-TV-Z]{38,40}$/;

    if (config.stacksNetwork === "mainnet") {
      return mainnetPattern.test(address);
    } else {
      return testnetPattern.test(address);
    }
  }

  // Check sBTC balance for an address
  async getSbtcBalance(address: string): Promise<number> {
    try {
      const [contractAddr, contractName] =
        this.contractAddresses.token.split(".");

      const response = await fetch(
        `${this.apiUrl}/extended/v1/address/${address}/balances`
      );

      if (!response.ok) {
        throw new Error(`Failed to fetch balance: ${response.statusText}`);
      }

      const data: any = await response.json();
      const sbtcBalance =
        data.fungible_tokens?.[`${contractAddr}.${contractName}::sbtc`];
      return parseInt(sbtcBalance?.balance || "0", 10);
    } catch (error) {
      console.error("Error fetching sBTC balance:", error);
      return 0;
    }
  }

  // Get sBTC token metadata
  async getSbtcTokenInfo(): Promise<{
    name: string;
    symbol: string;
    decimals: number;
    totalSupply: string;
  }> {
    try {
      const [contractAddr, contractName] =
        this.contractAddresses.token.split(".");

      const response = await fetch(
        `${this.apiUrl}/extended/v1/tokens/ft/${contractAddr}.${contractName}`
      );

      if (response.ok) {
        const tokenData: any = await response.json();
        return {
          name: tokenData.name || "sBTC",
          symbol: tokenData.symbol || "sBTC",
          decimals: tokenData.decimals || 8,
          totalSupply: tokenData.total_supply || "0",
        };
      }

      return {
        name: "sBTC",
        symbol: "sBTC",
        decimals: 8,
        totalSupply: "0",
      };
    } catch (error) {
      console.error("Error fetching sBTC token info:", error);
      return {
        name: "sBTC",
        symbol: "sBTC",
        decimals: 8,
        totalSupply: "0",
      };
    }
  }

  // Enhanced sBTC transfer monitoring
  async checkForSbtcTransfer(
    toAddress: string,
    expectedAmount: number,
    fromBlock?: number
  ): Promise<{
    found: boolean;
    transaction?: StacksTransaction;
    amount?: number;
    transferEvent?: SbtcTransferEvent;
  }> {
    try {
      const transactions = await this.getAddressTransactions(toAddress);

      for (const tx of transactions) {
        if (fromBlock && tx.block_height && tx.block_height < fromBlock) {
          continue;
        }

        if (tx.tx_type === "contract_call" && tx.tx_status === "success") {
          const contractCall = tx as any;

          if (
            contractCall.contract_call?.contract_id ===
            this.contractAddresses.token
          ) {
            const events = await this.parseTransferEvents(tx.tx_id);
            const matchingEvent = events.find(
              (event) =>
                event.recipient === toAddress &&
                Number(event.amount) >= expectedAmount
            );

            if (matchingEvent) {
              return {
                found: true,
                transaction: tx,
                amount: Number(matchingEvent.amount),
                transferEvent: matchingEvent,
              };
            }
          }
        }
      }

      return { found: false };
    } catch (error) {
      console.error("Error checking for sBTC transfer:", error);
      return { found: false };
    }
  }

  // Parse transfer events from a transaction
  async parseTransferEvents(txid: string): Promise<SbtcTransferEvent[]> {
    try {
      const response = await fetch(
        `${this.apiUrl}/extended/v1/tx/${txid}/events`
      );

      if (!response.ok) {
        console.error(`Failed to fetch events for transaction ${txid}: ${response.statusText}`);
        return [];
      }

      const data: any = await response.json();
      const events: SbtcTransferEvent[] = [];

      for (const event of data.results || []) {
        if (event.event_type === "ft_transfer_event" && 
            event.ft_transfer?.asset_identifier === this.contractAddresses.token + "::sbtc") {
          // This is an sBTC transfer event
          const transfer = event.ft_transfer;
          events.push({
            txid: txid,
            amount: BigInt(transfer.amount),
            sender: transfer.sender || "",
            recipient: transfer.recipient || "",
            memo: transfer.memo || undefined,
          });
        } else if (
          event.event_type === "smart_contract_log" &&
          event.contract_log?.contract_id === this.contractAddresses.token
        ) {
          // Parse contract log for transfer events
          const logData = event.contract_log.value;
          if (logData && logData.repr) {
            try {
              // Parse Clarity tuple format for transfer logs
              if (logData.repr.includes('topic:') && logData.repr.includes('"transfer"')) {
                // Extract amount, sender, and recipient from the log
                const amountMatch = logData.repr.match(/amount:\s*u(\d+)/);
                const senderMatch = logData.repr.match(/sender:\s*'([^']+)/);
                const recipientMatch = logData.repr.match(/recipient:\s*'([^']+)/);
                
                if (amountMatch && senderMatch && recipientMatch) {
                  events.push({
                    txid: txid,
                    amount: BigInt(amountMatch[1]),
                    sender: senderMatch[1],
                    recipient: recipientMatch[1],
                    memo: undefined,
                  });
                }
              }
            } catch (parseError) {
              console.warn(`Could not parse contract log for ${txid}:`, parseError);
            }
          }
        }
      }

      return events;
    } catch (error) {
      console.error("Error parsing transfer events:", error);
      return [];
    }
  }

  // Check deposit status
  async checkDepositStatus(depositTxid: string): Promise<{
    status: "pending" | "confirmed" | "failed" | "not_found";
    amount?: number;
    recipient?: string;
    confirmations?: number;
  }> {
    try {
      const tx = await this.getTransaction(depositTxid);
      if (!tx) {
        return { status: "not_found" };
      }

      if (tx.tx_status === "pending") {
        return { status: "pending" };
      } else if (
        tx.tx_status === "abort_by_response" ||
        tx.tx_status === "abort_by_post_condition"
      ) {
        return { status: "failed" };
      } else if (tx.tx_status === "success") {
        const confirmations = await this.getTransactionConfirmations(
          depositTxid
        );
        return {
          status: "confirmed",
          confirmations,
        };
      }

      return { status: "failed" };
    } catch (error) {
      console.error("Error checking deposit status:", error);
      return { status: "not_found" };
    }
  }

  // Get sBTC contract addresses
  getContractAddresses(): SbtcContractAddresses {
    return { ...this.contractAddresses };
  }

  // Get sBTC contract address (backward compatibility)
  getSbtcContractAddress(): string {
    return this.contractAddresses.token;
  }

  // Check for incoming transactions to a specific address
  async checkIncomingTransactions(address: string, minimumAmount?: number): Promise<{
    found: boolean;
    transaction?: StacksTransaction;
    amount?: number;
  }> {
    try {
      // PRIORITIZED APPROACH: Check sBTC contract transactions first (more reliable and efficient)
      const sbtcContractTransactions = await this.getSbtcContractTransactions(15);
      
      // Check contract transactions first
      for (const tx of sbtcContractTransactions) {
        if (!tx) continue;
        
        const result = await this.checkTransactionForTransfer(tx, address, minimumAmount);
        if (result.found) {
          return result;
        }
      }
      
      // FALLBACK: Only check address transactions if contract check didn't find anything
      const addressTransactions = await this.getAddressTransactions(address, 10);
      
      // Check address transactions
      for (const tx of addressTransactions) {
        if (!tx) continue;
        
        const result = await this.checkTransactionForTransfer(tx, address, minimumAmount);
        if (result.found) {
          return result;
        }
      }
      
      return { found: false };
    } catch (error) {
      console.error(`Error checking incoming transactions for ${address}:`, error);
      return { found: false };
    }
  }
  
  // Helper method to check a single transaction for transfers
  private async checkTransactionForTransfer(
    tx: StacksTransaction, 
    address: string, 
    minimumAmount?: number
  ): Promise<{
    found: boolean;
    transaction?: StacksTransaction;
    amount?: number;
  }> {
    try {
      // Add delay to avoid rate limiting
      await new Promise(resolve => setTimeout(resolve, 300));
      
      // Fetch transaction events directly
      const response = await fetch(`${this.apiUrl}/extended/v1/tx/${tx.tx_id}`);
      if (response.status === 429) {
        // Skip this transaction if rate limited
        return { found: false };
      }
      
      if (response.ok) {
        const txData: any = await response.json();
        
        // Look for fungible token transfer events
        if (txData.events && Array.isArray(txData.events)) {
          for (const event of txData.events) {
            if (event.event_type === "fungible_token_asset" && 
                event.asset?.asset_event_type === "transfer" &&
                event.asset?.asset_id?.includes("sbtc-token") &&
                event.asset?.recipient === address) {
              
              const transferAmount = parseInt(event.asset.amount, 10);
              
              // Check if received amount meets minimum expected amount (>=)
              if (minimumAmount && transferAmount < minimumAmount) {
                console.log(`Found sBTC transfer but amount too low: ${formatSatoshis(transferAmount)} < ${formatSatoshis(minimumAmount)} expected (tx: ${tx.tx_id})`);
                continue;
              }
              
              // Log overpayment info if applicable
              if (minimumAmount && transferAmount > minimumAmount) {
                const overpayment = transferAmount - minimumAmount;
                console.log(`Found sBTC overpayment: ${formatSatoshis(transferAmount)} (expected ${formatSatoshis(minimumAmount)}, overpaid by ${formatSatoshis(overpayment)}) (tx: ${tx.tx_id})`);
              }
              
              console.log(`Found sBTC transfer: ${formatSatoshis(transferAmount)} to ${address} (tx: ${tx.tx_id})`);
              
              return {
                found: true,
                transaction: tx,
                amount: transferAmount
              };
            }
          }
        }
      }
    } catch (error) {
      console.error(`Failed to fetch events for transaction ${tx.tx_id}:`, error instanceof Error ? error.message : error);
    }
    
    return { found: false };
  }

  // Get sBTC contract transactions (more reliable than address transactions)
  async getSbtcContractTransactions(limit: number = 15): Promise<StacksTransaction[]> {
    const maxRetries = 2;
    let delay = 3000; // Start with 3 second delay
    
    for (let attempt = 0; attempt < maxRetries; attempt++) {
      try {
        // Add delay to avoid rate limiting
        await new Promise(resolve => setTimeout(resolve, 800));
        
        // Query the contract directly, not just the address
        const response = await fetch(
          `${this.apiUrl}/extended/v1/address/${this.contractAddresses.token}/transactions?limit=${limit}`
        );

        if (response.status === 429) {
          if (attempt < maxRetries - 1) {
            console.log(`Contract transactions rate limited, waiting ${delay}ms`);
            await new Promise(resolve => setTimeout(resolve, delay));
            delay *= 2;
            continue;
          }
          return []; // Return empty array instead of throwing
        }

        if (!response.ok) {
          if (response.status === 404) {
            return [];
          }
          throw new Error(
            `Failed to fetch sBTC contract transactions: ${response.statusText}`
          );
        }

        const data: any = await response.json();
        const transactions = data.results || [];
        
        // Filter for recent transactions only (last 24 hours) and only transfer calls
        const oneDayAgo = Date.now() - (24 * 60 * 60 * 1000);
        const recentTransfers = transactions.filter((tx: any) => {
          const txTime = tx.burn_block_time ? tx.burn_block_time * 1000 : Date.now();
          const isRecent = txTime > oneDayAgo;
          const isTransferCall = tx.tx_type === "contract_call" && 
                                tx.contract_call?.function_name === "transfer";
          return isRecent && isTransferCall;
        });
        
        return recentTransfers;
      } catch (error) {
        if (attempt === maxRetries - 1) {
          console.error("Error fetching sBTC contract transactions:", error);
          return [];
        }
        // Wait before retrying
        await new Promise(resolve => setTimeout(resolve, delay));
        delay *= 2;
      }
    }
    
    return [];
  }

  // Get network info
  getNetworkInfo(): {
    name: string;
    isTestnet: boolean;
    apiUrl: string;
  } {
    return {
      name: config.stacksNetwork,
      isTestnet: config.stacksNetwork === "testnet",
      apiUrl: this.apiUrl,
    };
  }
}
