import crypto from 'crypto';
import { PLANS, PLAN_LIST, type PlanId, type SubscriptionDto } from '@flowpilot/shared';
import { env } from '../../config/env';
import { subscriptionRepository, toSubscriptionDto } from '../../repositories/subscription.repository';
import { userRepository } from '../../repositories/user.repository';
import { AppError } from '../../utils/apiResponse';
import { logger } from '../../utils/logger';
import type { BillingProvider, CheckoutSession, NormalizedBillingEvent } from './billingProvider';
import { MockBillingProvider, type MockWebhookPayload } from './mockBilling.provider';
import { reconcileUserWebsitesForPlan } from './planEnforcement.service';
import { RazorpayBillingProvider } from './razorpayBilling.provider';

function createBillingProvider(): BillingProvider {
  if (env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET) {
    return new RazorpayBillingProvider();
  }
  return new MockBillingProvider();
}

export const billingProvider: BillingProvider = createBillingProvider();
export const mockBillingProvider = new MockBillingProvider();
export const razorpayBillingProvider = new RazorpayBillingProvider();

export const billingService = {
  getProviderMode(): 'razorpay' | 'mock' {
    return billingProvider.providerName;
  },

  listPlans() {
    return {
      provider: billingProvider.providerName,
      plans: PLAN_LIST,
    };
  },

  async getMySubscription(userId: string): Promise<{
    subscription: SubscriptionDto;
    plan: (typeof PLANS)[PlanId];
    providerMode: 'razorpay' | 'mock';
  }> {
    const user = await userRepository.findById(userId);
    const sub = await subscriptionRepository.ensureForUser(
      userId,
      billingProvider.providerName,
      user?.planId ?? 'free'
    );

    // If subscription was cancelled at period end and the period has now elapsed, revert to free
    if (
      sub.status === 'cancelled' &&
      sub.cancelAtPeriodEnd &&
      sub.currentPeriodEnd &&
      sub.currentPeriodEnd.getTime() <= Date.now() &&
      sub.planId !== 'free'
    ) {
      sub.planId = 'free';
      sub.cancelAtPeriodEnd = false;
      sub.currentPeriodStart = null;
      sub.currentPeriodEnd = null;
      await sub.save();
      await userRepository.updatePlanSummary(userId, 'free', 'cancelled');
      await reconcileUserWebsitesForPlan(userId, 'free');
    }

    return {
      subscription: toSubscriptionDto(sub),
      plan: PLANS[sub.planId],
      providerMode: billingProvider.providerName,
    };
  },

  async createCheckout(input: {
    userId: string;
    userEmail: string;
    planId: PlanId;
  }): Promise<{
    immediate: boolean;
    checkout?: CheckoutSession;
    subscription?: SubscriptionDto;
  }> {
    if (input.planId === 'free') {
      const sub = await this.changePlanToFree(input.userId);
      return { immediate: true, subscription: sub };
    }

    const sub = await subscriptionRepository.ensureForUser(
      input.userId,
      billingProvider.providerName
    );

    const checkout = await billingProvider.createCheckout(input);
    sub.provider = billingProvider.providerName;
    sub.providerOrderId = checkout.orderId;
    sub.pendingPlanId = input.planId;
    await sub.save();

    return {
      immediate: false,
      checkout,
    };
  },

  async completeMockPayment(input: {
    userId: string;
    orderId: string;
    planId: PlanId;
    outcome: 'success' | 'failed';
    reason?: string;
  }) {
    if (billingProvider.providerName !== 'mock') {
      throw new AppError(
        400,
        'MOCK_DISABLED',
        'Mock checkout completion is only available when Razorpay keys are unset'
      );
    }

    const eventPayload: MockWebhookPayload = {
      eventId: `mock_evt_${crypto.randomUUID()}`,
      eventType: input.outcome === 'success' ? 'payment.succeeded' : 'payment.failed',
      userId: input.userId,
      planId: input.planId,
      orderId: input.orderId,
      paymentId: `mock_pay_${crypto.randomUUID().slice(0, 12)}`,
      reason:
        input.outcome === 'failed'
          ? input.reason || 'Mock payment declined by test card'
          : undefined,
    };

    const rawBody = Buffer.from(JSON.stringify(eventPayload), 'utf8');
    const signature = mockBillingProvider.signPayload(rawBody);
    return this.processWebhook('mock', rawBody, signature);
  },

  async verifyRazorpayCallback(input: {
    userId: string;
    orderId: string;
    paymentId: string;
    signature: string;
    planId: PlanId;
  }) {
    if (billingProvider.providerName !== 'razorpay') {
      throw new AppError(400, 'RAZORPAY_NOT_ENABLED', 'Razorpay is not active');
    }

    const valid = razorpayBillingProvider.verifyPaymentSignature({
      orderId: input.orderId,
      paymentId: input.paymentId,
      signature: input.signature,
    });
    if (!valid) {
      throw new AppError(
        401,
        'INVALID_PAYMENT_SIGNATURE',
        'Razorpay payment signature verification failed'
      );
    }

    return this.applyIdempotentEvent({
      eventId: `rzp_cb_${input.paymentId}`,
      provider: 'razorpay',
      eventType: 'payment.succeeded',
      userId: input.userId,
      planId: input.planId,
      orderId: input.orderId,
      paymentId: input.paymentId,
      currentPeriodEnd: new Date(Date.now() + 30 * 86400 * 1000),
      rawSummary: { source: 'checkout_callback', orderId: input.orderId },
    });
  },

  async cancelSubscription(userId: string): Promise<SubscriptionDto> {
    const sub = await subscriptionRepository.ensureForUser(
      userId,
      billingProvider.providerName
    );

    if (billingProvider.providerName === 'mock') {
      const eventPayload: MockWebhookPayload = {
        eventId: `mock_cancel_${crypto.randomUUID()}`,
        eventType: 'subscription.cancelled',
        userId,
        immediateCancel: !sub.currentPeriodEnd,
      };
      const rawBody = Buffer.from(JSON.stringify(eventPayload), 'utf8');
      const signature = mockBillingProvider.signPayload(rawBody);
      await this.processWebhook('mock', rawBody, signature);
    } else {
      await this.applyIdempotentEvent({
        eventId: `cancel_${userId}_${Date.now()}`,
        provider: sub.provider,
        eventType: 'subscription.cancelled',
        userId,
        currentPeriodEnd: sub.currentPeriodEnd,
        immediateCancel: !sub.currentPeriodEnd,
        rawSummary: { source: 'user_cancel' },
      });
    }

    const updated = await subscriptionRepository.ensureForUser(
      userId,
      billingProvider.providerName
    );
    return toSubscriptionDto(updated);
  },

  async changePlanToFree(userId: string): Promise<SubscriptionDto> {
    await this.applyIdempotentEvent({
      eventId: `plan_free_${userId}_${Date.now()}`,
      provider: billingProvider.providerName,
      eventType: 'plan.changed',
      userId,
      planId: 'free',
      rawSummary: { source: 'change_plan_to_free' },
    });
    const updated = await subscriptionRepository.ensureForUser(
      userId,
      billingProvider.providerName
    );
    return toSubscriptionDto(updated);
  },

  async processWebhook(
    providerHint: 'razorpay' | 'mock' | 'auto',
    rawBody: Buffer,
    signatureHeader: string | undefined
  ) {
    const provider: BillingProvider =
      providerHint === 'mock'
        ? mockBillingProvider
        : providerHint === 'razorpay'
          ? razorpayBillingProvider
          : billingProvider;

    const event = provider.verifyWebhook(rawBody, signatureHeader);
    return this.applyIdempotentEvent(event);
  },

  async applyIdempotentEvent(event: NormalizedBillingEvent): Promise<{
    duplicate: boolean;
    processed: boolean;
    subscription: SubscriptionDto | null;
  }> {
    const isNew = await subscriptionRepository.recordWebhookEventIfNew({
      eventId: event.eventId,
      provider: event.provider,
      eventType: event.eventType,
      payloadSummary: event.rawSummary,
    });

    if (!isNew) {
      logger.info('Duplicate billing event ignored', { eventId: event.eventId });
      const existingSub = await subscriptionRepository.findByUserId(event.userId);
      return {
        duplicate: true,
        processed: false,
        subscription: existingSub ? toSubscriptionDto(existingSub) : null,
      };
    }

    const sub = await subscriptionRepository.ensureForUser(
      event.userId,
      event.provider
    );

    if (
      event.eventType === 'payment.succeeded' ||
      event.eventType === 'plan.changed'
    ) {
      const targetPlan: PlanId =
        event.planId ?? sub.pendingPlanId ?? sub.planId ?? 'free';

      sub.planId = targetPlan;
      sub.status = 'active';
      sub.provider = event.provider;
      if (event.orderId) sub.providerOrderId = event.orderId;
      if (event.paymentId) sub.providerPaymentId = event.paymentId;
      if (event.subscriptionId) sub.providerSubscriptionId = event.subscriptionId;
      sub.pendingPlanId = null;
      sub.cancelAtPeriodEnd = false;
      sub.failureReason = null;

      if (targetPlan === 'free') {
        sub.currentPeriodStart = null;
        sub.currentPeriodEnd = null;
      } else {
        sub.currentPeriodStart = new Date();
        sub.currentPeriodEnd = event.currentPeriodEnd ?? null;
      }

      await sub.save();
      await userRepository.updatePlanSummary(event.userId, targetPlan, 'active');
      await reconcileUserWebsitesForPlan(event.userId, targetPlan);
    } else if (event.eventType === 'payment.failed') {
      // Keep previous plan untouched; only record payment_failed status & reason
      sub.status = 'payment_failed';
      sub.failureReason = event.reason || 'Payment failed';
      sub.pendingPlanId = null;
      await sub.save();
      await userRepository.updatePlanSummary(
        event.userId,
        sub.planId,
        'payment_failed'
      );
    } else if (event.eventType === 'subscription.cancelled') {
      const hasFuturePeriod =
        !event.immediateCancel &&
        sub.currentPeriodEnd !== null &&
        sub.currentPeriodEnd.getTime() > Date.now();

      if (hasFuturePeriod) {
        // Paid access continues until currentPeriodEnd
        sub.status = 'cancelled';
        sub.cancelAtPeriodEnd = true;
        await sub.save();
        await userRepository.updatePlanSummary(
          event.userId,
          sub.planId,
          'cancelled'
        );
      } else {
        // No active future period (e.g. mock mode): revert to Free immediately + downgrade
        sub.planId = 'free';
        sub.status = 'cancelled';
        sub.cancelAtPeriodEnd = false;
        sub.currentPeriodStart = null;
        sub.currentPeriodEnd = null;
        await sub.save();
        await userRepository.updatePlanSummary(event.userId, 'free', 'cancelled');
        await reconcileUserWebsitesForPlan(event.userId, 'free');
      }
    }

    return {
      duplicate: false,
      processed: true,
      subscription: toSubscriptionDto(sub),
    };
  },
};
