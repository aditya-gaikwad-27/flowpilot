import mongoose, { Schema, type Document, type Model } from 'mongoose';

export interface PasswordResetTokenDocument extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  tokenHash: string;
  expiresAt: Date;
  usedAt: Date | null;
  createdAt: Date;
}

const passwordResetTokenSchema = new Schema<PasswordResetTokenDocument>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    tokenHash: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    expiresAt: {
      type: Date,
      required: true,
      index: true,
    },
    usedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export const PasswordResetTokenModel: Model<PasswordResetTokenDocument> =
  mongoose.models.PasswordResetToken ||
  mongoose.model<PasswordResetTokenDocument>(
    'PasswordResetToken',
    passwordResetTokenSchema
  );
