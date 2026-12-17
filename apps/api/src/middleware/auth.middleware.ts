import type { NextFunction, Request, Response } from 'express';
import type { PublicUser, UserRole } from '@flowpilot/shared';
import { env, getAllowedOrigins } from '../config/env';
import { toPublicUser, userRepository } from '../repositories/user.repository';
import { authService } from '../services/auth.service';
import { AppError } from '../utils/apiResponse';

export interface AuthenticatedRequest extends Request {
  user?: PublicUser;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    next(new AppError(401, 'UNAUTHORIZED', 'Missing bearer token'));
    return;
  }

  const token = header.slice('Bearer '.length).trim();
  const payload = authService.verifyAccessToken(token);
  const userDoc = await userRepository.findById(payload.sub);

  if (!userDoc) {
    next(new AppError(401, 'UNAUTHORIZED', 'Account no longer exists'));
    return;
  }

  if (userDoc.isDisabled) {
    next(
      new AppError(
        403,
        'ACCOUNT_DISABLED',
        'Your account has been disabled by an administrator'
      )
    );
    return;
  }

  req.user = toPublicUser(userDoc);
  next();
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (
    req: AuthenticatedRequest,
    _res: Response,
    next: NextFunction
  ): void => {
    if (!req.user) {
      next(new AppError(401, 'UNAUTHORIZED', 'Authentication required'));
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      next(new AppError(403, 'FORBIDDEN', 'Insufficient permissions'));
      return;
    }
    next();
  };
}

/**
 * CSRF protection for cookie-authenticated endpoints (/auth/refresh and /auth/logout).
 * Validates Origin (or Referer) against FRONTEND_URL when present, and requires it in production.
 */
export function verifyTrustedOrigin(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  const allowedOrigins = getAllowedOrigins();
  const originHeader = req.headers.origin;
  const refererHeader = req.headers.referer;

  if (originHeader) {
    if (!allowedOrigins.includes(originHeader)) {
      next(new AppError(403, 'INVALID_ORIGIN', 'Untrusted request origin'));
      return;
    }
    next();
    return;
  }

  if (refererHeader) {
    try {
      const refOrigin = new URL(refererHeader).origin;
      if (!allowedOrigins.includes(refOrigin)) {
        next(new AppError(403, 'INVALID_ORIGIN', 'Untrusted request referer'));
        return;
      }
      next();
      return;
    } catch {
      next(new AppError(403, 'INVALID_ORIGIN', 'Malformed referer header'));
      return;
    }
  }

  if (env.NODE_ENV === 'production') {
    next(new AppError(403, 'MISSING_ORIGIN', 'Origin header required'));
    return;
  }

  next();
}
