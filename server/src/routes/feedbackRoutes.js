import { Router } from 'express';
import { createFeedbackController } from '../controllers/feedbackController.js';
import { createAuthMiddleware, requireRole } from '../middleware/authMiddleware.js';

export function createFeedbackRoutes(getClient) {
  const router = Router();
  const requireAuth = createAuthMiddleware(getClient);
  const controller = createFeedbackController(getClient);

  router.use(requireAuth);

  router.post('/', requireRole(['customer']), controller.submitFeedback);
  router.get('/order/:orderId', controller.getOrderFeedback);

  return router;
}

export function createFarmerSettlementRoutes(getClient) {
  const router = Router();
  const requireAuth = createAuthMiddleware(getClient);
  const controller = createFeedbackController(getClient);

  router.use(requireAuth, requireRole(['farmer']));

  router.get('/', controller.listFarmerSalesAndSettlements);

  return router;
}
