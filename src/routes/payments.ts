import { Router } from "express";
import { PaymentController } from "../controllers/PaymentController";
import { eitherAuth } from "../middleware/auth";
import {
  validateCreatePayment,
  validatePaymentId,
  validatePaginationParams,
  sanitizeInput,
} from "../middleware/validation";
import { asyncHandler } from "../middleware/errorHandler";

const router = Router();
const paymentController = new PaymentController();

// All payment routes require authentication (JWT or API key)
router.use(eitherAuth);

// POST /v1/payments - Create a new payment
router.post(
  "/",
  validateCreatePayment,
  sanitizeInput,
  asyncHandler(paymentController.createPayment)
);

// GET /v1/payments - List payments
router.get(
  "/",
  validatePaginationParams,
  asyncHandler(paymentController.listPayments)
);

// GET /v1/payments/stats - Get payment statistics
router.get("/stats", asyncHandler(paymentController.getPaymentStats));

// GET /v1/payments/:id - Retrieve a specific payment
router.get(
  "/:id",
  validatePaymentId,
  asyncHandler(paymentController.getPayment)
);

// POST /v1/payments/:id/archive - Archive a payment
router.post(
  "/:id/archive",
  validatePaymentId,
  asyncHandler(paymentController.archivePayment)
);

// POST /v1/payments/:id/unarchive - Unarchive a payment
router.post(
  "/:id/unarchive",
  validatePaymentId,
  asyncHandler(paymentController.unarchivePayment)
);

// DELETE /v1/payments/:id - Permanently delete a payment
router.delete(
  "/:id",
  validatePaymentId,
  asyncHandler(paymentController.deletePayment)
);

export default router;
