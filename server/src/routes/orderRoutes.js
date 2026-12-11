import { Router } from 'express';
import { createOrderController } from '../controllers/orderController.js';
import { createAuthMiddleware, requireRole } from '../middleware/authMiddleware.js';

export function createOrderRoutes(getClient) {
  const router = Router();
  const requireAuth = createAuthMiddleware(getClient);
  const controller = createOrderController(getClient);

  router.use(requireAuth);

  router.post('/', requireRole(['customer']), controller.createOrder);
  router.get('/', requireRole(['customer']), controller.listCustomerOrders);
  router.get('/:id', controller.getOrderDetail);
  router.patch('/:id/cancel', requireRole(['customer']), controller.cancelOrder);

  return router;
}

export function createFarmerOrderRoutes(getClient) {
  const router = Router();
  const requireAuth = createAuthMiddleware(getClient);
  const controller = createOrderController(getClient);

  router.use(requireAuth, requireRole(['farmer']));

  router.get('/', controller.listFarmerOrders);
  router.patch('/:id/confirm', controller.confirmOrder);
  router.patch('/:id/reject', controller.rejectOrder);

  return router;
}
