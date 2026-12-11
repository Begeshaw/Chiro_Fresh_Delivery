import { Router } from 'express';
import { createAdminUserController } from '../controllers/adminUserController.js';
import { createAdminManagementController } from '../controllers/adminManagementController.js';
import { createAuthMiddleware, requireRole } from '../middleware/authMiddleware.js';

export function createAdminRoutes(getClient) {
  const router = Router();
  const requireAuth = createAuthMiddleware(getClient);
  const userController = createAdminUserController(getClient);
  const mgmtController = createAdminManagementController(getClient);

  router.use(requireAuth, requireRole(['admin']));

  // User approvals
  router.get('/users', userController.listUsers);
  router.patch('/users/:id/status', userController.updateUserApproval);

  // Categories & Kebeles
  router.get('/categories', mgmtController.listCategories);
  router.post('/categories', mgmtController.createCategory);
  router.patch('/categories/:id', mgmtController.updateCategory);

  router.get('/kebeles', mgmtController.listKebeles);
  router.post('/kebeles', mgmtController.createKebele);
  router.patch('/kebeles/:id', mgmtController.updateKebele);

  // Orders, Reports, Settlements & Feedback
  router.get('/orders', mgmtController.listAllOrders);
  router.get('/reports', mgmtController.getReports);
  router.get('/settlements', mgmtController.listSettlements);
  router.post('/settlements', mgmtController.createSettlement);
  router.patch('/settlements/:id/pay', mgmtController.markSettlementPaid);
  router.get('/feedback', mgmtController.listFeedback);

  return router;
}
