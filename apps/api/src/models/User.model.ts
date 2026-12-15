import mongoose, { Schema, type Document, type Model } from 'mongoose';
import type { PlanId, SubscriptionStatus, UserRole } from '@flowpilot/shared';

export interface UserDocument extends Document {
  _id: mongoose.Types.ObjectId;
  email: string;
  name: string;
  passwordHash: string;
  role: UserRole;
  isDisabled: boolean;
  planId: PlanId;
  subscriptionStatus: SubscriptionStatus;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<UserDocument>(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    passwordHash: {
      type: String,
      required: true,
    },
    role: {
      type: String,
      enum: ['user', 'admin'],
      default: 'user',
      required: true,
    },
    isDisabled: {
      type: Boolean,
      default: false,
      required: true,
    },
    planId: {
      type: String,
      enum: ['free', 'pro', 'business'],
      default: 'free',
      required: true,
    },
    subscriptionStatus: {
      type: String,
      enum: ['active', 'cancelled', 'payment_failed', 'past_due'],
      default: 'active',
      required: true,
    },
  },
  { timestamps: true }
);

export const UserModel: Model<UserDocument> =
  mongoose.models.User || mongoose.model<UserDocument>('User', userSchema);
