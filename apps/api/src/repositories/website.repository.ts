import type { WebsiteDto } from '@flowpilot/shared';
import { AISuggestionModel } from '../models/AISuggestion.model';
import { AuditReportModel } from '../models/AuditReport.model';
import { AuditRunModel } from '../models/AuditRun.model';
import { WebsiteModel, type WebsiteDocument } from '../models/Website.model';

export function toWebsiteDto(doc: WebsiteDocument): WebsiteDto {
  return {
    id: doc._id.toString(),
    userId: doc.userId.toString(),
    name: doc.name,
    originalUrl: doc.originalUrl,
    normalizedUrl: doc.normalizedUrl,
    status: doc.status,
    scheduleIntervalMinutes: doc.scheduleIntervalMinutes,
    nextRunAt: doc.nextRunAt ? doc.nextRunAt.toISOString() : null,
    lastRunAt: doc.lastRunAt ? doc.lastRunAt.toISOString() : null,
    lastRunStatus: doc.lastRunStatus,
    lastScore: doc.lastScore,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export const websiteRepository = {
  async findById(id: string): Promise<WebsiteDocument | null> {
    return WebsiteModel.findById(id);
  },

  async findByUserId(userId: string): Promise<WebsiteDocument[]> {
    return WebsiteModel.find({ userId }).sort({ createdAt: -1 });
  },

  async countByUserId(userId: string): Promise<number> {
    return WebsiteModel.countDocuments({ userId });
  },

  async countActiveByUserId(userId: string): Promise<number> {
    return WebsiteModel.countDocuments({ userId, status: 'active' });
  },

  async findByUserAndNormalizedUrl(
    userId: string,
    normalizedUrl: string
  ): Promise<WebsiteDocument | null> {
    return WebsiteModel.findOne({ userId, normalizedUrl });
  },

  async deleteWithAllDependents(websiteId: string): Promise<void> {
    await Promise.all([
      AuditRunModel.deleteMany({ websiteId }),
      AuditReportModel.deleteMany({ websiteId }),
      AISuggestionModel.deleteMany({ websiteId }),
      WebsiteModel.deleteOne({ _id: websiteId }),
    ]);
  },

  async cancelQueuedScheduledRuns(websiteId: string): Promise<void> {
    await AuditRunModel.deleteMany({
      websiteId,
      status: 'queued',
      trigger: 'scheduled',
    });
  },
};
