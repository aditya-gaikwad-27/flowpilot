import mongoose, { Schema, type Document, type Model } from 'mongoose';
import type {
  RunStatus,
  ScheduleIntervalMinutes,
  WebsiteStatus,
} from '@flowpilot/shared';

export interface WebsiteDocument extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  name: string;
  originalUrl: string;
  normalizedUrl: string;
  status: WebsiteStatus;
  scheduleIntervalMinutes: ScheduleIntervalMinutes;
  nextRunAt: Date | null;
  lastRunAt: Date | null;
  lastRunStatus: RunStatus | null;
  lastScore: number | null;
  createdAt: Date;
  updatedAt: Date;
}

const websiteSchema = new Schema<WebsiteDocument>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    originalUrl: {
      type: String,
      required: true,
      trim: true,
    },
    normalizedUrl: {
      type: String,
      required: true,
      trim: true,
    },
    status: {
      type: String,
      enum: ['active', 'paused', 'paused_by_plan'],
      default: 'active',
      required: true,
      index: true,
    },
    scheduleIntervalMinutes: {
      type: Number,
      enum: [15, 60, 360, 1440],
      default: 1440,
      required: true,
    },
    nextRunAt: {
      type: Date,
      default: () => new Date(),
      index: true,
    },
    lastRunAt: { type: Date, default: null },
    lastRunStatus: {
      type: String,
      enum: ['queued', 'running', 'succeeded', 'failed', null],
      default: null,
    },
    lastScore: { type: Number, default: null },
  },
  { timestamps: true }
);

// Prevent duplicate normalized URL per user while allowing multiple users to track the same site
websiteSchema.index({ userId: 1, normalizedUrl: 1 }, { unique: true });

export const WebsiteModel: Model<WebsiteDocument> =
  mongoose.models.Website ||
  mongoose.model<WebsiteDocument>('Website', websiteSchema);
