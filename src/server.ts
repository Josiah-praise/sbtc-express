import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import rateLimit from "express-rate-limit";
import path from "path";

import { config, validateConfig } from "./utils/config";
import { getDatabase } from "./utils/database";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler";
import { PaymentMonitoringService } from "./services/PaymentMonitoringService";
import WebSocketService from "./services/WebSocketService";
import routes from "./routes";

// Validate configuration
validateConfig();

class Server {
  private app: express.Application;
  private paymentMonitoringService: PaymentMonitoringService;
  private webSocketService: WebSocketService;
  private db: any;
  private server: any;

  constructor() {
    this.app = express();
    this.paymentMonitoringService = new PaymentMonitoringService();
    this.webSocketService = WebSocketService.getInstance();
    this.db = getDatabase(config.databasePath);
    this.setupMiddleware();
    this.setupRoutes();
    this.setupErrorHandling();
  }

  private setupMiddleware(): void {
    // Security middleware
    this.app.use(
      helmet({
        contentSecurityPolicy: {
          directives: {
            defaultSrc: ["'self'"],
            styleSrc: ["'self'", "'unsafe-inline'", "https:"],
            scriptSrc: ["'self'", "https:"],
            imgSrc: ["'self'", "data:", "https:"],
          },
        },
      })
    );

    // CORS configuration
    this.app.use(
      cors({
        origin:
          config.nodeEnv === "production"
            ? [config.frontendBaseUrl] // Frontend URL from environment
            : true,
        credentials: true,
      })
    );

    // Request logging
    this.app.use(morgan(config.nodeEnv === "production" ? "combined" : "dev"));

    // Rate limiting
    const limiter = rateLimit({
      windowMs: config.rateLimitWindowMs,
      max: config.rateLimitMaxRequests,
      message: {
        error: {
          code: "RATE_LIMIT_EXCEEDED",
          message: "Too many requests from this IP, please try again later.",
          retry: true,
        },
      },
      standardHeaders: true,
      legacyHeaders: false,
    });
    this.app.use("/v1", limiter);

    // Body parsing
    this.app.use(express.json({ limit: "10mb" }));
    this.app.use(express.urlencoded({ extended: true, limit: "10mb" }));

    // Trust proxy for accurate IP addresses
    this.app.set("trust proxy", 1);
  }

  private setupRoutes(): void {
    // API routes
    this.app.use("/api", routes);

    // Merchant Dashboard
    this.app.get("/dashboard", (req, res) => {
      res.sendFile(path.join(__dirname, "views", "dashboard.html"));
    });

    // Test endpoint to trigger payment broadcast
    this.app.post("/test/broadcast-payment/:paymentId", (req, res) => {
      const paymentId = req.params.paymentId;
      
      console.log(`🧪 Test broadcast triggered for payment: ${paymentId}`);
      
      // Broadcast payment update via WebSocket
      this.webSocketService.broadcastPaymentUpdate({
        paymentId: paymentId,
        status: 'confirmed',
        amount: 1000,
        transactionHash: '0xd48ad8f93c64bce9e881fdcf674102ddbe8d07a6e75c30def9d800972541b9e6',
        timestamp: Date.now(),
      });

      res.json({ 
        success: true, 
        message: `Payment update broadcasted for ${paymentId}`,
        timestamp: Date.now()
      });
    });

    // Payment Link Handler (no auth required)
    this.app.get("/pay/:id", async (req, res) => {
      try {
        const { PaymentLinkController } = await import(
          "./controllers/PaymentLinkController"
        );
        const controller = new PaymentLinkController();
        await controller.handlePaymentLinkAccess(req, res);
      } catch (error) {
        console.error("Error handling payment link:", error);
        res.status(500).send("Internal server error");
      }
    });

    // Serve hosted checkout pages (simple implementation)
    this.app.get("/checkout/:paymentId", async (req, res) => {
      try {
        const { PaymentModel } = await import("./models/Payment");
        const paymentModel = new PaymentModel();
        const payment = await paymentModel.findById(req.params.paymentId);

        if (!payment) {
          return res.status(404).send("Payment not found");
        }

        if (payment.status !== "pending") {
          return res.send(`
            <html>
              <head><title>Payment Status</title></head>
              <body style="font-family: Arial, sans-serif; text-align: center; padding: 50px;">
                <h1>Payment ${
                  payment.status.charAt(0).toUpperCase() +
                  payment.status.slice(1)
                }</h1>
                <p>Payment ID: ${payment.id}</p>
                <p>Amount: ${payment.amount} sats</p>
                <p>Status: ${payment.status}</p>
              </body>
            </html>
          `);
        }

        const expiresAt = new Date(payment.expires_at).toLocaleString();

        res.send(`
          <html>
            <head>
              <title>sBTC Payment</title>
              <meta name="viewport" content="width=device-width, initial-scale=1">
              <style>
                body { font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; }
                .payment-info { background: #f5f5f5; padding: 20px; border-radius: 8px; margin: 20px 0; }
                .address { word-break: break-all; background: white; padding: 10px; border-radius: 4px; margin: 10px 0; }
                .qr-code { text-align: center; margin: 20px 0; }
                .status { padding: 10px; border-radius: 4px; margin: 20px 0; }
                .pending { background: #fff3cd; color: #856404; }
                .confirmed { background: #d4edda; color: #155724; }
                .failed { background: #f8d7da; color: #721c24; }
              </style>
            </head>
            <body>
              <h1>sBTC Payment</h1>
              <div class="payment-info">
                <h3>Payment Details</h3>
                <p><strong>Amount:</strong> ${payment.amount} satoshis</p>
                <p><strong>Payment ID:</strong> ${payment.id}</p>
                <p><strong>Expires:</strong> ${expiresAt}</p>
                ${
                  payment.description
                    ? `<p><strong>Description:</strong> ${payment.description}</p>`
                    : ""
                }
              </div>
              
              <div class="payment-info">
                <h3>Send sBTC to this address:</h3>
                <div class="address">${payment.payment_address}</div>
                <div class="qr-code">
                  <img src="https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${
                    payment.payment_address
                  }" alt="QR Code" />
                </div>
              </div>

              <div class="status pending" id="status">
                <strong>Status:</strong> Waiting for payment...
              </div>

              <script>
                // Simple polling for payment status
                let pollCount = 0;
                const maxPolls = 120; // 10 minutes with 5-second intervals
                
                function checkPaymentStatus() {
                  if (pollCount >= maxPolls) {
                    document.getElementById('status').innerHTML = '<strong>Status:</strong> Payment check timed out. Please refresh the page.';
                    return;
                  }
                  
                  fetch('/api/v1/payments/${payment.id}', {
                    headers: {
                      'Authorization': 'Bearer demo-key'
                    }
                  })
                  .then(response => response.json())
                  .then(data => {
                    if (data.success && data.data.status !== 'pending') {
                      const statusEl = document.getElementById('status');
                      statusEl.className = 'status ' + data.data.status;
                      statusEl.innerHTML = '<strong>Status:</strong> Payment ' + data.data.status + '!';
                      
                      if (data.data.status === 'confirmed') {
                        statusEl.innerHTML += '<br/>Thank you for your payment!';
                      }
                    } else {
                      pollCount++;
                      setTimeout(checkPaymentStatus, 5000);
                    }
                  })
                  .catch(error => {
                    pollCount++;
                    setTimeout(checkPaymentStatus, 5000);
                  });
                }
                
                // Start polling after 2 seconds
                setTimeout(checkPaymentStatus, 2000);
              </script>
            </body>
          </html>
        `);
      } catch (error) {
        console.error("Error serving checkout page:", error);
        res.status(500).send("Internal server error");
      }
    });

    // Root endpoint
    this.app.get("/", (req, res) => {
      res.json({
        success: true,
        data: {
          message: "Welcome to sBTC Express - Stripe-like payments for sBTC",
          version: "1.0.0",
          api_endpoint: "/api/v1",
          documentation: `${config.frontendBaseUrl || 'https://github.com/your-org/sbtc-express'}#readme`,
          stacks_network: config.stacksNetwork,
        },
      });
    });
  }

  private setupErrorHandling(): void {
    // Handle 404 errors
    this.app.use(notFoundHandler);

    // Handle all other errors
    this.app.use(errorHandler);
  }

  public async start(): Promise<void> {
    try {
      // Initialize database first
      await this.db.init();
      console.log("Database initialized");

      // Start payment monitoring service with balanced interval (15 seconds)
      this.paymentMonitoringService.start(15000);
      console.log("Payment monitoring service started with 15s interval");

      // Start server
      this.server = this.app.listen(config.port, () => {
        console.log(`🚀 sBTC Express server running on port ${config.port}`);
        console.log(`📊 Environment: ${config.nodeEnv}`);
        console.log(`🔗 Stacks Network: ${config.stacksNetwork}`);
        console.log(
          `🌐 API Documentation: ${config.backendBaseUrl}/api/v1`
        );
        console.log(
          `💳 Checkout Demo: ${config.backendBaseUrl}/checkout/demo`
        );
        console.log(`📡 WebSocket endpoint: ws://localhost:${config.port}/ws`);
      });

      // Initialize WebSocket server
      this.webSocketService.initialize(this.server);
      console.log("WebSocket service initialized");
    } catch (error) {
      console.error("Failed to start server:", error);
      process.exit(1);
    }
  }

  public async stop(): Promise<void> {
    console.log("Shutting down server...");
    this.paymentMonitoringService.stop();
    await this.db.close();
    process.exit(0);
  }
}

// Create and start server
const server = new Server();

// Graceful shutdown handling
process.on("SIGTERM", () => server.stop());
process.on("SIGINT", () => server.stop());

// Start the server
server.start().catch((error) => {
  console.error("Failed to start server:", error);
  process.exit(1);
});

export default server;
