import type { PlanId, PublicUser, SubscriptionStatus, UserRole } from '@flowpilot/shared';
import { UserModel, type UserDocument } from '../models/User.model';

export function toPublicUser(doc: UserDocument): PublicUser {
  return {
    id: doc._id.toString(),
    email: doc.email,
    name: doc.name,
    role: doc.role,
    isDisabled: doc.isDisabled,
    planId: doc.planId,
    subscriptionStatus: doc.subscriptionStatus,
    createdAt: doc.createdAt.toISOString(),
  };
}

export const userRepository = {
  async findByEmail(email: string): Promise<UserDocument | null> {
    return UserModel.findOne({ email: email.toLowerCase().trim() });
  },

  async findById(id: string): Promise<UserDocument | null> {
    return UserModel.findById(id);
  },

  async create(input: {
    email: string;
    name: string;
    passwordHash: string;
    role?: UserRole;
  }): Promise<UserDocument> {
    return UserModel.create({
      email: input.email.toLowerCase().trim(),
      name: input.name.trim(),
      passwordHash: input.passwordHash,
      role: input.role ?? 'user',
      planId: 'free',
      subscriptionStatus: 'active',
    });
  },

  async updatePasswordHash(userId: string, passwordHash: string): Promise<void> {
    await UserModel.updateOne({ _id: userId }, { $set: { passwordHash } });
  },

  async updatePlanSummary(
    userId: string,
    planId: PlanId,
    subscriptionStatus: SubscriptionStatus
  ): Promise<UserDocument | null> {
    return UserModel.findByIdAndUpdate(
      userId,
      { $set: { planId, subscriptionStatus } },
      { new: true }
    );
  },

  async setDisabled(userId: string, isDisabled: boolean): Promise<UserDocument | null> {
    return UserModel.findByIdAndUpdate(
      userId,
      { $set: { isDisabled } },
      { new: true }
    );
  },

  async listAll(limit = 50, skip = 0): Promise<{ users: UserDocument[]; total: number }> {
    const [users, total] = await Promise.all([
      UserModel.find().sort({ createdAt: -1 }).skip(skip).limit(limit),
      UserModel.countDocuments(),
    ]);
    return { users, total };
  },
};
