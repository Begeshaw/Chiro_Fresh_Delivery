import { Router } from 'express';
import { createPaymentController } from '../controllers/paymentController.js';
import { createAuthMiddleware, requireRole } from '../middleware/authMiddleware.js';

export function createPaymentRoutes(getClient, chapaClient) {
  const router = Router();
  const requireAuth = createAuthMiddleware(getClient);
  const controller = createPaymentController(getClient, chapaClient);

  // Public webhook verified via HMAC signature + Chapa /verify endpoint
  router.post('/chapa/webhook', controller.chapaWebhook);

  router.post('/chapa/initialize', requireAuth, requireRole(['customer']), controller.initializeChapa);
  router.post('/chapa/verify/:tx_ref', requireAuth, controller.verifyChapaPayment);
  router.post('/wallet', requireAuth, requireRole(['customer']), controller.payWithWallet);

  return router;
}
