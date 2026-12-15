import mongoose, { Schema, type Document, type Model } from 'mongoose';
import type {
  AuditCategoryScores,
  AuditCheckResult,
  AuditIssue,
  CrawledPageSummary,
} from '@flowpilot/shared';

export interface AuditReportDocument extends Document {
  _id: mongoose.Types.ObjectId;
  runId: mongoose.Types.ObjectId;
  websiteId: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  targetUrl: string;
  finalUrl: string;
  fetchedAt: Date;
  overallScore: number;
  categoryScores: AuditCategoryScores;
  pagesCrawled: CrawledPageSummary[];
  checks: AuditCheckResult[];
  issues: AuditIssue[];
  createdAt: Date;
}

const auditReportSchema = new Schema<AuditReportDocument>(
  {
    runId: {
      type: Schema.Types.ObjectId,
      ref: 'AuditRun',
      required: true,
      unique: true,
      index: true,
    },
    websiteId: {
      type: Schema.Types.ObjectId,
      ref: 'Website',
      required: true,
      index: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    targetUrl: { type: String, required: true },
    finalUrl: { type: String, required: true },
    fetchedAt: { type: Date, required: true },
    overallScore: { type: Number, required: true },
    categoryScores: { type: Schema.Types.Mixed, required: true },
    pagesCrawled: { type: [Object], default: [] },
    checks: { type: [Object], default: [] },
    issues: { type: [Object], default: [] },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export const AuditReportModel: Model<AuditReportDocument> =
  mongoose.models.AuditReport ||
  mongoose.model<AuditReportDocument>('AuditReport', auditReportSchema);
