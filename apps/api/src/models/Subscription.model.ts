import mongoose, { Schema, type Document, type Model } from 'mongoose';
import type { PlanId, SubscriptionStatus } from '@flowpilot/shared';

export interface SubscriptionDocument extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  planId: PlanId;
  status: SubscriptionStatus;
  provider: 'razorpay' | 'mock';
  providerOrderId: string | null;
  providerPaymentId: string | null;
  providerSubscriptionId: string | null;
  pendingPlanId: PlanId | null;
  currentPeriodStart: Date | null;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  failureReason: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const subscriptionSchema = new Schema<SubscriptionDocument>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
      index: true,
    },
    planId: {
      type: String,
      enum: ['free', 'pro', 'business'],
      default: 'free',
      required: true,
    },
    status: {
      type: String,
      enum: ['active', 'cancelled', 'payment_failed', 'past_due'],
      default: 'active',
      required: true,
    },
    provider: {
      type: String,
      enum: ['razorpay', 'mock'],
      default: 'mock',
      required: true,
    },
    providerOrderId: { type: String, default: null },
    providerPaymentId: { type: String, default: null },
    providerSubscriptionId: { type: String, default: null },
    pendingPlanId: {
      type: String,
      enum: ['free', 'pro', 'business', null],
      default: null,
    },
    currentPeriodStart: { type: Date, default: null },
    currentPeriodEnd: { type: Date, default: null },
    cancelAtPeriodEnd: { type: Boolean, default: false },
    failureReason: { type: String, default: null },
  },
  { timestamps: true }
);

export const SubscriptionModel: Model<SubscriptionDocument> =
  mongoose.models.Subscription ||
  mongoose.model<SubscriptionDocument>('Subscription', subscriptionSchema);
