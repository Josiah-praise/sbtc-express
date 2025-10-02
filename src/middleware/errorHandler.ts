import { Request, Response, NextFunction } from "express";
import { ApiError } from "../types";

export const errorHandler = (
  error: any,
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  console.error("Error occurred:", {
    message: error.message,
    stack: error.stack,
    url: req.url,
    method: req.method,
    body: req.body,
    timestamp: new Date().toISOString(),
  });

  // Handle known error types
  if (error.name === "ValidationError") {
    const apiError: ApiError = {
      error: {
        code: "VALIDATION_ERROR",
        message: error.message,
        retry: false,
      },
    };
    res.status(400).json(apiError);
    return;
  }

  if (error.name === "CastError") {
    const apiError: ApiError = {
      error: {
        code: "INVALID_ID",
        message: "Invalid ID format provided.",
        retry: false,
      },
    };
    res.status(400).json(apiError);
    return;
  }

  if (error.code === "SQLITE_CONSTRAINT") {
    const apiError: ApiError = {
      error: {
        code: "CONSTRAINT_ERROR",
        message:
          "A database constraint was violated. This might be due to duplicate data.",
        retry: false,
      },
    };
    res.status(409).json(apiError);
    return;
  }

  // Rate limit error
  if (error.statusCode === 429) {
    const apiError: ApiError = {
      error: {
        code: "RATE_LIMIT_EXCEEDED",
        message: "Too many requests. Please slow down and try again later.",
        retry: true,
      },
    };
    res.status(429).json(apiError);
    return;
  }

  // Default server error
  const apiError: ApiError = {
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message: "An unexpected error occurred. Please try again later.",
      details:
        process.env.NODE_ENV === "development" ? error.message : undefined,
      retry: true,
    },
  };

  res.status(500).json(apiError);
};

export const notFoundHandler = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  const apiError: ApiError = {
    error: {
      code: "NOT_FOUND",
      message: `The requested resource ${req.method} ${req.path} was not found.`,
      retry: false,
    },
  };

  res.status(404).json(apiError);
};

// Async error wrapper
export const asyncHandler = (fn: Function) => {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};
