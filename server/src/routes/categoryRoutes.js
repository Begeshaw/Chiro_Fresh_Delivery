import { Router } from 'express';
import { createCategoryController } from '../controllers/categoryController.js';

export function createCategoryRoutes(getClient, checkConfigured) {
  const router = Router();
  const controller = createCategoryController(getClient, checkConfigured);

  router.get('/', controller.listActiveCategories);

  return router;
}
