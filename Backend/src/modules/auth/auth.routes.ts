import { Router } from "express";

import {
  register,
  login,
  refresh,
  logout,
  getMe,
} from "./auth.controller";

import { authenticate } from "../../middlewares/auth.middleware";
import { requireTenant } from "../../middlewares/tenant.middleware";
import { authRateLimiter } from "../../middlewares/rate-limit.middleware";

const router = Router();

router.post("/register", authRateLimiter, register);
router.post("/login", authRateLimiter, login);
router.post("/refresh", authRateLimiter, refresh);
router.post("/logout", logout);

router.get("/me", authenticate, requireTenant, getMe);

export default router;
