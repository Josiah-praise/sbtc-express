import { Request, Response, NextFunction } from "express";
import { ApiError } from "../types";
import { validateAmount } from "../utils/crypto";

export const validateCreatePayment = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  const { amount, currency, expires_in } = req.body;

  // Validate amount
  if (amount === undefined || amount === null) {
    const error: ApiError = {
      error: {
        code: "MISSING_AMOUNT",
        message: "Amount is required.",
        retry: false,
      },
    };
    res.status(400).json(error);
    return;
  }

  if (!Number.isInteger(amount) || !validateAmount(amount)) {
    const error: ApiError = {
      error: {
        code: "INVALID_AMOUNT",
        message:
          "Amount must be a positive integer representing satoshis (1-2100000000000000).",
        retry: false,
      },
    };
    res.status(400).json(error);
    return;
  }

  // Validate currency (must be 'sbtc')
  if (currency && currency !== "sbtc") {
    const error: ApiError = {
      error: {
        code: "INVALID_CURRENCY",
        message: 'Only sBTC currency is supported. Currency must be "sbtc".',
        retry: false,
      },
    };
    res.status(400).json(error);
    return;
  }

  // Validate expires_in
  if (expires_in !== undefined) {
    if (
      !Number.isInteger(expires_in) ||
      expires_in < 60 ||
      expires_in > 86400
    ) {
      const error: ApiError = {
        error: {
          code: "INVALID_EXPIRES_IN",
          message:
            "expires_in must be an integer between 60 and 86400 seconds (1 minute to 24 hours).",
          retry: false,
        },
      };
      res.status(400).json(error);
      return;
    }
  }

  // Validate description length
  if (req.body.description && req.body.description.length > 500) {
    const error: ApiError = {
      error: {
        code: "INVALID_DESCRIPTION",
        message: "Description must be 500 characters or less.",
        retry: false,
      },
    };
    res.status(400).json(error);
    return;
  }

  // Validate metadata
  if (req.body.metadata) {
    if (
      typeof req.body.metadata !== "object" ||
      Array.isArray(req.body.metadata)
    ) {
      const error: ApiError = {
        error: {
          code: "INVALID_METADATA",
          message: "Metadata must be a valid JSON object.",
          retry: false,
        },
      };
      res.status(400).json(error);
      return;
    }

    // Check metadata size (limit to 1KB)
    const metadataString = JSON.stringify(req.body.metadata);
    if (metadataString.length > 1024) {
      const error: ApiError = {
        error: {
          code: "METADATA_TOO_LARGE",
          message: "Metadata must be 1KB or less when serialized to JSON.",
          retry: false,
        },
      };
      res.status(400).json(error);
      return;
    }
  }

  next();
};

export const validatePaymentId = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  const { id } = req.params;

  if (!id || !id.match(/^pay_[a-f0-9]{32}$/)) {
    const error: ApiError = {
      error: {
        code: "INVALID_PAYMENT_ID",
        message:
          "Invalid payment ID format. Payment IDs should be in the format pay_...",
        retry: false,
      },
    };
    res.status(400).json(error);
    return;
  }

  next();
};

export const validatePaginationParams = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  const { limit, offset } = req.query;

  if (limit !== undefined) {
    const limitNum = parseInt(limit as string, 10);
    if (isNaN(limitNum) || limitNum < 1 || limitNum > 100) {
      const error: ApiError = {
        error: {
          code: "INVALID_LIMIT",
          message: "Limit must be an integer between 1 and 100.",
          retry: false,
        },
      };
      res.status(400).json(error);
      return;
    }
  }

  if (offset !== undefined) {
    const offsetNum = parseInt(offset as string, 10);
    if (isNaN(offsetNum) || offsetNum < 0) {
      const error: ApiError = {
        error: {
          code: "INVALID_OFFSET",
          message: "Offset must be a non-negative integer.",
          retry: false,
        },
      };
      res.status(400).json(error);
      return;
    }
  }

  next();
};

export const sanitizeInput = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  // Remove any potentially dangerous characters from string inputs
  const sanitizeString = (str: string): string => {
    return str.replace(/[<>\"'&]/g, "").trim();
  };

  if (req.body) {
    if (typeof req.body.description === "string") {
      req.body.description = sanitizeString(req.body.description);
    }

    if (typeof req.body.name === "string") {
      req.body.name = sanitizeString(req.body.name);
    }

    // Don't sanitize metadata values as they might be intentional
    // But do validate the structure was already done in validateCreatePayment
  }

  next();
};

export const validateCreatePaymentLink = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  const { name, amount, active, expires_at } = req.body;

  // Validate name
  if (!name || typeof name !== "string" || name.trim().length === 0) {
    const error: ApiError = {
      error: {
        code: "MISSING_NAME",
        message: "Name is required and must be a non-empty string.",
        retry: false,
      },
    };
    res.status(400).json(error);
    return;
  }

  if (name.length > 100) {
    const error: ApiError = {
      error: {
        code: "INVALID_NAME",
        message: "Name must be 100 characters or less.",
        retry: false,
      },
    };
    res.status(400).json(error);
    return;
  }

  // Validate amount
  if (amount === undefined || amount === null) {
    const error: ApiError = {
      error: {
        code: "MISSING_AMOUNT",
        message: "Amount is required.",
        retry: false,
      },
    };
    res.status(400).json(error);
    return;
  }

  if (!Number.isInteger(amount) || !validateAmount(amount)) {
    const error: ApiError = {
      error: {
        code: "INVALID_AMOUNT",
        message:
          "Amount must be a positive integer representing satoshis (1-2100000000000000).",
        retry: false,
      },
    };
    res.status(400).json(error);
    return;
  }

  // Validate active (if provided)
  if (active !== undefined && typeof active !== "boolean") {
    const error: ApiError = {
      error: {
        code: "INVALID_ACTIVE",
        message: "Active must be a boolean value.",
        retry: false,
      },
    };
    res.status(400).json(error);
    return;
  }

  // Validate expires_at (if provided)
  if (expires_at !== undefined && expires_at !== null) {
    const d = new Date(expires_at);
    if (isNaN(d.getTime())) {
      const error: ApiError = {
        error: {
          code: "INVALID_EXPIRES_AT",
          message: "expires_at must be a valid ISO date string",
          retry: false,
        },
      };
      res.status(400).json(error);
      return;
    }
  }

  next();
};

export const validatePaymentLinkId = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  const { id } = req.params;

  if (!id || typeof id !== "string") {
    const error: ApiError = {
      error: {
        code: "INVALID_PAYMENT_LINK_ID",
        message: "Payment link ID is required.",
        retry: false,
      },
    };
    res.status(400).json(error);
    return;
  }

  if (!id.startsWith("plink_") || id.length < 10) {
    const error: ApiError = {
      error: {
        code: "INVALID_PAYMENT_LINK_ID",
        message: "Payment link ID format is invalid.",
        retry: false,
      },
    };
    res.status(400).json(error);
    return;
  }

  next();
};

export const validateWebhookEndpointId = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  const { id } = req.params;

  if (!id || typeof id !== "string") {
    const error: ApiError = {
      error: {
        code: "INVALID_WEBHOOK_ENDPOINT_ID",
        message: "Webhook endpoint ID is required.",
        retry: false,
      },
    };
    res.status(400).json(error);
    return;
  }

  if (!id.startsWith("we_") || id.length < 10) {
    const error: ApiError = {
      error: {
        code: "INVALID_WEBHOOK_ENDPOINT_ID",
        message: "Webhook endpoint ID format is invalid.",
        retry: false,
      },
    };
    res.status(400).json(error);
    return;
  }

  next();
};
