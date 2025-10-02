import dotenv from "dotenv";
import { AppConfig } from "../types";

// Load environment variables
dotenv.config();

export const config: AppConfig = {
  port: parseInt(process.env.PORT || "3001", 10),
  nodeEnv: process.env.NODE_ENV || "development",
  databasePath: process.env.DATABASE_PATH || "./data/database.sqlite",
  stacksNetwork:
    (process.env.STACKS_NETWORK as "mainnet" | "testnet") || "testnet",
  stacksApiUrl: process.env.STACKS_API_URL || "https://api.testnet.hiro.so",
  apiSecretKey: process.env.API_SECRET_KEY || "your-secret-key-here",
  jwtSecret: process.env.JWT_SECRET || "your-jwt-secret-here",
  webhookSecret: process.env.WEBHOOK_SECRET || "your-webhook-secret-here",
  rateLimitWindowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || "900000", 10),
  rateLimitMaxRequests: parseInt(
    process.env.RATE_LIMIT_MAX_REQUESTS || "100",
    10
  ),
  backendBaseUrl: process.env.BACKEND_BASE_URL || "http://localhost:3001",
  frontendBaseUrl: process.env.FRONTEND_BASE_URL || "http://localhost:3002",
  sdkDefaultEndpoint: process.env.SDK_DEFAULT_ENDPOINT || "http://localhost:3001/api/v1",
};

// Validate required configuration
export const validateConfig = (): void => {
  const requiredFields = [
    "apiSecretKey",
    "jwtSecret",
    "webhookSecret",
  ] as const;

  for (const field of requiredFields) {
    if (
      !config[field] ||
      config[field].includes("your-") ||
      config[field].includes("-here")
    ) {
      console.warn(
        `Warning: ${field} is not properly configured. Please set ${field
          .toUpperCase()
          .replace(/([A-Z])/g, "_$1")} in your .env file`
      );
    }
  }

  if (config.nodeEnv === "production") {
    for (const field of requiredFields) {
      if (
        !config[field] ||
        config[field].includes("your-") ||
        config[field].includes("-here")
      ) {
        throw new Error(`${field} must be properly configured in production`);
      }
    }
  }
};

export default config;
