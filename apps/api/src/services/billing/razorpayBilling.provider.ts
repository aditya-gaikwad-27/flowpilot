import crypto from 'crypto';
import { PLANS, type PlanId } from '@flowpilot/shared';
import { env } from '../../config/env';
import { AppError } from '../../utils/apiResponse';
import { timingSafeEqualHex } from '../../utils/crypto';
import type {
  BillingProvider,
  CheckoutSession,
  NormalizedBillingEvent,
} from './billingProvider';

interface RazorpayWebhookBody {
  id?: string;
  event?: string;
  payload?: {
    payment?: {
      entity?: {
        id?: string;
        order_id?: string;
        error_description?: string;
        notes?: Record<string, string>;
      };
    };
    order?: {
      entity?: {
        id?: string;
        notes?: Record<string, string>;
      };
    };
    subscription?: {
      entity?: {
        id?: string;
        current_end?: number;
        notes?: Record<string, string>;
      };
    };
  };
}

export class RazorpayBillingProvider implements BillingProvider {
  public readonly providerName = 'razorpay' as const;

  async createCheckout(input: {
    userId: string;
    userEmail: string;
    planId: PlanId;
  }): Promise<CheckoutSession> {
    const plan = PLANS[input.planId];
    const amountPaise = plan.priceInr * 100;
    const auth = Buffer.from(
      `${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`
    ).toString('base64');

    const response = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency: 'INR',
        receipt: `fp_${input.userId.slice(-8)}_${Date.now()}`,
        notes: {
          userId: input.userId,
          userEmail: input.userEmail,
          planId: input.planId,
        },
      }),
    });

    if (!response.ok) {
      const errBody = await response.text();
      throw new AppError(
        502,
        'RAZORPAY_ORDER_FAILED',
        `Razorpay order creation failed: ${errBody}`
      );
    }

    const data = (await response.json()) as { id: string };
    return {
      mode: 'razorpay',
      orderId: data.id,
      planId: input.planId,
      amountInr: plan.priceInr,
      amountPaise,
      currency: 'INR',
      keyId: env.RAZORPAY_KEY_ID,
    };
  }

  verifyPaymentSignature(input: {
    orderId: string;
    paymentId: string;
    signature: string;
  }): boolean {
    const expected = crypto
      .createHmac('sha256', env.RAZORPAY_KEY_SECRET)
      .update(`${input.orderId}|${input.paymentId}`)
      .digest('hex');
    return timingSafeEqualHex(input.signature, expected);
  }

  verifyWebhook(
    rawBody: Buffer,
    signatureHeader: string | undefined
  ): NormalizedBillingEvent {
    if (!env.RAZORPAY_WEBHOOK_SECRET) {
      throw new AppError(
        500,
        'WEBHOOK_SECRET_NOT_CONFIGURED',
        'RAZORPAY_WEBHOOK_SECRET is not configured'
      );
    }
    if (!signatureHeader) {
      throw new AppError(
        401,
        'INVALID_WEBHOOK_SIGNATURE',
        'Missing X-Razorpay-Signature header'
      );
    }

    const expected = crypto
      .createHmac('sha256', env.RAZORPAY_WEBHOOK_SECRET)
      .update(rawBody)
      .digest('hex');

    if (!timingSafeEqualHex(signatureHeader, expected)) {
      throw new AppError(
        401,
        'INVALID_WEBHOOK_SIGNATURE',
        'Invalid Razorpay webhook signature'
      );
    }

    let body: RazorpayWebhookBody;
    try {
      body = JSON.parse(rawBody.toString('utf8')) as RazorpayWebhookBody;
    } catch {
      throw new AppError(400, 'INVALID_PAYLOAD', 'Malformed Razorpay JSON');
    }

    const eventName = body.event ?? '';
    const paymentEntity = body.payload?.payment?.entity;
    const orderEntity = body.payload?.order?.entity;
    const subEntity = body.payload?.subscription?.entity;

    const notes =
      paymentEntity?.notes ?? orderEntity?.notes ?? subEntity?.notes ?? {};
    const userId = notes.userId ?? '';
    const planId = (notes.planId as PlanId | undefined) ?? undefined;
    const eventId =
      body.id ||
      `rzp_${eventName}_${paymentEntity?.id ?? subEntity?.id ?? orderEntity?.id ?? crypto.createHash('sha256').update(rawBody).digest('hex').slice(0, 16)}`;

    if (!userId) {
      throw new AppError(
        400,
        'MISSING_USER_METADATA',
        'Webhook payload missing userId note'
      );
    }

    if (
      eventName === 'payment.captured' ||
      eventName === 'order.paid' ||
      eventName === 'subscription.charged'
    ) {
      return {
        eventId,
        provider: 'razorpay',
        eventType: 'payment.succeeded',
        userId,
        planId,
        orderId: paymentEntity?.order_id ?? orderEntity?.id,
        paymentId: paymentEntity?.id,
        subscriptionId: subEntity?.id,
        currentPeriodEnd: subEntity?.current_end
          ? new Date(subEntity.current_end * 1000)
          : new Date(Date.now() + 30 * 86400 * 1000),
        rawSummary: { eventName, paymentId: paymentEntity?.id, planId },
      };
    }

    if (eventName === 'payment.failed') {
      return {
        eventId,
        provider: 'razorpay',
        eventType: 'payment.failed',
        userId,
        planId,
        orderId: paymentEntity?.order_id,
        paymentId: paymentEntity?.id,
        reason: paymentEntity?.error_description || 'Payment failed',
        rawSummary: { eventName, paymentId: paymentEntity?.id },
      };
    }

    if (eventName === 'subscription.cancelled') {
      return {
        eventId,
        provider: 'razorpay',
        eventType: 'subscription.cancelled',
        userId,
        subscriptionId: subEntity?.id,
        currentPeriodEnd: subEntity?.current_end
          ? new Date(subEntity.current_end * 1000)
          : null,
        immediateCancel: !subEntity?.current_end,
        rawSummary: { eventName, subscriptionId: subEntity?.id },
      };
    }

    if (eventName === 'subscription.updated') {
      return {
        eventId,
        provider: 'razorpay',
        eventType: 'plan.changed',
        userId,
        planId,
        subscriptionId: subEntity?.id,
        rawSummary: { eventName, planId },
      };
    }

    throw new AppError(
      400,
      'UNSUPPORTED_WEBHOOK_EVENT',
      `Unsupported Razorpay event: ${eventName}`
    );
  }
}
