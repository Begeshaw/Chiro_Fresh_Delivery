import { Router } from 'express';
import { createFavoriteController } from '../controllers/favoriteController.js';
import { createAuthMiddleware, requireRole } from '../middleware/authMiddleware.js';

export function createFavoriteRoutes(getClient) {
  const router = Router();
  const requireAuth = createAuthMiddleware(getClient);
  const controller = createFavoriteController(getClient);

  router.use(requireAuth, requireRole(['customer']));

  router.get('/', controller.listFavorites);
  router.post('/', controller.addFavorite);
  router.delete('/:productId', controller.removeFavorite);

  return router;
}
