import type { PlanId } from '@flowpilot/shared';

export interface CheckoutSession {
  mode: 'mock' | 'razorpay';
  orderId: string;
  planId: PlanId;
  amountInr: number;
  amountPaise: number;
  currency: 'INR';
  keyId?: string;
}

export type BillingEventType =
  | 'payment.succeeded'
  | 'payment.failed'
  | 'plan.changed'
  | 'subscription.cancelled';

export interface NormalizedBillingEvent {
  eventId: string;
  provider: 'razorpay' | 'mock';
  eventType: BillingEventType;
  userId: string;
  planId?: PlanId;
  orderId?: string;
  paymentId?: string;
  subscriptionId?: string;
  reason?: string;
  currentPeriodEnd?: Date | null;
  immediateCancel?: boolean;
  rawSummary: Record<string, unknown>;
}

export interface BillingProvider {
  readonly providerName: 'razorpay' | 'mock';
  createCheckout(input: {
    userId: string;
    userEmail: string;
    planId: PlanId;
  }): Promise<CheckoutSession>;
  verifyWebhook(
    rawBody: Buffer,
    signatureHeader: string | undefined
  ): NormalizedBillingEvent;
}
