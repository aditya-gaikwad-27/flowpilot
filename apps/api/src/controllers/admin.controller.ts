import type { Response } from 'express';
import { z } from 'zod';
import { toAuditRunDto } from '../jobs/scheduler.service';
import type { AuthenticatedRequest } from '../middleware/auth.middleware';
import { AuditRunModel } from '../models/AuditRun.model';
import { UserModel } from '../models/User.model';
import { WebsiteModel } from '../models/Website.model';
import { authTokenRepository } from '../repositories/authToken.repository';
import { toPublicUser, userRepository } from '../repositories/user.repository';
import { toWebsiteDto } from '../repositories/website.repository';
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

  async overview(_req: AuthenticatedRequest, res: Response): Promise<void> {
    const [
      totalUsers,
      disabledUsers,
      totalWebsites,
      activeWebsites,
      totalRuns,
      queuedRuns,
      runningRuns,
      failedRuns,
      recentWebsites,
      recentRuns,
    ] = await Promise.all([
      UserModel.countDocuments(),
      UserModel.countDocuments({ isDisabled: true }),
      WebsiteModel.countDocuments(),
      WebsiteModel.countDocuments({ status: 'active' }),
      AuditRunModel.countDocuments(),
      AuditRunModel.countDocuments({ status: 'queued' }),
      AuditRunModel.countDocuments({ status: 'running' }),
      AuditRunModel.countDocuments({ status: 'failed' }),
      WebsiteModel.find().sort({ createdAt: -1 }).limit(20),
      AuditRunModel.find().sort({ createdAt: -1 }).limit(20),
    ]);

    sendSuccess(res, {
      stats: {
        totalUsers,
        disabledUsers,
        totalWebsites,
        activeWebsites,
        totalRuns,
        queuedRuns,
        runningRuns,
        failedRuns,
      },
      recentWebsites: recentWebsites.map(toWebsiteDto),
      recentRuns: recentRuns.map(toAuditRunDto),
    });
  },
};
