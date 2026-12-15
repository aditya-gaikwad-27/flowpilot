import { describe, expect, it } from 'vitest';
import {
  PLANS,
  clampScheduleToPlan,
  isScheduleAllowedForPlan,
} from './plans';

describe('plans', () => {
  it('enforces plan schedule minimums', () => {
    expect(isScheduleAllowedForPlan('free', 1440)).toBe(true);
    expect(isScheduleAllowedForPlan('free', 60)).toBe(false);
    expect(isScheduleAllowedForPlan('pro', 60)).toBe(true);
    expect(isScheduleAllowedForPlan('pro', 15)).toBe(false);
    expect(isScheduleAllowedForPlan('business', 15)).toBe(true);
  });

  it('clamps schedule to plan minimum', () => {
    expect(clampScheduleToPlan('free', 15)).toBe(1440);
    expect(clampScheduleToPlan('pro', 15)).toBe(60);
    expect(clampScheduleToPlan('business', 15)).toBe(15);
    expect(PLANS.free.aiEnabled).toBe(false);
    expect(PLANS.pro.aiEnabled).toBe(true);
    expect(PLANS.business.queuePriority).toBeGreaterThan(PLANS.pro.queuePriority);
  });
});
