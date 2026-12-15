import { Router } from 'express';
import { runController } from '../controllers/run.controller';
import { requireAuth } from '../middleware/auth.middleware';
import { asyncHandler } from '../utils/asyncHandler';

export const runRouter = Router();

runRouter.use(asyncHandler(requireAuth));

runRouter.get('/:runId', asyncHandler(runController.getRunDetail));
