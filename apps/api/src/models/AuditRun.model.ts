import mongoose, { Schema, type Document, type Model } from 'mongoose';
import type { RunStatus } from '@flowpilot/shared';

export interface AuditRunDocument extends Document {
  _id: mongoose.Types.ObjectId;
  websiteId: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  trigger: 'scheduled' | 'manual';
  status: RunStatus;
  priority: number;
  runKey: string;
  attempts: number;
  maxAttempts: number;
  scheduledFor: Date;
  runAfter: Date;
  lockedAt: Date | null;
  lockExpiresAt: Date | null;
  startedAt: Date | null;
  finishedAt: Date | null;
  durationMs: number | null;
  error: string | null;
  overallScore: number | null;
  createdAt: Date;
  updatedAt: Date;
}

const auditRunSchema = new Schema<AuditRunDocument>(
  {
    websiteId: {
      type: Schema.Types.ObjectId,
      ref: 'Website',
      required: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    trigger: {
      type: String,
      enum: ['scheduled', 'manual'],
      required: true,
    },
    status: {
      type: String,
      enum: ['queued', 'running', 'succeeded', 'failed'],
      default: 'queued',
      required: true,
      index: true,
    },
    priority: {
      type: Number,
      default: 0,
      required: true,
    },
    runKey: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    attempts: { type: Number, default: 0, required: true },
    maxAttempts: { type: Number, default: 3, required: true },
    scheduledFor: { type: Date, required: true },
    runAfter: {
      type: Date,
      default: () => new Date(),
      required: true,
      index: true,
    },
    lockedAt: { type: Date, default: null },
    lockExpiresAt: { type: Date, default: null, index: true },
    startedAt: { type: Date, default: null },
    finishedAt: { type: Date, default: null },
    durationMs: { type: Number, default: null },
    error: { type: String, default: null },
    overallScore: { type: Number, default: null },
  },
  { timestamps: true }
);

auditRunSchema.index({ status: 1, runAfter: 1, priority: -1, createdAt: 1 });
auditRunSchema.index(
  { websiteId: 1, createdAt: -1 },
  { name: 'website_runs_by_created' }
);
// Guarantee at most one active (queued or running) audit job per website at a time
auditRunSchema.index(
  { websiteId: 1 },
  {
    name: 'uniq_active_run_per_website',
    unique: true,
    partialFilterExpression: { status: { $in: ['queued', 'running'] } },
  }
);

export const AuditRunModel: Model<AuditRunDocument> =
  mongoose.models.AuditRun ||
  mongoose.model<AuditRunDocument>('AuditRun', auditRunSchema);
