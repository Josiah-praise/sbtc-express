import { Router } from "express";
import { WebhookEndpointController } from "../controllers/WebhookEndpointController";
import { eitherAuth } from "../middleware/auth";
import {
  validateWebhookEndpointId,
  sanitizeInput,
} from "../middleware/validation";
import { asyncHandler } from "../middleware/errorHandler";

const router = Router();
const webhookEndpointController = new WebhookEndpointController();

// All webhook endpoint routes require authentication (JWT or API key)
router.use(eitherAuth);

// POST /v1/webhook-endpoints - Create a new webhook endpoint
router.post(
  "/",
  sanitizeInput,
  asyncHandler(webhookEndpointController.createWebhookEndpoint)
);

// GET /v1/webhook-endpoints - List webhook endpoints
router.get("/", asyncHandler(webhookEndpointController.listWebhookEndpoints));

// GET /v1/webhook-endpoints/:id - Retrieve a specific webhook endpoint
router.get(
  "/:id",
  validateWebhookEndpointId,
  asyncHandler(webhookEndpointController.getWebhookEndpoint)
);

// PUT /v1/webhook-endpoints/:id - Update webhook endpoint
router.put(
  "/:id",
  validateWebhookEndpointId,
  sanitizeInput,
  asyncHandler(webhookEndpointController.updateWebhookEndpoint)
);

// DELETE /v1/webhook-endpoints/:id - Delete webhook endpoint
router.delete(
  "/:id",
  validateWebhookEndpointId,
  asyncHandler(webhookEndpointController.deleteWebhookEndpoint)
);

// POST /v1/webhook-endpoints/:id/roll-secret - Roll webhook secret
router.post(
  "/:id/roll-secret",
  validateWebhookEndpointId,
  asyncHandler(webhookEndpointController.rollWebhookSecret)
);

// POST /v1/webhook-endpoints/:id/test - Test webhook endpoint
router.post(
  "/:id/test",
  validateWebhookEndpointId,
  asyncHandler(webhookEndpointController.testWebhookEndpoint)
);

// GET /v1/webhook-endpoints/:id/deliveries - Get webhook delivery logs
router.get(
  "/:id/deliveries",
  validateWebhookEndpointId,
  asyncHandler(webhookEndpointController.getWebhookDeliveries)
);

export default router;
