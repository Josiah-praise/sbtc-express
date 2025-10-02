import { Router } from "express";
import { SettingsController } from "../controllers/SettingsController";
import { eitherAuth } from "../middleware/auth";
import { asyncHandler } from "../middleware/errorHandler";

const router = Router();
const settingsController = new SettingsController();

// All settings routes require authentication (JWT or API key)
router.use(eitherAuth);

// Account settings routes
router.get(
  "/account",
  asyncHandler(settingsController.getAccountSettings.bind(settingsController))
);
router.put(
  "/account",
  asyncHandler(settingsController.updateAccountSettings.bind(settingsController))
);

// Security settings routes
router.get(
  "/security",
  asyncHandler(settingsController.getSecuritySettings.bind(settingsController))
);
router.put(
  "/security",
  asyncHandler(settingsController.updateSecuritySettings.bind(settingsController))
);

// Payment settings routes
router.get(
  "/payments",
  asyncHandler(settingsController.getPaymentSettings.bind(settingsController))
);
router.put(
  "/payments",
  asyncHandler(settingsController.updatePaymentSettings.bind(settingsController))
);

// Notification settings routes
router.get(
  "/notifications",
  asyncHandler(settingsController.getNotificationSettings.bind(settingsController))
);
router.put(
  "/notifications",
  asyncHandler(settingsController.updateNotificationSettings.bind(settingsController))
);

// API keys management routes
router.get(
  "/api-keys",
  asyncHandler(settingsController.getApiKeys.bind(settingsController))
);
router.post(
  "/api-keys",
  asyncHandler(settingsController.createApiKey.bind(settingsController))
);
router.put(
  "/api-keys/:keyId",
  asyncHandler(settingsController.updateApiKey.bind(settingsController))
);
router.delete(
  "/api-keys/:keyId",
  asyncHandler(settingsController.deleteApiKey.bind(settingsController))
);

// Security logs route
router.get(
  "/security/logs",
  asyncHandler(settingsController.getSecurityLogs.bind(settingsController))
);

export default router;