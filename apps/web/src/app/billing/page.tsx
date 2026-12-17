'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Check, CreditCard, ShieldAlert } from 'lucide-react';
import {
  PLAN_LIST,
  PLANS,
  type PlanId,
  type SubscriptionDto,
} from '@flowpilot/shared';
import { AppShell } from '../../components/AppShell';
import { Button } from '../../components/ui/Button';
import { Badge, Card } from '../../components/ui/Card';
import { Modal } from '../../components/ui/Modal';
import { useToast } from '../../components/ui/Toast';
import { useAuth } from '../../context/AuthContext';
import { ApiClientError, apiRequest } from '../../lib/apiClient';

interface CheckoutSessionResponse {
  immediate: boolean;
  checkout?: {
    mode: 'mock' | 'razorpay';
    orderId: string;
    planId: PlanId;
    amountInr: number;
    amountPaise: number;
    currency: 'INR';
    keyId?: string;
  };
  subscription?: SubscriptionDto;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

export default function BillingPage() {
  const { user, loading: authLoading, refreshUser } = useAuth();
  const { pushToast } = useToast();

  const [subscription, setSubscription] = useState<SubscriptionDto | null>(null);
  const [providerMode, setProviderMode] = useState<'mock' | 'razorpay' | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [busyPlan, setBusyPlan] = useState<PlanId | null>(null);
  const [cancelling, setCancelling] = useState(false);

  // Mock Checkout Modal
  const [mockCheckout, setMockCheckout] = useState<
    CheckoutSessionResponse['checkout'] | null
  >(null);
  const [completingMock, setCompletingMock] = useState(false);

  const loadSubscription = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiRequest<{
        subscription: SubscriptionDto;
        providerMode: 'mock' | 'razorpay';
      }>('/billing/my-subscription');
      setSubscription(data.subscription);
      setProviderMode(data.providerMode);
    } catch (err) {
      pushToast(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to load subscription',
        'error'
      );
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  const userId = user?.id;
  useEffect(() => {
    if (!authLoading && userId) {
      void loadSubscription();
    }
  }, [authLoading, userId, loadSubscription]);

  const loadRazorpayScript = (): Promise<boolean> => {
    return new Promise((resolve) => {
      if (window.Razorpay) return resolve(true);
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    });
  };

  const handleSelectPlan = async (planId: PlanId) => {
    setBusyPlan(planId);
    try {
      if (planId === 'free') {
        const res = await apiRequest<{ subscription: SubscriptionDto }>(
          '/billing/change-plan',
          {
            method: 'POST',
            body: JSON.stringify({ planId: 'free' }),
          }
        );
        setSubscription(res.subscription);
        await refreshUser();
        pushToast('Switched to Free plan', 'success');
        return;
      }

      const res = await apiRequest<CheckoutSessionResponse>('/billing/checkout', {
        method: 'POST',
        body: JSON.stringify({ planId }),
      });

      if (res.immediate && res.subscription) {
        setSubscription(res.subscription);
        await refreshUser();
        return;
      }

      if (!res.checkout) return;

      if (res.checkout.mode === 'mock') {
        setMockCheckout(res.checkout);
        return;
      }

      // Razorpay Test Mode Checkout.js
      const loaded = await loadRazorpayScript();
      if (!loaded || !window.Razorpay) {
        pushToast('Failed to load Razorpay checkout script', 'error');
        return;
      }

      const checkout = res.checkout;
      const rzp = new window.Razorpay({
        key: checkout.keyId,
        amount: checkout.amountPaise,
        currency: checkout.currency,
        name: 'FlowPilot',
        description: `${PLANS[checkout.planId].name} Plan (Test Mode)`,
        order_id: checkout.orderId,
        handler: async (response: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          try {
            await apiRequest('/billing/razorpay/verify', {
              method: 'POST',
              body: JSON.stringify({
                ...response,
                planId: checkout.planId,
              }),
            });
            await loadSubscription();
            await refreshUser();
            pushToast('Payment verified and plan activated!', 'success');
          } catch (err) {
            pushToast(
              err instanceof ApiClientError
                ? err.message
                : 'Payment verification failed',
              'error'
            );
          }
        },
      });
      rzp.open();
    } catch (err) {
      pushToast(
        err instanceof ApiClientError ? err.message : 'Checkout failed',
        'error'
      );
    } finally {
      setBusyPlan(null);
    }
  };

  const handleCompleteMock = async (outcome: 'success' | 'failed') => {
    if (!mockCheckout) return;
    setCompletingMock(true);
    try {
      const res = await apiRequest<{ subscription: SubscriptionDto }>(
        '/billing/mock/complete',
        {
          method: 'POST',
          body: JSON.stringify({
            orderId: mockCheckout.orderId,
            planId: mockCheckout.planId,
            outcome,
            reason:
              outcome === 'failed'
                ? 'Simulated test card decline'
                : undefined,
          }),
        }
      );
      setSubscription(res.subscription);
      setMockCheckout(null);
      await refreshUser();
      if (outcome === 'success') {
        pushToast(
          `Mock payment succeeded — ${PLANS[mockCheckout.planId].name} plan active!`,
          'success'
        );
      } else {
        pushToast(
          'Simulated payment failed — previous plan preserved',
          'warning'
        );
      }
    } catch (err) {
      pushToast(
        err instanceof ApiClientError ? err.message : 'Mock checkout error',
        'error'
      );
    } finally {
      setCompletingMock(false);
    }
  };

  const handleCancel = async () => {
    setCancelling(true);
    try {
      const res = await apiRequest<{ subscription: SubscriptionDto }>(
        '/billing/cancel',
        { method: 'POST' }
      );
      setSubscription(res.subscription);
      await refreshUser();
      pushToast(
        res.subscription.cancelAtPeriodEnd
          ? 'Subscription will cancel at period end'
          : 'Subscription cancelled and reverted to Free plan',
        'warning'
      );
    } catch (err) {
      pushToast(
        err instanceof ApiClientError ? err.message : 'Cancellation failed',
        'error'
      );
    } finally {
      setCancelling(false);
    }
  };

  const currentPlan = subscription ? PLANS[subscription.planId] : PLANS.free;

  return (
    <AppShell eyebrow="Subscription & Limits" title="Billing & Plans">
      <div className="space-y-6">
        {/* Provider Mode Banner (wait until real provider resolves to prevent flip-flop) */}
        {loading || providerMode === null ? (
          <div className="h-20 animate-pulse rounded-xl border border-surface-border bg-surface-muted/70 px-4 py-4">
            <p className="text-xs font-medium text-ink-muted">
              Loading billing configuration…
            </p>
          </div>
        ) : (
          <div className="flex items-start gap-3 rounded-xl border border-amber-accent/60 bg-amber-bg/90 p-4 text-xs text-ink-primary shadow-sm">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-status-warning" />
            <div className="space-y-1">
              <p className="font-semibold text-navy">
                Billing Provider Mode:{' '}
                {providerMode === 'razorpay'
                  ? 'Razorpay Test Mode'
                  : 'Mock Billing Provider (Zero-Setup Fallback)'}
              </p>
              <p className="text-ink-secondary">
                All transactions run in test mode with zero real money.
                Cancellation policy: subscriptions with an active billing period
                remain active until period end; mock/no-period cancellations
                revert to the Free plan immediately and pause excess websites
                (keeping the oldest 1 active).
              </p>
            </div>
          </div>
        )}

        {/* Current Plan Summary */}
        {loading || !subscription ? (
          <div className="h-32 animate-pulse rounded-xl bg-surface-muted" />
        ) : (
          <Card className="border-t-2 border-t-teal p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-teal">
                  Current Subscription
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-2.5">
                  <h2 className="text-2xl font-semibold text-navy">
                    {currentPlan.name} Plan
                  </h2>
                  <Badge
                    tone={
                      subscription.status === 'active'
                        ? 'success'
                        : subscription.status === 'payment_failed'
                          ? 'danger'
                          : 'warning'
                    }
                  >
                    {subscription.status}
                  </Badge>
                </div>
                <p className="mt-1 text-sm text-ink-secondary">
                  {currentPlan.maxWebsites === null
                    ? 'Unlimited websites'
                    : `Up to ${currentPlan.maxWebsites} website(s)`}{' '}
                  · Minimum schedule: every {currentPlan.minScheduleMinutes} min ·{' '}
                  {currentPlan.aiEnabled ? 'AI enabled' : 'Audit report only'}
                </p>
                {subscription.currentPeriodEnd && (
                  <p className="mt-1 text-xs text-ink-muted">
                    {subscription.cancelAtPeriodEnd
                      ? `Cancels at period end (${new Date(
                          subscription.currentPeriodEnd
                        ).toLocaleDateString()})`
                      : `Renews on ${new Date(
                          subscription.currentPeriodEnd
                        ).toLocaleDateString()}`}
                  </p>
                )}
              </div>

              {subscription.planId !== 'free' &&
                !subscription.cancelAtPeriodEnd && (
                  <Button
                    variant="danger"
                    loading={cancelling}
                    onClick={handleCancel}
                  >
                    Cancel Subscription
                  </Button>
                )}
            </div>

            {subscription.status === 'payment_failed' && (
              <div className="mt-4 flex items-center gap-2.5 rounded-brand border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-status-danger">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                <span>
                  Last checkout attempt failed:{' '}
                  <strong>
                    {subscription.failureReason ?? 'Payment failed'}
                  </strong>
                  . Your previous plan remains active and no websites were
                  deleted. You can retry checkout below.
                </span>
              </div>
            )}
          </Card>
        )}

        {/* Plan Comparison Cards */}
        <div className="grid gap-6 md:grid-cols-3">
          {PLAN_LIST.map((plan) => {
            const isCurrent = subscription?.planId === plan.id;
            const isPopular = plan.id === 'pro';
            return (
              <Card
                key={plan.id}
                className={`relative flex flex-col p-6 transition duration-200 hover:-translate-y-0.5 hover:shadow-card-hover ${
                  isPopular
                    ? 'border-amber-accent ring-2 ring-amber-accent/30'
                    : ''
                }`}
              >
                {isPopular && (
                  <span className="absolute -top-3 right-5 rounded-full border border-amber-accent bg-amber-bg px-3 py-0.5 text-xs font-semibold text-status-warning">
                    Most popular
                  </span>
                )}
                <h3 className="text-lg font-semibold text-navy">{plan.name}</h3>
                <p className="mt-1 text-xs text-ink-secondary">{plan.tagline}</p>
                <p className="mt-4 text-3xl font-bold text-navy">
                  {plan.priceInr === 0 ? '₹0' : `₹${plan.priceInr}`}
                  <span className="text-xs font-normal text-ink-muted">
                    /month
                  </span>
                </p>

                <ul className="mt-5 flex-1 space-y-2 text-xs text-ink-secondary">
                  {plan.features.map((f) => (
                    <li key={f} className="flex items-start gap-2">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-teal" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-6">
                  {isCurrent ? (
                    <Button variant="secondary" disabled className="w-full">
                      Current Plan
                    </Button>
                  ) : (
                    <Button
                      variant={isPopular ? 'teal' : 'primary'}
                      loading={busyPlan === plan.id}
                      onClick={() => void handleSelectPlan(plan.id)}
                      className="w-full"
                    >
                      <CreditCard className="h-4 w-4" />
                      {plan.id === 'free'
                        ? 'Downgrade to Free'
                        : `Subscribe to ${plan.name}`}
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      </div>

      {/* Mock Checkout Modal */}
      <Modal
        open={Boolean(mockCheckout)}
        onClose={() => setMockCheckout(null)}
        title="Mock Test-Mode Checkout"
      >
        {mockCheckout && (
          <div className="space-y-4">
            <div className="rounded-brand border border-amber-accent/60 bg-amber-bg p-3 text-xs text-ink-primary">
              Razorpay keys are not set, so FlowPilot uses{' '}
              <strong>MockBillingProvider</strong>. Both buttons dispatch a
              signed webhook through the exact same server-side webhook handler.
            </div>
            <div className="rounded-brand border border-surface-border bg-surface-page p-4 text-sm">
              <p>
                <strong>Plan:</strong> {PLANS[mockCheckout.planId].name}
              </p>
              <p className="mt-1">
                <strong>Amount:</strong> ₹{mockCheckout.amountInr}/month (Test)
              </p>
              <p className="mt-1 font-mono text-xs text-mono-text">
                Order: {mockCheckout.orderId}
              </p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
              <Button
                variant="danger"
                loading={completingMock}
                onClick={() => void handleCompleteMock('failed')}
              >
                Simulate Payment Failure
              </Button>
              <Button
                variant="teal"
                loading={completingMock}
                onClick={() => void handleCompleteMock('success')}
              >
                Simulate Payment Success
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </AppShell>
  );
}
