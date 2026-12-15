import { Router } from 'express';
import { adminController } from '../controllers/admin.controller';
import { requireAuth, requireRole } from '../middleware/auth.middleware';
import { asyncHandler } from '../utils/asyncHandler';

export const adminRouter = Router();

adminRouter.use(asyncHandler(requireAuth), requireRole('admin'));

adminRouter.get('/users', asyncHandler(adminController.listUsers));
adminRouter.patch('/users/:id/status', asyncHandler(adminController.updateUserStatus));
adminRouter.get('/overview', asyncHandler(adminController.overview));
