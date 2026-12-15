import type { PlanId, SubscriptionDto } from '@flowpilot/shared';
import {
  SubscriptionModel,
  type SubscriptionDocument,
} from '../models/Subscription.model';
import { WebhookEventModel } from '../models/WebhookEvent.model';

export function toSubscriptionDto(doc: SubscriptionDocument): SubscriptionDto {
  return {
    id: doc._id.toString(),
    userId: doc.userId.toString(),
    planId: doc.planId,
    status: doc.status,
    provider: doc.provider,
    ...(doc.providerSubscriptionId
      ? { providerSubscriptionId: doc.providerSubscriptionId }
      : {}),
    ...(doc.currentPeriodStart
      ? { currentPeriodStart: doc.currentPeriodStart.toISOString() }
      : {}),
    ...(doc.currentPeriodEnd
      ? { currentPeriodEnd: doc.currentPeriodEnd.toISOString() }
      : {}),
    cancelAtPeriodEnd: doc.cancelAtPeriodEnd,
    ...(doc.failureReason ? { failureReason: doc.failureReason } : {}),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export const subscriptionRepository = {
  async findByUserId(userId: string): Promise<SubscriptionDocument | null> {
    return SubscriptionModel.findOne({ userId });
  },

  async ensureForUser(
    userId: string,
    defaultProvider: 'razorpay' | 'mock',
    fallbackPlanId: PlanId = 'free'
  ): Promise<SubscriptionDocument> {
    const existing = await SubscriptionModel.findOne({ userId });
    if (existing) {
      return existing;
    }
    return SubscriptionModel.create({
      userId,
      planId: fallbackPlanId,
      status: 'active',
      provider: defaultProvider,
      cancelAtPeriodEnd: false,
    });
  },

  async recordWebhookEventIfNew(input: {
    eventId: string;
    provider: 'razorpay' | 'mock';
    eventType: string;
    payloadSummary: Record<string, unknown>;
  }): Promise<boolean> {
    try {
      await WebhookEventModel.create({
        eventId: input.eventId,
        provider: input.provider,
        eventType: input.eventType,
        processedAt: new Date(),
        payloadSummary: input.payloadSummary,
      });
      return true;
    } catch (err) {
      if (
        typeof err === 'object' &&
        err !== null &&
        'code' in err &&
        (err as { code?: number }).code === 11000
      ) {
        return false;
      }
      throw err;
    }
  },
};
