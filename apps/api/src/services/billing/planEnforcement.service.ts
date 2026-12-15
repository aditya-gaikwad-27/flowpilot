import {
  PLANS,
  clampScheduleToPlan,
  type PlanId,
} from '@flowpilot/shared';
import { AuditRunModel } from '../../models/AuditRun.model';
import { WebsiteModel } from '../../models/Website.model';

export interface ReconcileSummary {
  pausedByPlanCount: number;
  reactivatedCount: number;
  schedulesAdjustedCount: number;
}

/**
 * Reconciles a user's websites whenever their effective plan changes.
 * - Clamps schedules that violate the new plan's minimum interval.
 * - On downgrade: keeps oldest `maxWebsites` active, marks excess as `paused_by_plan`,
 *   and removes pending scheduled jobs for paused sites.
 * - On upgrade: reactivates `paused_by_plan` sites (oldest first) up to `maxWebsites`,
 *   leaving user-manually-paused (`paused`) sites untouched.
 */
export async function reconcileUserWebsitesForPlan(
  userId: string,
  planId: PlanId
): Promise<ReconcileSummary> {
  const plan = PLANS[planId];
  const websites = await WebsiteModel.find({ userId }).sort({ createdAt: 1 });

  let pausedByPlanCount = 0;
  let reactivatedCount = 0;
  let schedulesAdjustedCount = 0;
  const pausedSiteIds: string[] = [];

  const now = new Date();

  // First adjust any schedule intervals below the new plan minimum
  for (const site of websites) {
    if (site.scheduleIntervalMinutes < plan.minScheduleMinutes) {
      const clamped = clampScheduleToPlan(planId, site.scheduleIntervalMinutes);
      site.scheduleIntervalMinutes = clamped;
      const minNextRun = new Date(now.getTime() + clamped * 60 * 1000);
      if (!site.nextRunAt || site.nextRunAt < minNextRun) {
        site.nextRunAt = minNextRun;
      }
      schedulesAdjustedCount += 1;
    }
  }

  // Filter eligible sites (exclude manually paused sites)
  const eligible = websites.filter((w) => w.status !== 'paused');

  if (plan.maxWebsites === null) {
    for (const site of eligible) {
      if (site.status === 'paused_by_plan') {
        site.status = 'active';
        site.nextRunAt = now;
        reactivatedCount += 1;
      }
    }
  } else {
    let activeCount = 0;
    // Keep already-active oldest sites up to maxWebsites, then reactivate paused_by_plan if room
    const activeSites = eligible.filter((w) => w.status === 'active');
    const pausedByPlanSites = eligible.filter(
      (w) => w.status === 'paused_by_plan'
    );

    for (const site of activeSites) {
      if (activeCount < plan.maxWebsites) {
        activeCount += 1;
      } else {
        site.status = 'paused_by_plan';
        pausedByPlanCount += 1;
        pausedSiteIds.push(site._id.toString());
      }
    }

    for (const site of pausedByPlanSites) {
      if (activeCount < plan.maxWebsites) {
        site.status = 'active';
        site.nextRunAt = now;
        activeCount += 1;
        reactivatedCount += 1;
      }
    }
  }

  await Promise.all(websites.map((w) => w.save()));

  if (pausedSiteIds.length > 0) {
    await AuditRunModel.deleteMany({
      websiteId: { $in: pausedSiteIds },
      status: 'queued',
      trigger: 'scheduled',
    });
  }

  return {
    pausedByPlanCount,
    reactivatedCount,
    schedulesAdjustedCount,
  };
}
