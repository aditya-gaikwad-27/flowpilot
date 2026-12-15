import crypto from 'crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { AuditRunModel } from '../src/models/AuditRun.model';
import { SubscriptionModel } from '../src/models/Subscription.model';
import { WebsiteModel } from '../src/models/Website.model';
import { billingService } from '../src/services/billing/billing.service';
import { MockBillingProvider } from '../src/services/billing/mockBilling.provider';
import { RazorpayBillingProvider } from '../src/services/billing/razorpayBilling.provider';
import { clearTestDb, startTestDb, stopTestDb } from './helpers/testDb';

describe('Phase 3: Billing, webhooks, idempotency, and downgrade reconciliation', () => {
  const app = createApp();

  beforeAll(async () => {
    await startTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await stopTestDb();
  });

  async function signupUser(email = 'billing@example.com') {
    const res = await request(app).post('/api/v1/auth/signup').send({
      name: 'Billing Tester',
      email,
      password: 'Password123!',
    });
    return {
      token: res.body.data.accessToken as string,
      userId: res.body.data.user.id as string,
    };
  }

  it('activates Pro via mock checkout + webhook pipeline, handles failed payment without upgrading, and prevents direct plan bypass', async () => {
    const { token, userId } = await signupUser();

    // Direct change-plan to paid plan must fail
    const bypassRes = await request(app)
      .post('/api/v1/billing/change-plan')
      .set('Authorization', `Bearer ${token}`)
      .send({ planId: 'pro' });
    expect(bypassRes.status).toBe(402);

    // Start checkout for Pro
    const checkoutPro = await request(app)
      .post('/api/v1/billing/checkout')
      .set('Authorization', `Bearer ${token}`)
      .send({ planId: 'pro' });
    expect(checkoutPro.status).toBe(200);
    expect(checkoutPro.body.data.checkout.mode).toBe('mock');
    const proOrderId = checkoutPro.body.data.checkout.orderId as string;

    // Failed payment keeps user on free plan
    const failRes = await request(app)
      .post('/api/v1/billing/mock/complete')
      .set('Authorization', `Bearer ${token}`)
      .send({
        orderId: proOrderId,
        planId: 'pro',
        outcome: 'failed',
        reason: 'Insufficient test balance',
      });
    expect(failRes.status).toBe(200);
    expect(failRes.body.data.subscription.planId).toBe('free');
    expect(failRes.body.data.subscription.status).toBe('payment_failed');
    expect(failRes.body.data.subscription.failureReason).toBe(
      'Insufficient test balance'
    );

    // Retry and succeed
    const successRes = await request(app)
      .post('/api/v1/billing/mock/complete')
      .set('Authorization', `Bearer ${token}`)
      .send({
        orderId: proOrderId,
        planId: 'pro',
        outcome: 'success',
      });
    expect(successRes.status).toBe(200);
    expect(successRes.body.data.subscription.planId).toBe('pro');
    expect(successRes.body.data.subscription.status).toBe('active');

    const mySub = await request(app)
      .get('/api/v1/billing/my-subscription')
      .set('Authorization', `Bearer ${token}`);
    expect(mySub.status).toBe(200);
    expect(mySub.body.data.subscription.planId).toBe('pro');
    expect(mySub.body.data.plan.aiEnabled).toBe(true);
    expect(userId).toBeTruthy();
  });

  it('verifies webhook HMAC signatures and processes duplicate events idempotently', async () => {
    const { userId } = await signupUser('webhook@example.com');
    const mockProvider = new MockBillingProvider();

    const payload = JSON.stringify({
      eventId: 'evt_unique_123',
      eventType: 'payment.succeeded',
      userId,
      planId: 'business',
      orderId: 'mock_order_1',
    });
    const sig = mockProvider.signPayload(Buffer.from(payload, 'utf8'));

    // Bad signature rejected
    const badSigRes = await request(app)
      .post('/api/v1/billing/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Mock-Signature', 'invalid-signature-hex')
      .send(payload);
    expect(badSigRes.status).toBe(401);

    // Valid signature activates business
    const okRes = await request(app)
      .post('/api/v1/billing/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Mock-Signature', sig)
      .send(payload);
    expect(okRes.status).toBe(200);
    expect(okRes.body.data.processed).toBe(true);
    expect(okRes.body.data.duplicate).toBe(false);
    expect(okRes.body.data.subscription.planId).toBe('business');

    // Duplicate event ID is a safe no-op
    const dupRes = await request(app)
      .post('/api/v1/billing/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Mock-Signature', sig)
      .send(payload);
    expect(dupRes.status).toBe(200);
    expect(dupRes.body.data.processed).toBe(false);
    expect(dupRes.body.data.duplicate).toBe(true);
  });

  it('verifies Razorpay HMAC SHA256 webhook signatures cleanly', () => {
    const prevSecret = env.RAZORPAY_WEBHOOK_SECRET;
    env.RAZORPAY_WEBHOOK_SECRET = 'test_rzp_webhook_secret';
    try {
      const rzp = new RazorpayBillingProvider();
      const body = Buffer.from(
        JSON.stringify({
          id: 'evt_rzp_1',
          event: 'payment.captured',
          payload: {
            payment: {
              entity: {
                id: 'pay_123',
                order_id: 'order_123',
                notes: { userId: 'user_abc', planId: 'pro' },
              },
            },
          },
        }),
        'utf8'
      );
      const validSig = crypto
        .createHmac('sha256', 'test_rzp_webhook_secret')
        .update(body)
        .digest('hex');

      const normalized = rzp.verifyWebhook(body, validSig);
      expect(normalized.eventType).toBe('payment.succeeded');
      expect(normalized.planId).toBe('pro');
      expect(normalized.userId).toBe('user_abc');

      expect(() => rzp.verifyWebhook(body, 'bad_sig')).toThrow();
    } finally {
      env.RAZORPAY_WEBHOOK_SECRET = prevSecret;
    }
  });

  it('enforces downgrade website pausing, schedule clamping, and upgrade reactivation', async () => {
    const { token, userId } = await signupUser('downgrade@example.com');

    // Upgrade to business via mock checkout
    const checkoutBiz = await request(app)
      .post('/api/v1/billing/checkout')
      .set('Authorization', `Bearer ${token}`)
      .send({ planId: 'business' });
    await request(app)
      .post('/api/v1/billing/mock/complete')
      .set('Authorization', `Bearer ${token}`)
      .send({
        orderId: checkoutBiz.body.data.checkout.orderId,
        planId: 'business',
        outcome: 'success',
      });

    // Create 4 websites: oldest active, #2 active, #3 manually paused, #4 active
    const baseTime = Date.now() - 100000;
    const sites = await WebsiteModel.create([
      {
        userId,
        name: 'Site 1',
        originalUrl: 'https://example.com/1',
        normalizedUrl: 'https://example.com/1',
        status: 'active',
        scheduleIntervalMinutes: 15,
        createdAt: new Date(baseTime + 1000),
      },
      {
        userId,
        name: 'Site 2',
        originalUrl: 'https://example.com/2',
        normalizedUrl: 'https://example.com/2',
        status: 'active',
        scheduleIntervalMinutes: 15,
        createdAt: new Date(baseTime + 2000),
      },
      {
        userId,
        name: 'Site 3 Manual Paused',
        originalUrl: 'https://example.com/3',
        normalizedUrl: 'https://example.com/3',
        status: 'paused',
        scheduleIntervalMinutes: 15,
        createdAt: new Date(baseTime + 3000),
      },
      {
        userId,
        name: 'Site 4',
        originalUrl: 'https://example.com/4',
        normalizedUrl: 'https://example.com/4',
        status: 'active',
        scheduleIntervalMinutes: 60,
        createdAt: new Date(baseTime + 4000),
      },
    ]);

    // Add a queued scheduled run for Site 2
    await AuditRunModel.create({
      websiteId: sites[1]!._id,
      userId,
      trigger: 'scheduled',
      status: 'queued',
      priority: 10,
      runKey: `test_key_${sites[1]!._id.toString()}`,
      scheduledFor: new Date(),
    });

    // Cancel subscription (mock has no period -> immediate revert to Free)
    const cancelRes = await request(app)
      .post('/api/v1/billing/cancel')
      .set('Authorization', `Bearer ${token}`);
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.subscription.planId).toBe('free');
    expect(cancelRes.body.data.subscription.status).toBe('cancelled');

    const afterDowngrade = await WebsiteModel.find({ userId }).sort({ createdAt: 1 });
    expect(afterDowngrade[0]!.status).toBe('active'); // oldest kept active
    expect(afterDowngrade[1]!.status).toBe('paused_by_plan');
    expect(afterDowngrade[2]!.status).toBe('paused'); // manual pause untouched
    expect(afterDowngrade[3]!.status).toBe('paused_by_plan');

    // All schedules clamped to 1440 (Daily)
    for (const s of afterDowngrade) {
      expect(s.scheduleIntervalMinutes).toBe(1440);
    }

    // Queued scheduled job for paused Site 2 was cleaned up
    const remainingQueued = await AuditRunModel.countDocuments({
      websiteId: sites[1]!._id,
      status: 'queued',
    });
    expect(remainingQueued).toBe(0);

    // Upgrade to Pro -> reactivates paused_by_plan websites up to 10, leaves Site 3 manually paused
    const checkoutPro = await request(app)
      .post('/api/v1/billing/checkout')
      .set('Authorization', `Bearer ${token}`)
      .send({ planId: 'pro' });
    await request(app)
      .post('/api/v1/billing/mock/complete')
      .set('Authorization', `Bearer ${token}`)
      .send({
        orderId: checkoutPro.body.data.checkout.orderId,
        planId: 'pro',
        outcome: 'success',
      });

    const afterUpgrade = await WebsiteModel.find({ userId }).sort({ createdAt: 1 });
    expect(afterUpgrade[0]!.status).toBe('active');
    expect(afterUpgrade[1]!.status).toBe('active');
    expect(afterUpgrade[2]!.status).toBe('paused'); // still manually paused
    expect(afterUpgrade[3]!.status).toBe('active');
  });

  it('keeps paid access until currentPeriodEnd when a period-end subscription cancels, then reverts after period end', async () => {
    const { token, userId } = await signupUser('period@example.com');
    const future = new Date(Date.now() + 7 * 86400 * 1000);

    await SubscriptionModel.findOneAndUpdate(
      { userId },
      {
        $set: {
          planId: 'pro',
          status: 'active',
          provider: 'razorpay',
          currentPeriodStart: new Date(),
          currentPeriodEnd: future,
        },
      }
    );

    await billingService.applyIdempotentEvent({
      eventId: 'evt_period_cancel_1',
      provider: 'razorpay',
      eventType: 'subscription.cancelled',
      userId,
      currentPeriodEnd: future,
      immediateCancel: false,
      rawSummary: {},
    });

    const midSub = await request(app)
      .get('/api/v1/billing/my-subscription')
      .set('Authorization', `Bearer ${token}`);
    expect(midSub.body.data.subscription.planId).toBe('pro');
    expect(midSub.body.data.subscription.status).toBe('cancelled');
    expect(midSub.body.data.subscription.cancelAtPeriodEnd).toBe(true);

    // Simulate period end passing
    await SubscriptionModel.updateOne(
      { userId },
      { $set: { currentPeriodEnd: new Date(Date.now() - 1000) } }
    );

    const expiredSub = await request(app)
      .get('/api/v1/billing/my-subscription')
      .set('Authorization', `Bearer ${token}`);
    expect(expiredSub.body.data.subscription.planId).toBe('free');
    expect(expiredSub.body.data.subscription.cancelAtPeriodEnd).toBe(false);
  });
});
