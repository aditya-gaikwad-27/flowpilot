import crypto from 'crypto';
import { PLANS, type PlanId } from '@flowpilot/shared';
import { AppError } from '../../utils/apiResponse';
import { timingSafeEqualHex } from '../../utils/crypto';
import type {
  BillingEventType,
  BillingProvider,
  CheckoutSession,
  NormalizedBillingEvent,
} from './billingProvider';

const MOCK_WEBHOOK_SECRET = 'flowpilot-mock-webhook-secret';

export interface MockWebhookPayload {
  eventId: string;
  eventType: BillingEventType;
  userId: string;
  planId?: PlanId;
  orderId?: string;
  paymentId?: string;
  reason?: string;
  immediateCancel?: boolean;
}

export class MockBillingProvider implements BillingProvider {
  public readonly providerName = 'mock' as const;

  async createCheckout(input: {
    userId: string;
    userEmail: string;
    planId: PlanId;
  }): Promise<CheckoutSession> {
    const plan = PLANS[input.planId];
    const orderId = `mock_order_${crypto.randomUUID()}`;
    return {
      mode: 'mock',
      orderId,
      planId: input.planId,
      amountInr: plan.priceInr,
      amountPaise: plan.priceInr * 100,
      currency: 'INR',
    };
  }

  signPayload(rawBody: Buffer): string {
    return crypto
      .createHmac('sha256', MOCK_WEBHOOK_SECRET)
      .update(rawBody)
      .digest('hex');
  }

  verifyWebhook(
    rawBody: Buffer,
    signatureHeader: string | undefined
  ): NormalizedBillingEvent {
    if (!signatureHeader) {
      throw new AppError(
        401,
        'INVALID_WEBHOOK_SIGNATURE',
        'Missing webhook signature'
      );
    }

    const expected = this.signPayload(rawBody);
    if (!timingSafeEqualHex(signatureHeader, expected)) {
      throw new AppError(
        401,
        'INVALID_WEBHOOK_SIGNATURE',
        'Invalid webhook signature'
      );
    }

    let payload: MockWebhookPayload;
    try {
      payload = JSON.parse(rawBody.toString('utf8')) as MockWebhookPayload;
    } catch {
      throw new AppError(400, 'INVALID_PAYLOAD', 'Malformed webhook JSON');
    }

    if (!payload.eventId || !payload.eventType || !payload.userId) {
      throw new AppError(400, 'INVALID_PAYLOAD', 'Incomplete webhook event');
    }

    return {
      eventId: payload.eventId,
      provider: 'mock',
      eventType: payload.eventType,
      userId: payload.userId,
      planId: payload.planId,
      orderId: payload.orderId,
      paymentId: payload.paymentId,
      reason: payload.reason,
      // Mock billing has no external recurring period, so cancellation reverts immediately
      currentPeriodEnd: null,
      immediateCancel: payload.immediateCancel ?? true,
      rawSummary: {
        eventType: payload.eventType,
        planId: payload.planId,
        orderId: payload.orderId,
      },
    };
  }
}
