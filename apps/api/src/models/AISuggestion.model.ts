import mongoose, { Schema, type Document, type Model } from 'mongoose';
import type { AIProviderName, AISuggestionItem } from '@flowpilot/shared';

export interface AISuggestionDocument extends Document {
  _id: mongoose.Types.ObjectId;
  runId: mongoose.Types.ObjectId;
  websiteId: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  provider: AIProviderName;
  modelName: string;
  isRuleBasedFallback: boolean;
  summary: string;
  suggestions: AISuggestionItem[];
  createdAt: Date;
}

const aiSuggestionSchema = new Schema<AISuggestionDocument>(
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
    provider: {
      type: String,
      enum: ['groq', 'gemini', 'openrouter', 'rule-based-fallback'],
      required: true,
    },
    modelName: { type: String, required: true },
    isRuleBasedFallback: { type: Boolean, required: true },
    summary: { type: String, required: true },
    suggestions: { type: [Object], default: [] },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export const AISuggestionModel: Model<AISuggestionDocument> =
  mongoose.models.AISuggestion ||
  mongoose.model<AISuggestionDocument>('AISuggestion', aiSuggestionSchema);
