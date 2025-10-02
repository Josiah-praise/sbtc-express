import { Router } from "express";
import { AuthController } from "../controllers/AuthController";
import { jwtAuth } from "../middleware/auth";

const router = Router();
const authController = new AuthController();

// Public routes
router.post("/register", authController.register.bind(authController));
router.post("/login", authController.login.bind(authController));
router.post("/refresh", authController.refresh.bind(authController));

// Protected routes (require JWT authentication)
router.get("/profile", jwtAuth, authController.profile.bind(authController));
router.post(
  "/api-keys",
  jwtAuth,
  authController.generateApiKey.bind(authController)
);
router.get(
  "/api-keys",
  jwtAuth,
  authController.listApiKeys.bind(authController)
);
router.delete(
  "/api-keys/:keyId",
  jwtAuth,
  authController.deactivateApiKey.bind(authController)
);

export default router;
