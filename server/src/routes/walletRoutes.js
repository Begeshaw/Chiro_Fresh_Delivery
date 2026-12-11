import { Router } from 'express';
import { createWalletController } from '../controllers/walletController.js';
import { createAuthMiddleware } from '../middleware/authMiddleware.js';

export function createWalletRoutes(getClient) {
  const router = Router();
  const requireAuth = createAuthMiddleware(getClient);
  const controller = createWalletController(getClient);

  router.use(requireAuth);

  router.get('/', controller.getWallet);
  router.post('/topup', controller.topupTestWallet);

  return router;
}
