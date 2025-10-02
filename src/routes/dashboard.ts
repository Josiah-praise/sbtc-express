import { Router } from "express";
import { DashboardController } from "../controllers/DashboardController";
import { jwtAuth } from "../middleware/auth";

const router = Router();
const controller = new DashboardController();

router.use(jwtAuth);

router.get("/overview", controller.overview);
router.get("/recent-payments", controller.recentPayments);
router.get("/monthly-analytics", controller.monthlyAnalytics);

export default router;
