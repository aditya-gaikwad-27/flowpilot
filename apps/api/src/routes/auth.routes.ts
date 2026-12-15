import { Router } from 'express';
import {
  forgotPasswordSchema,
  loginSchema,
  resetPasswordSchema,
  signupSchema,
} from '@flowpilot/shared';
import { env } from '../config/env';
import { authController } from '../controllers/auth.controller';
import { requireAuth, verifyTrustedOrigin } from '../middleware/auth.middleware';
import { authRateLimiter } from '../middleware/rateLimit';
import { validateBody } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';

export const authRouter = Router();

authRouter.post(
  '/signup',
  authRateLimiter,
  validateBody(signupSchema),
  asyncHandler(authController.signup)
);

authRouter.post(
  '/login',
  authRateLimiter,
  validateBody(loginSchema),
  asyncHandler(authController.login)
);

authRouter.post(
  '/refresh',
  verifyTrustedOrigin,
  asyncHandler(authController.refresh)
);

authRouter.post(
  '/logout',
  verifyTrustedOrigin,
  asyncHandler(authController.logout)
);

authRouter.post(
  '/forgot-password',
  authRateLimiter,
  validateBody(forgotPasswordSchema),
  asyncHandler(authController.forgotPassword)
);

authRouter.post(
  '/reset-password',
  authRateLimiter,
  validateBody(resetPasswordSchema),
  asyncHandler(authController.resetPassword)
);

authRouter.get(
  '/me',
  asyncHandler(requireAuth),
  asyncHandler(authController.me)
);

if (env.NODE_ENV !== 'production') {
  authRouter.get('/dev-outbox', asyncHandler(authController.devOutbox));
}
