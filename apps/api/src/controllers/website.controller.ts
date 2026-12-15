import type { Response } from 'express';
import type { AuthenticatedRequest } from '../middleware/auth.middleware';
import { websiteService } from '../services/website.service';
import { sendSuccess } from '../utils/apiResponse';

export const websiteController = {
  async list(req: AuthenticatedRequest, res: Response): Promise<void> {
    const websites = await websiteService.listWebsites(req.user!.id);
    sendSuccess(res, { websites });
  },

  async getById(req: AuthenticatedRequest, res: Response): Promise<void> {
    const website = await websiteService.getWebsite(
      String(req.params.id ?? ''),
      req.user!.id,
      req.user!.role
    );
    sendSuccess(res, { website });
  },

  async create(req: AuthenticatedRequest, res: Response): Promise<void> {
    const website = await websiteService.createWebsite(req.user!.id, req.body);
    sendSuccess(res, { website }, 201);
  },

  async update(req: AuthenticatedRequest, res: Response): Promise<void> {
    const website = await websiteService.updateWebsite(
      String(req.params.id ?? ''),
      req.user!.id,
      req.user!.role,
      req.body
    );
    sendSuccess(res, { website });
  },

  async pause(req: AuthenticatedRequest, res: Response): Promise<void> {
    const website = await websiteService.pauseWebsite(
      String(req.params.id ?? ''),
      req.user!.id,
      req.user!.role
    );
    sendSuccess(res, { website });
  },

  async resume(req: AuthenticatedRequest, res: Response): Promise<void> {
    const website = await websiteService.resumeWebsite(
      String(req.params.id ?? ''),
      req.user!.id,
      req.user!.role
    );
    sendSuccess(res, { website });
  },

  async remove(req: AuthenticatedRequest, res: Response): Promise<void> {
    await websiteService.deleteWebsite(
      String(req.params.id ?? ''),
      req.user!.id,
      req.user!.role
    );
    sendSuccess(res, { deleted: true });
  },
};
