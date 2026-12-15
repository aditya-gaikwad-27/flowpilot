import mongoose, { Schema, type Document, type Model } from 'mongoose';

export interface EmailOutboxDocument extends Document {
  _id: mongoose.Types.ObjectId;
  to: string;
  subject: string;
  text: string;
  html: string;
  provider: 'mock' | 'smtp';
  metadata: Record<string, unknown>;
  createdAt: Date;
}

const emailOutboxSchema = new Schema<EmailOutboxDocument>(
  {
    to: { type: String, required: true, index: true },
    subject: { type: String, required: true },
    text: { type: String, required: true },
    html: { type: String, required: true },
    provider: { type: String, enum: ['mock', 'smtp'], required: true },
    metadata: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export const EmailOutboxModel: Model<EmailOutboxDocument> =
  mongoose.models.EmailOutbox ||
  mongoose.model<EmailOutboxDocument>('EmailOutbox', emailOutboxSchema);
