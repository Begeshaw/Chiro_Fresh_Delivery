import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { createAuthController } from '../controllers/authController.js';
import { createAuthMiddleware } from '../middleware/authMiddleware.js';

export function createAuthRoutes(getClient) {
  const router = Router();
  const controller = createAuthController(getClient);
  const requireAuth = createAuthMiddleware(getClient);

  const authRateLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many authentication attempts. Please try again shortly.' },
  });

  router.post('/register', authRateLimiter, controller.register);
  router.get('/me', requireAuth, controller.getMe);
  router.patch('/me', requireAuth, controller.updateMe);

  return router;
}
