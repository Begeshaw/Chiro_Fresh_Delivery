import { Router } from 'express';
import { createNotificationController } from '../controllers/notificationController.js';
import { createAuthMiddleware } from '../middleware/authMiddleware.js';

export function createNotificationRoutes(getClient) {
  const router = Router();
  const requireAuth = createAuthMiddleware(getClient);
  const controller = createNotificationController(getClient);

  router.use(requireAuth);

  router.get('/', controller.listNotifications);
  router.patch('/read-all', controller.markAllRead);
  router.patch('/:id/read', controller.markAsRead);

  return router;
}
