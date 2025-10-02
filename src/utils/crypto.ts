import bcrypt from "bcryptjs";
import { v4 as uuidv4 } from "uuid";
import crypto from "crypto";

// ID Generation
export const generateId = (prefix?: string): string => {
  const id = uuidv4().replace(/-/g, "");
  return prefix ? `${prefix}_${id}` : id;
};

export const generatePaymentId = (): string => generateId("pay");
export const generateMerchantId = (): string => generateId("mer");
export const generateTransactionId = (): string => generateId("txn");
export const generateWebhookId = (): string => generateId("wh");

// API Key Generation (Stripe-like format)
export const generateApiKey = (
  prefix: "sk_test" | "sk_live" = "sk_test"
): string => {
  const randomBytes = crypto.randomBytes(24).toString("hex");
  return `${prefix}_${randomBytes}`;
};

// Hashing
export const hashApiKey = async (apiKey: string): Promise<string> => {
  const saltRounds = 12;
  return bcrypt.hash(apiKey, saltRounds);
};

export const verifyApiKey = async (
  apiKey: string,
  hash: string
): Promise<boolean> => {
  return bcrypt.compare(apiKey, hash);
};

// Password hashing for merchant authentication
export const hashPassword = async (password: string): Promise<string> => {
  const saltRounds = 12;
  return bcrypt.hash(password, saltRounds);
};

export const verifyPassword = async (
  password: string,
  hash: string
): Promise<boolean> => {
  return bcrypt.compare(password, hash);
};

// Generate webhook secret
export const generateWebhookSecret = (): string => {
  return crypto.randomBytes(32).toString("hex");
};

// Payment address generation (simplified for demo - in production use proper derivation)
export const generatePaymentAddress = (paymentId: string): string => {
  // For demo purposes, generate a deterministic testnet address
  // In production, this should use proper Bitcoin address derivation
  const hash = crypto.createHash("sha256").update(paymentId).digest("hex");
  const addressSuffix = hash.substring(0, 32);
  return `tb1q${addressSuffix}`; // Testnet Bech32 format
};

// Signature verification for webhooks
export const verifyWebhookSignature = (
  payload: string,
  signature: string,
  secret: string
): boolean => {
  try {
    const expectedSignature = crypto
      .createHmac("sha256", secret)
      .update(payload)
      .digest("hex");

    // Remove 'sha256=' prefix if present
    const cleanSignature = signature.replace(/^sha256=/, "");

    return crypto.timingSafeEqual(
      Buffer.from(expectedSignature, "hex"),
      Buffer.from(cleanSignature, "hex")
    );
  } catch (error) {
    return false;
  }
};

// Generate webhook signature
export const generateWebhookSignature = (
  payload: string,
  secret: string
): string => {
  return crypto.createHmac("sha256", secret).update(payload).digest("hex");
};

// Validate amount (in satoshis)
export const validateAmount = (amount: number): boolean => {
  return (
    Number.isInteger(amount) && amount > 0 && amount <= 21000000 * 100000000
  ); // Max 21M BTC in sats
};

// Convert BTC to satoshis
export const btcToSats = (btc: number): number => {
  return Math.round(btc * 100000000);
};

// Convert satoshis to BTC
export const satsToBtc = (sats: number): number => {
  return sats / 100000000;
};

// Format amount for display
export const formatSats = (sats: number): string => {
  if (sats >= 100000000) {
    return `${satsToBtc(sats)} BTC`;
  }
  return `${sats.toLocaleString()} sats`;
};
