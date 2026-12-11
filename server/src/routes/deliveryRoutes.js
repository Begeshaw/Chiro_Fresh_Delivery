import { Router } from 'express';
import { createDeliveryController } from '../controllers/deliveryController.js';
import { createAuthMiddleware, requireRole } from '../middleware/authMiddleware.js';

export function createAdminDeliveryRoutes(getClient) {
  const router = Router();
  const requireAuth = createAuthMiddleware(getClient);
  const controller = createDeliveryController(getClient);

  router.use(requireAuth, requireRole(['admin']));

  router.get('/ready-orders', controller.listReadyOrders);
  router.get('/suggested-drivers', controller.listSuggestedDrivers);
  router.post('/assign', controller.assignDriver);

  return router;
}

export function createDriverDeliveryRoutes(getClient) {
  const router = Router();
  const requireAuth = createAuthMiddleware(getClient);
  const controller = createDeliveryController(getClient);

  router.use(requireAuth, requireRole(['delivery']));

  router.get('/', controller.listDriverDeliveries);
  router.patch('/:orderId/pickup', controller.confirmPickup);
  router.patch('/:orderId/deliver', controller.confirmDelivery);
  router.patch('/:orderId/fail', controller.failDelivery);

  return router;
}
