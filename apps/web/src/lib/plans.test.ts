import { describe, expect, it } from 'vitest';
import { PLAN_LIST } from '@flowpilot/shared';

describe('shared plan list in web', () => {
  it('exposes free, pro, and business plans', () => {
    expect(PLAN_LIST.map((p) => p.id)).toEqual(['free', 'pro', 'business']);
  });
});
