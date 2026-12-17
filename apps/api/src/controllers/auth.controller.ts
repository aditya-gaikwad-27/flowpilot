import type { CookieOptions, Request, Response } from 'express';
import { env, getAllowedOrigins } from '../config/env';
import type { AuthenticatedRequest } from '../middleware/auth.middleware';
import { authService } from '../services/auth.service';
import { listDevOutboxEmails } from '../services/email.service';
import { sendSuccess } from '../utils/apiResponse';

export const REFRESH_COOKIE_NAME = 'fp_refresh_token';

function refreshCookieOptions(): CookieOptions {
  const isProdSecure =
    env.COOKIE_SECURE ||
    (env.NODE_ENV === 'production' &&
      getAllowedOrigins().some((origin) => origin.startsWith('https://')));
  return {
    httpOnly: true,
    secure: isProdSecure,
    sameSite: isProdSecure ? 'none' : 'lax',
    path: '/api/v1/auth',
    maxAge: env.JWT_REFRESH_EXPIRES_DAYS * 86400 * 1000,
  };
}

function clearRefreshCookie(res: Response): void {
  const opts = refreshCookieOptions();
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: opts.httpOnly,
    secure: opts.secure,
    sameSite: opts.sameSite,
    path: opts.path,
  });
}

export const authController = {
  async signup(req: Request, res: Response): Promise<void> {
    const result = await authService.signup(req.body);
    res.cookie(REFRESH_COOKIE_NAME, result.refreshToken, refreshCookieOptions());
    sendSuccess(
      res,
      {
        user: result.user,
        accessToken: result.accessToken,
      },
      201
    );
  },

  async login(req: Request, res: Response): Promise<void> {
    const result = await authService.login(req.body);
    res.cookie(REFRESH_COOKIE_NAME, result.refreshToken, refreshCookieOptions());
    sendSuccess(res, {
      user: result.user,
      accessToken: result.accessToken,
    });
  },

  async refresh(req: Request, res: Response): Promise<void> {
    const rawRefresh = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
    try {
      const result = await authService.refresh(rawRefresh ?? '');
      res.cookie(REFRESH_COOKIE_NAME, result.refreshToken, refreshCookieOptions());
      sendSuccess(res, {
        user: result.user,
        accessToken: result.accessToken,
      });
    } catch (err) {
      clearRefreshCookie(res);
      throw err;
    }
  },

  async logout(req: Request, res: Response): Promise<void> {
    const rawRefresh = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
    await authService.logout(rawRefresh);
    clearRefreshCookie(res);
    sendSuccess(res, { loggedOut: true });
  },

  async forgotPassword(req: Request, res: Response): Promise<void> {
    await authService.forgotPassword(req.body.email);
    sendSuccess(res, {
      message:
        'If an account with that email exists, password reset instructions have been sent.',
    });
  },

  async resetPassword(req: Request, res: Response): Promise<void> {
    await authService.resetPassword(req.body.token, req.body.password);
    clearRefreshCookie(res);
    sendSuccess(res, {
      message: 'Password has been reset successfully. Please sign in again.',
    });
  },

  async me(req: AuthenticatedRequest, res: Response): Promise<void> {
    sendSuccess(res, { user: req.user });
  },

  async devOutbox(_req: Request, res: Response): Promise<void> {
    const emails = await listDevOutboxEmails(20);
    sendSuccess(res, { emails });
  },
};
