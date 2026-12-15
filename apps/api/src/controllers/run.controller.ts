import {
  PLANS,
  type AISuggestionsDto,
  type AuditReportDto,
} from '@flowpilot/shared';
import type { Response } from 'express';
import mongoose from 'mongoose';
import { toAuditRunDto, enqueueManualAudit } from '../jobs/scheduler.service';
import type { AuthenticatedRequest } from '../middleware/auth.middleware';
import { AISuggestionModel } from '../models/AISuggestion.model';
import { AuditReportModel } from '../models/AuditReport.model';
import { AuditRunModel } from '../models/AuditRun.model';
import { WebsiteModel } from '../models/Website.model';
import { billingService } from '../services/billing/billing.service';
import { AppError, sendSuccess } from '../utils/apiResponse';

export const runController = {
  async runNow(req: AuthenticatedRequest, res: Response): Promise<void> {
    const websiteId = String(req.params.id ?? '');
    if (!mongoose.Types.ObjectId.isValid(websiteId)) {
      throw new AppError(400, 'INVALID_ID', 'Invalid website ID');
    }
    const result = await enqueueManualAudit(
      websiteId,
      req.user!.id,
      req.user!.role
    );
    sendSuccess(res, result, 202);
  },

  async listWebsiteRuns(req: AuthenticatedRequest, res: Response): Promise<void> {
    const websiteId = String(req.params.id ?? '');
    if (!mongoose.Types.ObjectId.isValid(websiteId)) {
      throw new AppError(400, 'INVALID_ID', 'Invalid website ID');
    }

    const site = await WebsiteModel.findById(websiteId);
    if (!site) {
      throw new AppError(404, 'WEBSITE_NOT_FOUND', 'Website not found');
    }
    if (req.user!.role !== 'admin' && site.userId.toString() !== req.user!.id) {
      throw new AppError(403, 'FORBIDDEN', 'You do not have access to this website');
    }

    const limit = Math.min(Number(req.query.limit ?? 30) || 30, 100);
    const runs = await AuditRunModel.find({ websiteId })
      .sort({ createdAt: -1 })
      .limit(limit);

    sendSuccess(res, { runs: runs.map(toAuditRunDto) });
  },

  async getRunDetail(req: AuthenticatedRequest, res: Response): Promise<void> {
    const runId = String(req.params.runId ?? '');
    if (!mongoose.Types.ObjectId.isValid(runId)) {
      throw new AppError(400, 'INVALID_ID', 'Invalid run ID');
    }

    const run = await AuditRunModel.findById(runId);
    if (!run) {
      throw new AppError(404, 'RUN_NOT_FOUND', 'Audit run not found');
    }

    if (req.user!.role !== 'admin' && run.userId.toString() !== req.user!.id) {
      throw new AppError(403, 'FORBIDDEN', 'You do not have access to this audit run');
    }

    const [reportDoc, suggestionDoc, subData] = await Promise.all([
      AuditReportModel.findOne({ runId: run._id }),
      AISuggestionModel.findOne({ runId: run._id }),
      billingService.getMySubscription(run.userId.toString()),
    ]);

    const aiAllowed = PLANS[subData.subscription.planId].aiEnabled;

    const report: AuditReportDto | null = reportDoc
      ? {
          id: reportDoc._id.toString(),
          runId: reportDoc.runId.toString(),
          websiteId: reportDoc.websiteId.toString(),
          targetUrl: reportDoc.targetUrl,
          finalUrl: reportDoc.finalUrl,
          fetchedAt: reportDoc.fetchedAt.toISOString(),
          overallScore: reportDoc.overallScore,
          categoryScores: reportDoc.categoryScores,
          pagesCrawled: reportDoc.pagesCrawled,
          checks: reportDoc.checks,
          issues: reportDoc.issues,
        }
      : null;

    const suggestions: AISuggestionsDto | null =
      aiAllowed && suggestionDoc
        ? {
            id: suggestionDoc._id.toString(),
            runId: suggestionDoc.runId.toString(),
            websiteId: suggestionDoc.websiteId.toString(),
            provider: suggestionDoc.provider,
            model: suggestionDoc.modelName,
            isRuleBasedFallback: suggestionDoc.isRuleBasedFallback,
            summary: suggestionDoc.summary,
            suggestions: suggestionDoc.suggestions,
            createdAt: suggestionDoc.createdAt.toISOString(),
          }
        : null;

    sendSuccess(res, {
      run: toAuditRunDto(run),
      report,
      suggestions,
      aiAccessAllowed: aiAllowed,
    });
  },
};
