import type { Response } from 'express';
import { z } from 'zod';
import type { AuthenticatedRequest } from '../middleware/auth.middleware';
import { authTokenRepository } from '../repositories/authToken.repository';
import { toPublicUser, userRepository } from '../repositories/user.repository';
import { AppError, sendSuccess } from '../utils/apiResponse';

const updateUserStatusSchema = z.object({
  isDisabled: z.boolean(),
});

export const adminController = {
  async listUsers(req: AuthenticatedRequest, res: Response): Promise<void> {
    const limit = Math.min(Number(req.query.limit ?? 50) || 50, 100);
    const page = Math.max(Number(req.query.page ?? 1) || 1, 1);
    const skip = (page - 1) * limit;

    const { users, total } = await userRepository.listAll(limit, skip);
    sendSuccess(res, {
      users: users.map(toPublicUser),
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit) || 1,
      },
    });
  },

  async updateUserStatus(req: AuthenticatedRequest, res: Response): Promise<void> {
    const targetId = String(req.params.id ?? '');
    const { isDisabled } = updateUserStatusSchema.parse(req.body);

    if (req.user && req.user.id === targetId && isDisabled) {
      throw new AppError(
        400,
        'CANNOT_DISABLE_SELF',
        'Administrators cannot disable their own account'
      );
    }

    const updated = await userRepository.setDisabled(targetId, isDisabled);
    if (!updated) {
      throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
    }

    if (isDisabled) {
      await authTokenRepository.revokeAllUserRefreshTokens(targetId);
    }

    sendSuccess(res, { user: toPublicUser(updated) });
  },
};
