import { Router } from "express";
import { WithdrawalController } from "../controllers/WithdrawalController";
import { eitherAuth } from "../middleware/auth";

const router = Router();
const withdrawalController = new WithdrawalController();

// Apply authentication to all balance routes (supports both JWT and API key)
router.use(eitherAuth);

// GET /api/balance - Get current merchant balance
router.get("/", withdrawalController.getBalance);

export { router as balanceRoutes };