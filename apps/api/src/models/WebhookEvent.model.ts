import mongoose, { Schema, type Document, type Model } from 'mongoose';

export interface WebhookEventDocument extends Document {
  _id: mongoose.Types.ObjectId;
  eventId: string;
  provider: 'razorpay' | 'mock';
  eventType: string;
  processedAt: Date;
  payloadSummary: Record<string, unknown>;
}

const webhookEventSchema = new Schema<WebhookEventDocument>(
  {
    eventId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    provider: {
      type: String,
      enum: ['razorpay', 'mock'],
      required: true,
    },
    eventType: {
      type: String,
      required: true,
    },
    processedAt: {
      type: Date,
      default: () => new Date(),
      required: true,
    },
    payloadSummary: {
      type: Schema.Types.Mixed,
      default: {},
    },
  },
  { timestamps: false }
);

export const WebhookEventModel: Model<WebhookEventDocument> =
  mongoose.models.WebhookEvent ||
  mongoose.model<WebhookEventDocument>('WebhookEvent', webhookEventSchema);
