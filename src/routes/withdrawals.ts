import { Router } from "express";
import { WithdrawalController } from "../controllers/WithdrawalController";
import { eitherAuth } from "../middleware/auth";

const router = Router();
const withdrawalController = new WithdrawalController();

// Apply authentication to all withdrawal routes (supports both JWT and API key)
router.use(eitherAuth);

// POST /api/withdrawals - Create new withdrawal
router.post("/", withdrawalController.createWithdrawal);

// GET /api/withdrawals - List withdrawals with filtering/pagination
router.get("/", withdrawalController.listWithdrawals);

// GET /api/withdrawals/stats - Get withdrawal statistics
router.get("/stats", withdrawalController.getWithdrawalStats);

// GET /api/withdrawals/enhanced-stats - Get enhanced withdrawal statistics
router.get("/enhanced-stats", withdrawalController.getEnhancedStats);

// GET /api/withdrawals/paginated - Enhanced withdrawal listing with pagination
router.get("/paginated", withdrawalController.listWithdrawalsPaginated);

// GET /api/withdrawals/search - Search withdrawals
router.get("/search", withdrawalController.searchWithdrawals);

// GET /api/withdrawals/date-range - Get withdrawals by date range
router.get("/date-range", withdrawalController.getWithdrawalsByDateRange);

// GET /api/withdrawals/gas-fees - Get current gas fee estimates
router.get("/gas-fees", withdrawalController.getCurrentGasFees);

// POST /api/withdrawals/calculate-fees - Calculate fees for withdrawal (legacy)
router.post("/calculate-fees", withdrawalController.calculateFees);

// POST /api/withdrawals/estimate-fees - Estimate withdrawal fees using GasFeeService
router.post("/estimate-fees", withdrawalController.estimateWithdrawalFees);

// POST /api/withdrawals/validate - Validate withdrawal parameters
router.post("/validate", withdrawalController.validateWithdrawal);

// GET /api/withdrawals/:id - Get specific withdrawal
router.get("/:id", withdrawalController.getWithdrawal);

// GET /api/withdrawals/:id/details - Get detailed withdrawal information
router.get("/:id/details", withdrawalController.getWithdrawalDetails);

// DELETE /api/withdrawals/:id - Cancel withdrawal (only pending)
router.delete("/:id", withdrawalController.cancelWithdrawal);

export { router as withdrawalRoutes };