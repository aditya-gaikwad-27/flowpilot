import { Router } from 'express';
import { changePlanSchema, checkoutSchema } from '@flowpilot/shared';
import { billingController } from '../controllers/billing.controller';
import { requireAuth } from '../middleware/auth.middleware';
import { validateBody } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';

export const billingRouter = Router();

billingRouter.get('/plans', asyncHandler(billingController.listPlans));
billingRouter.post('/webhook', asyncHandler(billingController.webhook));

billingRouter.get(
  '/my-subscription',
  asyncHandler(requireAuth),
  asyncHandler(billingController.mySubscription)
);

billingRouter.post(
  '/checkout',
  asyncHandler(requireAuth),
  validateBody(checkoutSchema),
  asyncHandler(billingController.checkout)
);

billingRouter.post(
  '/change-plan',
  asyncHandler(requireAuth),
  validateBody(changePlanSchema),
  asyncHandler(billingController.changePlan)
);

billingRouter.post(
  '/cancel',
  asyncHandler(requireAuth),
  asyncHandler(billingController.cancel)
);

billingRouter.post(
  '/mock/complete',
  asyncHandler(requireAuth),
  asyncHandler(billingController.mockComplete)
);

billingRouter.post(
  '/razorpay/verify',
  asyncHandler(requireAuth),
  asyncHandler(billingController.razorpayVerify)
);
