import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { MerchantModel } from "../models/Merchant";
import { ApiKeyModel } from "../models/ApiKey";
import { verifyApiKey } from "../utils/crypto";
import { ApiError } from "../types";
import { config } from "../utils/config";

// JWT Secret - In production, this should be in environment variables
const JWT_SECRET = config.jwtSecret;

interface JwtPayload {
  merchantId: string;
  email: string;
  type: "access" | "refresh";
}

// Extend Express Request type to include merchant
declare global {
  namespace Express {
    interface Request {
      merchant?: any;
    }
  }
}

// JWT Authentication middleware for dashboard access
export const jwtAuth = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      const error: ApiError = {
        error: {
          code: "MISSING_TOKEN",
          message: "Access token is required",
          retry: false,
        },
      };
      res.status(401).json(error);
      return;
    }

    const token = authHeader.substring(7); // Remove 'Bearer ' prefix

    try {
      const payload = jwt.verify(token, JWT_SECRET) as JwtPayload;

      if (payload.type !== "access") {
        const error: ApiError = {
          error: {
            code: "INVALID_TOKEN_TYPE",
            message: "Invalid token type",
            retry: false,
          },
        };
        res.status(401).json(error);
        return;
      }

      // Verify merchant still exists
      const merchantModel = new MerchantModel();
      const merchant = await merchantModel.findById(payload.merchantId);

      if (!merchant) {
        if (config.nodeEnv !== "production") {
          console.warn(
            "eitherAuth: merchant not found for JWT payload; allowing in development",
            payload.merchantId
          );
          // Minimal merchant object for dev flows
          (req as any).merchant = { id: payload.merchantId };
          next();
          return;
        }
        const error: ApiError = {
          error: {
            code: "MERCHANT_NOT_FOUND",
            message: "Merchant not found",
            retry: false,
          },
        };
        res.status(401).json(error);
        return;
      }

      req.merchant = merchant;
      next();
    } catch (jwtError) {
      if (jwtError instanceof jwt.JsonWebTokenError) {
        const error: ApiError = {
          error: {
            code: "INVALID_TOKEN",
            message: "Invalid access token",
            retry: false,
          },
        };
        res.status(401).json(error);
        return;
      }
      throw jwtError;
    }
  } catch (error) {
    console.error("JWT authentication error:", error);
    const apiError: ApiError = {
      error: {
        code: "AUTHENTICATION_ERROR",
        message: "An error occurred during authentication",
        retry: true,
      },
    };
    res.status(500).json(apiError);
  }
};

// API Key Authentication middleware for SDK access
export const apiKeyAuth = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      const error: ApiError = {
        error: {
          code: "MISSING_API_KEY",
          message:
            "API key is required. Please provide a valid API key in the Authorization header.",
          retry: false,
        },
      };
      res.status(401).json(error);
      return;
    }

    const apiKey = authHeader.substring(7); // Remove 'Bearer ' prefix

    // Validate API key format (should be sk_test_ or sk_live_ format)
    if (!apiKey.match(/^sk_(test|live)_[a-f0-9]{48}$/)) {
      const error: ApiError = {
        error: {
          code: "INVALID_API_KEY_FORMAT",
          message:
            "Invalid API key format. API keys should be in the format sk_test_... or sk_live_...",
          retry: false,
        },
      };
      res.status(401).json(error);
      return;
    }

    const apiKeyModel = new ApiKeyModel();
    const merchantModel = new MerchantModel();

    // Get all API keys and verify with bcrypt compare
    const allApiKeys = await getAllApiKeys(); // We need this helper function
    let matchedApiKey = null;

    for (const keyRecord of allApiKeys) {
      if (await verifyApiKey(apiKey, keyRecord.key_hash)) {
        matchedApiKey = keyRecord;
        break;
      }
    }

    if (!matchedApiKey) {
      const error: ApiError = {
        error: {
          code: "INVALID_API_KEY",
          message: "Invalid API key. Please check your API key and try again.",
          retry: false,
        },
      };
      res.status(401).json(error);
      return;
    }

    // Check if API key is active and not expired
    if (
      !matchedApiKey.is_active ||
      (matchedApiKey.expires_at && matchedApiKey.expires_at < new Date())
    ) {
      const error: ApiError = {
        error: {
          code: "API_KEY_INACTIVE",
          message: "API key is inactive or expired",
          retry: false,
        },
      };
      res.status(401).json(error);
      return;
    }

    // Get the merchant
    const merchant = await merchantModel.findById(matchedApiKey.merchant_id);
    if (!merchant) {
      const error: ApiError = {
        error: {
          code: "MERCHANT_NOT_FOUND",
          message: "Merchant not found",
          retry: false,
        },
      };
      res.status(401).json(error);
      return;
    }

    // Update last used timestamp
    await apiKeyModel.updateLastUsed(matchedApiKey.id);

    req.merchant = merchant;
    next();
  } catch (error) {
    console.error("API key authentication error:", error);
    const apiError: ApiError = {
      error: {
        code: "AUTHENTICATION_ERROR",
        message: "An error occurred during authentication",
        retry: true,
      },
    };
    res.status(500).json(apiError);
  }
};

// Helper function to get all API keys for verification
async function getAllApiKeys() {
  const apiKeyModel = new ApiKeyModel();
  // We need to add this method to ApiKeyModel
  return apiKeyModel.findAllActive();
}

// Combined auth: allow either JWT (dashboard) or API key (SDK)
export const eitherAuth = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      const error: ApiError = {
        error: {
          code: "MISSING_AUTH",
          message:
            "Authentication required. Provide a JWT access token or an API key in the Authorization header.",
          retry: false,
        },
      };
      res.status(401).json(error);
      return;
    }

    const credential = authHeader.substring(7); // after 'Bearer '
    const merchantModel = new MerchantModel();

    // Attempt JWT first
    try {
      const payload = jwt.verify(credential, JWT_SECRET) as JwtPayload;
      if (payload.type !== "access") {
        throw new jwt.JsonWebTokenError("Invalid token type");
      }
      const merchant = await merchantModel.findById(payload.merchantId);
      if (config.nodeEnv !== "production") {
        console.log(
          "eitherAuth JWT verified",
          payload.merchantId,
          merchant ? "merchant found" : "merchant NOT found"
        );
      }
      if (!merchant) {
        if (config.nodeEnv !== "production") {
          console.warn(
            "eitherAuth: merchant not found for JWT payload; allowing in development",
            payload.merchantId
          );
          (req as any).merchant = { id: payload.merchantId };
          next();
          return;
        }
        const error: ApiError = {
          error: {
            code: "MERCHANT_NOT_FOUND",
            message: "Merchant not found",
            retry: false,
          },
        };
        res.status(401).json(error);
        return;
      }
      req.merchant = merchant;
      next();
      return;
    } catch (jwtErr) {
      if (config.nodeEnv !== "production") {
        console.warn(
          "eitherAuth JWT verify failed:",
          (jwtErr as any)?.name,
          (jwtErr as any)?.message
        );
      }
      // Fall through to API key path
    }

    // Attempt API key
    if (!credential.match(/^sk_(test|live)_[a-f0-9]{48}$/)) {
      const error: ApiError = {
        error: {
          code: "INVALID_CREDENTIALS",
          message:
            "Invalid credentials. Provide a valid JWT or API key in the Authorization header.",
          retry: false,
        },
      };
      res.status(401).json(error);
      return;
    }

    const allApiKeys = await getAllApiKeys();
    let matchedApiKey: any = null;
    for (const keyRecord of allApiKeys) {
      if (await verifyApiKey(credential, keyRecord.key_hash)) {
        matchedApiKey = keyRecord;
        break;
      }
    }
    if (!matchedApiKey) {
      const error: ApiError = {
        error: {
          code: "INVALID_API_KEY",
          message: "Invalid API key. Please check your API key and try again.",
          retry: false,
        },
      };
      res.status(401).json(error);
      return;
    }
    if (
      !matchedApiKey.is_active ||
      (matchedApiKey.expires_at && matchedApiKey.expires_at < new Date())
    ) {
      const error: ApiError = {
        error: {
          code: "API_KEY_INACTIVE",
          message: "API key is inactive or expired",
          retry: false,
        },
      };
      res.status(401).json(error);
      return;
    }

    const merchant = await merchantModel.findById(matchedApiKey.merchant_id);
    if (!merchant) {
      const error: ApiError = {
        error: {
          code: "MERCHANT_NOT_FOUND",
          message: "Merchant not found",
          retry: false,
        },
      };
      res.status(401).json(error);
      return;
    }

    const apiKeyModel = new ApiKeyModel();
    await apiKeyModel.updateLastUsed(matchedApiKey.id);

    req.merchant = merchant;
    next();
  } catch (error) {
    console.error("Either-auth error:", error);
    const apiError: ApiError = {
      error: {
        code: "AUTHENTICATION_ERROR",
        message: "An error occurred during authentication",
        retry: true,
      },
    };
    res.status(500).json(apiError);
  }
};

export const authenticateApiKey = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      const error: ApiError = {
        error: {
          code: "MISSING_API_KEY",
          message:
            "API key is required. Please provide a valid API key in the Authorization header.",
          retry: false,
        },
      };
      res.status(401).json(error);
      return;
    }

    const apiKey = authHeader.substring(7); // Remove 'Bearer ' prefix

    // Validate API key format (should be sk_test_ or sk_live_ format)
    if (!apiKey.match(/^sk_(test|live)_[a-f0-9]{48}$/)) {
      const error: ApiError = {
        error: {
          code: "INVALID_API_KEY_FORMAT",
          message:
            "Invalid API key format. API keys should be in the format sk_test_... or sk_live_...",
          retry: false,
        },
      };
      res.status(401).json(error);
      return;
    }

    const merchantModel = new MerchantModel();

    // For demo purposes, we'll use a simpler approach
    // In production, you'd have a proper lookup mechanism
    try {
      // Try to find merchant by the first part of the API key (simplified)
      const merchant = await merchantModel.findByEmail("demo@sbtc-express.com");

      if (
        !merchant ||
        !merchant.api_key_hash ||
        !(await verifyApiKey(apiKey, merchant.api_key_hash))
      ) {
        const error: ApiError = {
          error: {
            code: "INVALID_API_KEY",
            message:
              "Invalid API key. Please check your API key and try again.",
            retry: false,
          },
        };
        res.status(401).json(error);
        return;
      }

      // Attach merchant to request for use in controllers
      req.merchant = merchant;
      next();
    } catch (dbError) {
      console.error("Database error during auth:", dbError);
      const error: ApiError = {
        error: {
          code: "AUTHENTICATION_ERROR",
          message: "Database error during authentication. Please try again.",
          retry: true,
        },
      };
      res.status(500).json(error);
    }
  } catch (error) {
    console.error("Authentication error:", error);
    const apiError: ApiError = {
      error: {
        code: "AUTHENTICATION_ERROR",
        message: "An error occurred during authentication. Please try again.",
        retry: true,
      },
    };
    res.status(500).json(apiError);
  }
};

// Simplified authentication for this demo (we'll create merchants on the fly)
export const simpleAuth = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      const error: ApiError = {
        error: {
          code: "MISSING_API_KEY",
          message:
            "API key is required. Use any valid format API key for this demo.",
          retry: false,
        },
      };
      res.status(401).json(error);
      return;
    }

    const apiKey = authHeader.substring(7);

    // For demo purposes, create a default merchant if none exists
    const merchantModel = new MerchantModel();
    let merchant = await merchantModel.findByEmail("demo@sbtc-express.com");

    if (!merchant) {
      const { hashApiKey } = await import("../utils/crypto");
      const apiKeyHash = await hashApiKey(apiKey);

      merchant = await merchantModel.create({
        email: "demo@sbtc-express.com",
        name: "Demo Merchant",
        apiKeyHash,
        webhookUrl: undefined,
      });
    }

    req.merchant = merchant;
    next();
  } catch (error) {
    console.error("Simple auth error:", error);
    const apiError: ApiError = {
      error: {
        code: "AUTHENTICATION_ERROR",
        message: "An error occurred during authentication. Please try again.",
        retry: true,
      },
    };
    res.status(500).json(apiError);
  }
};
