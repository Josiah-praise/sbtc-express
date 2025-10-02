import { Router } from "express";
import paymentsRouter from "./payments";
import paymentLinksRouter from "./paymentLinks";
import webhookEndpointsRouter from "./webhookEndpoints";
import authRouter from "./auth";
import dashboardRouter from "./dashboard";
import settingsRouter from "./settings";
import { withdrawalRoutes } from "./withdrawals";
import { balanceRoutes } from "./balance";

const router = Router();

// Public payment endpoint without authentication (must come before protected routes)
router.get("/v1/payments/:id", async (req, res) => {
  try {
    const { PaymentModel } = await import("../models/Payment");
    const paymentModel = new PaymentModel();
    
    const payment = await paymentModel.findById(req.params.id);
    
    if (!payment) {
      res.status(404).json({
        success: false,
        error: "Payment not found"
      });
      return;
    }
    
    res.json({
      success: true,
      data: payment
    });
  } catch (error) {
    console.error("Get payment error:", error);
    res.status(500).json({
      success: false,
      error: "Failed to get payment"
    });
  }
});

// Version 1 API routes
router.use("/v1/auth", authRouter);
router.use("/v1/dashboard", dashboardRouter);
router.use("/v1/payments", paymentsRouter);
router.use("/v1/payment-links", paymentLinksRouter);
router.use("/v1/webhook-endpoints", webhookEndpointsRouter);
router.use("/v1/settings", settingsRouter);
router.use("/v1/withdrawals", withdrawalRoutes);
router.use("/v1/balance", balanceRoutes);

// Health check endpoint
router.get("/health", (req, res) => {
  res.json({
    success: true,
    data: {
      status: "healthy",
      timestamp: new Date().toISOString(),
      version: "1.0.0",
    },
  });
});

// API info endpoint
router.get("/v1", (req, res) => {
  res.json({
    success: true,
    data: {
      name: "sBTC Express API",
      version: "1.0.0",
      description: "Stripe-like payment gateway for sBTC",
      documentation: `${process.env.FRONTEND_BASE_URL || 'https://github.com/your-org/sbtc-express'}#api-documentation`,
      stacks_network: process.env.STACKS_NETWORK || "testnet",
    },
  });
});

// Test payment endpoint without authentication (for development testing)
router.post("/v1/test-payment", async (req, res) => {
  try {
    const { PaymentModel } = await import("../models/Payment");
    const paymentModel = new PaymentModel();
    
    // Create a test payment with a dummy merchant ID
    const payment = await paymentModel.create({
      merchantId: "test-merchant-123",
      amount: req.body.amount || 50000000, // 0.5 sBTC
      description: req.body.description || "Test sBTC Payment - Address Generation Test",
      metadata: {
        test: true,
        ...req.body.metadata
      }
    });
    
    res.json({
      success: true,
      data: payment
    });
  } catch (error) {
    console.error("Test payment creation error:", error);
    res.status(500).json({
      success: false,
      error: "Failed to create test payment"
    });
  }
});


export default router;
