import { Router } from 'express';
import { createProductController } from '../controllers/productController.js';
import { createAuthMiddleware, requireRole } from '../middleware/authMiddleware.js';

export function createProductRoutes(getClient, checkConfigured) {
  const router = Router();
  const controller = createProductController(getClient, checkConfigured);

  router.get('/', controller.listPublicProducts);
  router.get('/market-prices', controller.getMarketPriceBoard);
  router.get('/:id', controller.getPublicProduct);

  return router;
}

export function createFarmerProductRoutes(getClient, checkConfigured) {
  const router = Router();
  const requireAuth = createAuthMiddleware(getClient);
  const controller = createProductController(getClient, checkConfigured);

  router.use(requireAuth, requireRole(['farmer']));

  router.get('/', controller.listMyProducts);
  router.post('/upload-url', controller.createUploadUrl);
  router.post('/', controller.createProduct);
  router.patch('/:id', controller.updateProduct);
  router.delete('/:id', controller.deleteProduct);

  return router;
}
