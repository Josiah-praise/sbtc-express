import { Request, Response } from "express";
import jwt from "jsonwebtoken";
import { MerchantModel } from "../models/Merchant";
import { ApiKeyModel } from "../models/ApiKey";
import { config } from "../utils/config";

const merchantModel = new MerchantModel();
const apiKeyModel = new ApiKeyModel();

// JWT Secret - In production, this should be in environment variables
const JWT_SECRET = config.jwtSecret;
const JWT_EXPIRES_IN = "4h"; // Access token (4 hours for better UX)
const REFRESH_TOKEN_EXPIRES_IN = "30d"; // Long-lived refresh token (30 days)

interface JwtPayload {
  merchantId: string;
  email: string;
  type: "access" | "refresh";
}

export class AuthController {
  // Register new merchant
  async register(req: Request, res: Response) {
    try {
      const { email, password, business_name } = req.body;

      // Validate required fields
      if (!email || !password) {
        return res.status(400).json({
          error: {
            code: "MISSING_FIELDS",
            message: "Email and password are required",
            retry: false,
          },
        });
      }

      // Basic email format validation
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email)) {
        return res.status(400).json({
          error: {
            code: "INVALID_EMAIL",
            message: "Please provide a valid email address",
            retry: false,
          },
        });
      }

      // Basic password strength validation
      if (typeof password !== "string" || password.length < 6) {
        return res.status(400).json({
          error: {
            code: "WEAK_PASSWORD",
            message: "Password must be at least 6 characters",
            retry: false,
          },
        });
      }

      // Check if merchant already exists
      const existingMerchant = await merchantModel.findByEmail(email);
      if (existingMerchant) {
        return res.status(409).json({
          error: {
            code: "MERCHANT_EXISTS",
            message: "Merchant with this email already exists",
            retry: false,
          },
        });
      }

      // Create merchant
      const merchant = await merchantModel.createWithPassword({
        email,
        password,
        business_name,
      });

      // Generate tokens
      const tokens = this.generateTokens(merchant.id, merchant.email);

      res.status(201).json({
        success: true,
        data: {
          merchant: {
            id: merchant.id,
            email: merchant.email,
            business_name: merchant.business_name,
            created_at: merchant.created_at,
          },
          tokens,
        },
      });
    } catch (error) {
      console.error("Registration error:", error);
      res.status(500).json({
        error: {
          code: "REGISTRATION_FAILED",
          message: "Failed to register merchant",
          retry: true,
        },
      });
    }
  }

  // Login merchant
  async login(req: Request, res: Response) {
    try {
      const { email, password } = req.body;

      // Validate required fields
      if (!email || !password) {
        return res.status(400).json({
          error: {
            code: "MISSING_FIELDS",
            message: "Email and password are required",
            retry: false,
          },
        });
      }

      // Authenticate merchant
      const merchant = await merchantModel.authenticate(email, password);
      if (!merchant) {
        return res.status(401).json({
          error: {
            code: "INVALID_CREDENTIALS",
            message: "Invalid email or password",
            retry: false,
          },
        });
      }

      // Generate tokens
      const tokens = this.generateTokens(merchant.id, merchant.email);

      res.json({
        success: true,
        data: {
          merchant: {
            id: merchant.id,
            email: merchant.email,
            business_name: merchant.business_name,
            created_at: merchant.created_at,
          },
          tokens,
        },
      });
    } catch (error) {
      console.error("Login error:", error);
      res.status(500).json({
        error: {
          code: "LOGIN_FAILED",
          message: "Failed to login",
          retry: true,
        },
      });
    }
  }

  // Refresh access token
  async refresh(req: Request, res: Response) {
    try {
      const { refresh_token } = req.body;

      if (!refresh_token) {
        return res.status(400).json({
          error: {
            code: "MISSING_REFRESH_TOKEN",
            message: "Refresh token is required",
            retry: false,
          },
        });
      }

      // Verify refresh token
      const payload = jwt.verify(refresh_token, JWT_SECRET) as JwtPayload;

      if (payload.type !== "refresh") {
        return res.status(401).json({
          error: {
            code: "INVALID_TOKEN_TYPE",
            message: "Invalid token type",
            retry: false,
          },
        });
      }

      // Verify merchant still exists
      const merchant = await merchantModel.findById(payload.merchantId);
      if (!merchant) {
        return res.status(401).json({
          error: {
            code: "MERCHANT_NOT_FOUND",
            message: "Merchant not found",
            retry: false,
          },
        });
      }

      // Generate new tokens
      const tokens = this.generateTokens(merchant.id, merchant.email);

      res.json({
        success: true,
        data: { tokens },
      });
    } catch (error) {
      if (error instanceof jwt.JsonWebTokenError) {
        return res.status(401).json({
          error: {
            code: "INVALID_REFRESH_TOKEN",
            message: "Invalid refresh token",
            retry: false,
          },
        });
      }

      console.error("Token refresh error:", error);
      res.status(500).json({
        error: {
          code: "REFRESH_FAILED",
          message: "Failed to refresh token",
          retry: true,
        },
      });
    }
  }

  // Get current merchant profile
  async profile(req: Request, res: Response) {
    try {
      const merchantId = (req as any).merchant?.id;

      if (!merchantId) {
        return res.status(401).json({
          error: {
            code: "UNAUTHORIZED",
            message: "Authentication required",
            retry: false,
          },
        });
      }

      const merchant = await merchantModel.findById(merchantId);
      if (!merchant) {
        return res.status(404).json({
          error: {
            code: "MERCHANT_NOT_FOUND",
            message: "Merchant not found",
            retry: false,
          },
        });
      }

      res.json({
        success: true,
        data: {
          merchant: {
            id: merchant.id,
            email: merchant.email,
            name: merchant.name,
            business_name: merchant.business_name,
            webhook_url: merchant.webhook_url,
            created_at: merchant.created_at,
            updated_at: merchant.updated_at,
          },
        },
      });
    } catch (error) {
      console.error("Profile error:", error);
      res.status(500).json({
        error: {
          code: "PROFILE_FAILED",
          message: "Failed to get profile",
          retry: true,
        },
      });
    }
  }

  // Generate API key for merchant
  async generateApiKey(req: Request, res: Response) {
    try {
      const merchantId = (req as any).merchant?.id;
      const { name } = req.body;

      if (!merchantId) {
        return res.status(401).json({
          error: {
            code: "UNAUTHORIZED",
            message: "Authentication required",
            retry: false,
          },
        });
      }

      if (!name) {
        return res.status(400).json({
          error: {
            code: "MISSING_NAME",
            message: "API key name is required",
            retry: false,
          },
        });
      }

      const { apiKey, plainTextKey } = await apiKeyModel.create({
        merchant_id: merchantId,
        name,
      });

      res.status(201).json({
        success: true,
        data: {
          api_key: {
            id: apiKey.id,
            name: apiKey.name,
            key: plainTextKey, // Only returned once
            created_at: apiKey.created_at,
          },
        },
      });
    } catch (error) {
      console.error("API key generation error:", error);
      res.status(500).json({
        error: {
          code: "API_KEY_GENERATION_FAILED",
          message: "Failed to generate API key",
          retry: true,
        },
      });
    }
  }

  // List merchant's API keys
  async listApiKeys(req: Request, res: Response) {
    try {
      const merchantId = (req as any).merchant?.id;

      if (!merchantId) {
        return res.status(401).json({
          error: {
            code: "UNAUTHORIZED",
            message: "Authentication required",
            retry: false,
          },
        });
      }

      const apiKeys = await apiKeyModel.findByMerchantId(merchantId);

      res.json({
        success: true,
        data: {
          api_keys: apiKeys.map((key) => ({
            id: key.id,
            name: key.name,
            created_at: key.created_at,
            last_used_at: key.last_used_at,
            expires_at: key.expires_at,
            is_active: key.is_active,
          })),
        },
      });
    } catch (error) {
      console.error("List API keys error:", error);
      res.status(500).json({
        error: {
          code: "LIST_API_KEYS_FAILED",
          message: "Failed to list API keys",
          retry: true,
        },
      });
    }
  }

  // Deactivate API key
  async deactivateApiKey(req: Request, res: Response) {
    try {
      const merchantId = (req as any).merchant?.id;
      const { keyId } = req.params;

      if (!merchantId) {
        return res.status(401).json({
          error: {
            code: "UNAUTHORIZED",
            message: "Authentication required",
            retry: false,
          },
        });
      }

      // Verify API key belongs to merchant
      const apiKey = await apiKeyModel.findById(keyId);
      if (!apiKey || apiKey.merchant_id !== merchantId) {
        return res.status(404).json({
          error: {
            code: "API_KEY_NOT_FOUND",
            message: "API key not found",
            retry: false,
          },
        });
      }

      const success = await apiKeyModel.deactivate(keyId);
      if (!success) {
        return res.status(500).json({
          error: {
            code: "DEACTIVATION_FAILED",
            message: "Failed to deactivate API key",
            retry: true,
          },
        });
      }

      res.json({
        success: true,
        data: { message: "API key deactivated successfully" },
      });
    } catch (error) {
      console.error("Deactivate API key error:", error);
      res.status(500).json({
        error: {
          code: "DEACTIVATION_FAILED",
          message: "Failed to deactivate API key",
          retry: true,
        },
      });
    }
  }

  // Helper method to generate JWT tokens
  private generateTokens(merchantId: string, email: string) {
    const accessToken = jwt.sign(
      { merchantId, email, type: "access" } as JwtPayload,
      JWT_SECRET,
      { expiresIn: JWT_EXPIRES_IN }
    );

    const refreshToken = jwt.sign(
      { merchantId, email, type: "refresh" } as JwtPayload,
      JWT_SECRET,
      { expiresIn: REFRESH_TOKEN_EXPIRES_IN }
    );

    return {
      access_token: accessToken,
      refresh_token: refreshToken,
      expires_in: 14400, // 4 hours in seconds
      expires_at: new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString(), // 4 hours from now
    };
  }
}
