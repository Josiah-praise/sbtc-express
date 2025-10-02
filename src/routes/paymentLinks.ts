import { Router } from "express";
import { PaymentLinkController } from "../controllers/PaymentLinkController";
import { eitherAuth } from "../middleware/auth";
import {
  validateCreatePaymentLink,
  validatePaymentLinkId,
  sanitizeInput,
} from "../middleware/validation";
import { asyncHandler } from "../middleware/errorHandler";

const router = Router();
const paymentLinkController = new PaymentLinkController();

// All payment link routes require authentication (JWT or API key)
router.use(eitherAuth);

// POST /v1/payment-links - Create a new payment link
router.post(
  "/",
  validateCreatePaymentLink,
  sanitizeInput,
  asyncHandler(paymentLinkController.createPaymentLink)
);

// GET /v1/payment-links - List payment links
router.get("/", asyncHandler(paymentLinkController.listPaymentLinks));

// GET /v1/payment-links/:id - Retrieve a specific payment link
router.get(
  "/:id",
  validatePaymentLinkId,
  asyncHandler(paymentLinkController.getPaymentLink)
);

// PUT /v1/payment-links/:id - Update payment link
router.put(
  "/:id",
  validatePaymentLinkId,
  validateCreatePaymentLink,
  sanitizeInput,
  asyncHandler(paymentLinkController.updatePaymentLink)
);

// PATCH /v1/payment-links/:id - Partial update (e.g., activate/deactivate, set expiry)
router.patch(
  "/:id",
  validatePaymentLinkId,
  sanitizeInput,
  asyncHandler(paymentLinkController.updatePaymentLink)
);

// DELETE /v1/payment-links/:id - Delete payment link
router.delete(
  "/:id",
  validatePaymentLinkId,
  asyncHandler(paymentLinkController.deletePaymentLink)
);

export default router;
