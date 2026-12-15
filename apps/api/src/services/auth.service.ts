import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import type { PublicUser, UserRole } from '@flowpilot/shared';
import { env } from '../config/env';
import { RefreshTokenModel } from '../models/RefreshToken.model';
import { authTokenRepository } from '../repositories/authToken.repository';
import { subscriptionRepository } from '../repositories/subscription.repository';
import { toPublicUser, userRepository } from '../repositories/user.repository';
import { AppError } from '../utils/apiResponse';
import { generateRandomToken, sha256 } from '../utils/crypto';
import { emailService } from './email.service';

export interface AccessTokenPayload {
  sub: string;
  email: string;
  role: UserRole;
}

export interface AuthSessionResult {
  user: PublicUser;
  accessToken: string;
  refreshToken: string;
}

const BCRYPT_ROUNDS = 10;

function signAccessToken(payload: AccessTokenPayload): string {
  return jwt.sign(payload, env.JWT_ACCESS_SECRET, {
    expiresIn: env.JWT_ACCESS_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
}

function refreshExpiryDate(): Date {
  return new Date(Date.now() + env.JWT_REFRESH_EXPIRES_DAYS * 86400 * 1000);
}

async function issueSession(
  userId: string,
  email: string,
  role: UserRole,
  familyId = crypto.randomUUID()
): Promise<{ accessToken: string; refreshToken: string }> {
  const accessToken = signAccessToken({ sub: userId, email, role });
  const refreshToken = generateRandomToken(48);
  await authTokenRepository.createRefreshToken({
    userId,
    familyId,
    tokenHash: sha256(refreshToken),
    expiresAt: refreshExpiryDate(),
  });
  return { accessToken, refreshToken };
}

export const authService = {
  async signup(input: {
    name: string;
    email: string;
    password: string;
  }): Promise<AuthSessionResult> {
    const existing = await userRepository.findByEmail(input.email);
    if (existing) {
      throw new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists');
    }

    const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
    const user = await userRepository.create({
      email: input.email,
      name: input.name,
      passwordHash,
      role: 'user',
    });

    await subscriptionRepository.ensureForUser(
      user._id.toString(),
      env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET ? 'razorpay' : 'mock',
      'free'
    );

    const tokens = await issueSession(user._id.toString(), user.email, user.role);
    return {
      user: toPublicUser(user),
      ...tokens,
    };
  },

  async login(input: {
    email: string;
    password: string;
  }): Promise<AuthSessionResult> {
    const user = await userRepository.findByEmail(input.email);
    if (!user) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    const valid = await bcrypt.compare(input.password, user.passwordHash);
    if (!valid) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    if (user.isDisabled) {
      throw new AppError(
        403,
        'ACCOUNT_DISABLED',
        'Your account has been disabled by an administrator'
      );
    }

    const tokens = await issueSession(user._id.toString(), user.email, user.role);
    return {
      user: toPublicUser(user),
      ...tokens,
    };
  },

  async refresh(rawRefreshToken: string): Promise<AuthSessionResult> {
    if (!rawRefreshToken) {
      throw new AppError(401, 'MISSING_REFRESH_TOKEN', 'Refresh token is required');
    }

    const tokenHash = sha256(rawRefreshToken);
    const tokenDoc = await authTokenRepository.findRefreshByHash(tokenHash);
    if (!tokenDoc) {
      throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Invalid refresh token');
    }

    const user = await userRepository.findById(tokenDoc.userId.toString());
    if (!user) {
      await authTokenRepository.revokeRefreshFamily(tokenDoc.familyId);
      throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'User no longer exists');
    }

    if (user.isDisabled) {
      await authTokenRepository.revokeAllUserRefreshTokens(user._id.toString());
      throw new AppError(
        403,
        'ACCOUNT_DISABLED',
        'Your account has been disabled by an administrator'
      );
    }

    // Reuse detection: any already-revoked token presented again revokes its entire family
    if (tokenDoc.revokedAt !== null) {
      await authTokenRepository.revokeRefreshFamily(tokenDoc.familyId);
      throw new AppError(
        401,
        'TOKEN_REUSE_DETECTED',
        'Refresh token reuse detected; session family revoked'
      );
    }

    if (tokenDoc.expiresAt.getTime() <= Date.now()) {
      await authTokenRepository.revokeRefreshFamily(tokenDoc.familyId);
      throw new AppError(401, 'REFRESH_TOKEN_EXPIRED', 'Refresh token has expired');
    }

    const newRefreshToken = generateRandomToken(48);
    const newHash = sha256(newRefreshToken);

    // Atomic rotation prevents race conditions on concurrent refresh requests
    const rotated = await RefreshTokenModel.findOneAndUpdate(
      { _id: tokenDoc._id, revokedAt: null },
      { $set: { revokedAt: new Date(), replacedByTokenHash: newHash } }
    );

    if (!rotated) {
      await authTokenRepository.revokeRefreshFamily(tokenDoc.familyId);
      throw new AppError(
        401,
        'TOKEN_REUSE_DETECTED',
        'Refresh token reuse detected; session family revoked'
      );
    }

    await authTokenRepository.createRefreshToken({
      userId: user._id.toString(),
      familyId: tokenDoc.familyId,
      tokenHash: newHash,
      expiresAt: refreshExpiryDate(),
    });

    const accessToken = signAccessToken({
      sub: user._id.toString(),
      email: user.email,
      role: user.role,
    });

    return {
      user: toPublicUser(user),
      accessToken,
      refreshToken: newRefreshToken,
    };
  },

  async logout(rawRefreshToken: string | undefined): Promise<void> {
    if (!rawRefreshToken) {
      return;
    }
    const tokenDoc = await authTokenRepository.findRefreshByHash(
      sha256(rawRefreshToken)
    );
    if (tokenDoc) {
      await authTokenRepository.revokeRefreshFamily(tokenDoc.familyId);
    }
  },

  async forgotPassword(email: string): Promise<void> {
    const user = await userRepository.findByEmail(email);
    if (!user || user.isDisabled) {
      return;
    }

    const rawToken = generateRandomToken(32);
    const expiresAt = new Date(
      Date.now() + env.PASSWORD_RESET_EXPIRES_MINUTES * 60 * 1000
    );

    await authTokenRepository.createPasswordResetToken({
      userId: user._id.toString(),
      tokenHash: sha256(rawToken),
      expiresAt,
    });

    const resetUrl = `${env.FRONTEND_URL}/reset-password?token=${rawToken}`;
    await emailService.send({
      to: user.email,
      subject: 'Reset your FlowPilot password',
      text: `Reset your FlowPilot password using this link (expires in ${env.PASSWORD_RESET_EXPIRES_MINUTES} minutes): ${resetUrl}`,
      html: `<p>Reset your FlowPilot password using this link (expires in ${env.PASSWORD_RESET_EXPIRES_MINUTES} minutes):</p><p><a href="${resetUrl}">${resetUrl}</a></p>`,
      metadata:
        env.NODE_ENV === 'production' ? {} : { resetUrl, token: rawToken },
    });
  },

  async resetPassword(rawToken: string, newPassword: string): Promise<void> {
    const tokenHash = sha256(rawToken);
    const resetDoc = await authTokenRepository.findValidPasswordResetByHash(
      tokenHash
    );
    if (!resetDoc) {
      throw new AppError(
        400,
        'INVALID_RESET_TOKEN',
        'Password reset token is invalid or has expired'
      );
    }

    const user = await userRepository.findById(resetDoc.userId.toString());
    if (!user) {
      throw new AppError(404, 'USER_NOT_FOUND', 'User account not found');
    }

    const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    await userRepository.updatePasswordHash(user._id.toString(), passwordHash);
    await authTokenRepository.markPasswordResetUsed(resetDoc._id.toString());
    // Revoke all active refresh sessions after password reset
    await authTokenRepository.revokeAllUserRefreshTokens(user._id.toString());
  },

  async getMe(userId: string): Promise<PublicUser> {
    const user = await userRepository.findById(userId);
    if (!user) {
      throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
    }
    return toPublicUser(user);
  },

  verifyAccessToken(token: string): AccessTokenPayload {
    try {
      return jwt.verify(token, env.JWT_ACCESS_SECRET) as AccessTokenPayload;
    } catch {
      throw new AppError(401, 'UNAUTHORIZED', 'Invalid or expired access token');
    }
  },
};
