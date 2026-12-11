import { Router } from 'express';
import { createKebeleController } from '../controllers/kebeleController.js';

export function createKebeleRoutes(getClient, checkConfigured) {
  const router = Router();
  const controller = createKebeleController(getClient, checkConfigured);

  router.get('/', controller.listActiveKebeles);

  return router;
}
