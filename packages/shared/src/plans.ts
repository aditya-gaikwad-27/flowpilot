export type PlanId = 'free' | 'pro' | 'business';

export type SubscriptionStatus =
  | 'active'
  | 'cancelled'
  | 'payment_failed'
  | 'past_due';

export type UserRole = 'user' | 'admin';

export type WebsiteStatus = 'active' | 'paused' | 'paused_by_plan';

export type RunStatus = 'queued' | 'running' | 'succeeded' | 'failed';

export type ScheduleIntervalMinutes = 15 | 60 | 360 | 1440;

export interface PlanDefinition {
  id: PlanId;
  name: string;
  tagline: string;
  priceInr: number;
  priceUsd: number;
  maxWebsites: number | null; // null means unlimited
  minScheduleMinutes: ScheduleIntervalMinutes;
  aiEnabled: boolean;
  queuePriority: number;
  features: string[];
}

export const PLANS: Record<PlanId, PlanDefinition> = {
  free: {
    id: 'free',
    name: 'Free',
    tagline: 'Starter monitoring for personal sites',
    priceInr: 0,
    priceUsd: 0,
    maxWebsites: 1,
    minScheduleMinutes: 1440,
    aiEnabled: false,
    queuePriority: 0,
    features: [
      '1 active website',
      'Daily scheduled audits (24h)',
      'Full technical & SEO audit report',
      'Audit history & run tracking',
    ],
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    tagline: 'Hourly monitoring + AI recommendations',
    priceInr: 999,
    priceUsd: 12,
    maxWebsites: 10,
    minScheduleMinutes: 60,
    aiEnabled: true,
    queuePriority: 5,
    features: [
      'Up to 10 active websites',
      'Hourly scheduled audits (1h)',
      'AI-powered optimisation suggestions',
      'Full SEO, speed & accessibility scoring',
    ],
  },
  business: {
    id: 'business',
    name: 'Business',
    tagline: 'High-frequency audits & priority queue',
    priceInr: 2999,
    priceUsd: 35,
    maxWebsites: null,
    minScheduleMinutes: 15,
    aiEnabled: true,
    queuePriority: 10,
    features: [
      'Unlimited active websites',
      'Every 15 minutes scheduled audits',
      'Priority background job queue',
      'AI-powered optimisation suggestions',
    ],
  },
};

export const PLAN_LIST: PlanDefinition[] = [
  PLANS.free,
  PLANS.pro,
  PLANS.business,
];

export const SCHEDULE_OPTIONS: Array<{
  minutes: ScheduleIntervalMinutes;
  label: string;
  minPlan: PlanId;
}> = [
  { minutes: 15, label: 'Every 15 minutes', minPlan: 'business' },
  { minutes: 60, label: 'Hourly', minPlan: 'pro' },
  { minutes: 360, label: 'Every 6 hours', minPlan: 'pro' },
  { minutes: 1440, label: 'Daily (24 hours)', minPlan: 'free' },
];

export function isScheduleAllowedForPlan(
  planId: PlanId,
  intervalMinutes: number
): boolean {
  const plan = PLANS[planId];
  return intervalMinutes >= plan.minScheduleMinutes;
}

export function clampScheduleToPlan(
  planId: PlanId,
  intervalMinutes: number
): ScheduleIntervalMinutes {
  const min = PLANS[planId].minScheduleMinutes;
  if (intervalMinutes >= min) {
    return intervalMinutes as ScheduleIntervalMinutes;
  }
  return min;
}
