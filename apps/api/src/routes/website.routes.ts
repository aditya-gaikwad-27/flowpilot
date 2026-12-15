import { Router } from 'express';
import { createWebsiteSchema, updateWebsiteSchema } from '@flowpilot/shared';
import { websiteController } from '../controllers/website.controller';
import { requireAuth } from '../middleware/auth.middleware';
import { validateBody } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';

export const websiteRouter = Router();

websiteRouter.use(asyncHandler(requireAuth));

websiteRouter.get('/', asyncHandler(websiteController.list));
websiteRouter.post(
  '/',
  validateBody(createWebsiteSchema),
  asyncHandler(websiteController.create)
);
websiteRouter.get('/:id', asyncHandler(websiteController.getById));
websiteRouter.patch(
  '/:id',
  validateBody(updateWebsiteSchema),
  asyncHandler(websiteController.update)
);
websiteRouter.post('/:id/pause', asyncHandler(websiteController.pause));
websiteRouter.post('/:id/resume', asyncHandler(websiteController.resume));
websiteRouter.delete('/:id', asyncHandler(websiteController.remove));
