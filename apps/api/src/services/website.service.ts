import {
  PLANS,
  isScheduleAllowedForPlan,
  type ScheduleIntervalMinutes,
  type UserRole,
  type WebsiteDto,
} from '@flowpilot/shared';
import mongoose from 'mongoose';
import { WebsiteModel, type WebsiteDocument } from '../models/Website.model';
import { toWebsiteDto, websiteRepository } from '../repositories/website.repository';
import { AppError } from '../utils/apiResponse';
import {
  normalizeWebsiteUrl,
  verifyLivePublicWebsite,
} from '../utils/urlValidator';
import { billingService } from './billing/billing.service';

export type ReachabilityVerifier = (
  normalizedUrl: string
) => Promise<{ finalUrl: string; statusCode: number }>;

let activeReachabilityVerifier: ReachabilityVerifier = verifyLivePublicWebsite;

export function setReachabilityVerifierForTest(
  verifier: ReachabilityVerifier | null
): void {
  activeReachabilityVerifier = verifier ?? verifyLivePublicWebsite;
}

function assertValidObjectId(id: string, label = 'Resource'): void {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError(400, 'INVALID_ID', `Invalid ${label} ID`);
  }
}

async function getOwnedWebsite(
  websiteId: string,
  userId: string,
  role: UserRole
): Promise<WebsiteDocument> {
  assertValidObjectId(websiteId, 'website');
  const site = await websiteRepository.findById(websiteId);
  if (!site) {
    throw new AppError(404, 'WEBSITE_NOT_FOUND', 'Website not found');
  }
  if (role !== 'admin' && site.userId.toString() !== userId) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have access to this website');
  }
  return site;
}

export const websiteService = {
  async listWebsites(userId: string): Promise<WebsiteDto[]> {
    const sites = await websiteRepository.findByUserId(userId);
    return sites.map(toWebsiteDto);
  },

  async getWebsite(
    websiteId: string,
    userId: string,
    role: UserRole
  ): Promise<WebsiteDto> {
    const site = await getOwnedWebsite(websiteId, userId, role);
    return toWebsiteDto(site);
  },

  async createWebsite(
    userId: string,
    input: {
      name: string;
      url: string;
      scheduleIntervalMinutes: ScheduleIntervalMinutes;
    }
  ): Promise<WebsiteDto> {
    const { subscription } = await billingService.getMySubscription(userId);
    const plan = PLANS[subscription.planId];

    // Enforce plan website count limit
    if (plan.maxWebsites !== null) {
      const currentCount = await websiteRepository.countByUserId(userId);
      if (currentCount >= plan.maxWebsites) {
        throw new AppError(
          403,
          'PLAN_WEBSITE_LIMIT_REACHED',
          `Your ${plan.name} plan allows up to ${plan.maxWebsites} website${plan.maxWebsites === 1 ? '' : 's'}. Upgrade your plan to add more.`
        );
      }
    }

    // Enforce plan minimum schedule interval
    if (!isScheduleAllowedForPlan(plan.id, input.scheduleIntervalMinutes)) {
      throw new AppError(
        422,
        'SCHEDULE_NOT_ALLOWED_FOR_PLAN',
        `Your ${plan.name} plan requires a schedule of at least ${plan.minScheduleMinutes} minutes.`
      );
    }

    const { originalUrl, normalizedUrl } = normalizeWebsiteUrl(input.url);

    // Prevent duplicate normalized URL per user
    const existing = await websiteRepository.findByUserAndNormalizedUrl(
      userId,
      normalizedUrl
    );
    if (existing) {
      throw new AppError(
        409,
        'DUPLICATE_WEBSITE',
        'You have already added this website URL'
      );
    }

    // Verify live public website & SSRF guard
    await activeReachabilityVerifier(normalizedUrl);

    const site = await WebsiteModel.create({
      userId,
      name: input.name.trim(),
      originalUrl,
      normalizedUrl,
      status: 'active',
      scheduleIntervalMinutes: input.scheduleIntervalMinutes,
      nextRunAt: new Date(), // Due on next scheduler tick
    });

    return toWebsiteDto(site);
  },

  async updateWebsite(
    websiteId: string,
    userId: string,
    role: UserRole,
    input: {
      name?: string;
      url?: string;
      scheduleIntervalMinutes?: ScheduleIntervalMinutes;
    }
  ): Promise<WebsiteDto> {
    const site = await getOwnedWebsite(websiteId, userId, role);
    const ownerId = site.userId.toString();
    const { subscription } = await billingService.getMySubscription(ownerId);
    const plan = PLANS[subscription.planId];

    if (input.name !== undefined) {
      site.name = input.name.trim();
    }

    if (input.scheduleIntervalMinutes !== undefined) {
      if (!isScheduleAllowedForPlan(plan.id, input.scheduleIntervalMinutes)) {
        throw new AppError(
          422,
          'SCHEDULE_NOT_ALLOWED_FOR_PLAN',
          `Your ${plan.name} plan requires a schedule of at least ${plan.minScheduleMinutes} minutes.`
        );
      }
      site.scheduleIntervalMinutes = input.scheduleIntervalMinutes;
      if (site.status === 'active') {
        site.nextRunAt = new Date(
          Date.now() + input.scheduleIntervalMinutes * 60 * 1000
        );
      }
    }

    if (input.url !== undefined) {
      const { originalUrl, normalizedUrl } = normalizeWebsiteUrl(input.url);
      if (normalizedUrl !== site.normalizedUrl) {
        const dup = await websiteRepository.findByUserAndNormalizedUrl(
          ownerId,
          normalizedUrl
        );
        if (dup && dup._id.toString() !== site._id.toString()) {
          throw new AppError(
            409,
            'DUPLICATE_WEBSITE',
            'You have already added this website URL'
          );
        }
        await activeReachabilityVerifier(normalizedUrl);
        site.normalizedUrl = normalizedUrl;
      }
      site.originalUrl = originalUrl;
    }

    await site.save();
    return toWebsiteDto(site);
  },

  async pauseWebsite(
    websiteId: string,
    userId: string,
    role: UserRole
  ): Promise<WebsiteDto> {
    const site = await getOwnedWebsite(websiteId, userId, role);
    if (site.status === 'paused_by_plan') {
      throw new AppError(
        409,
        'PAUSED_BY_PLAN',
        'This website is already paused due to your current plan limit'
      );
    }

    site.status = 'paused';
    site.nextRunAt = null;
    await site.save();
    await websiteRepository.cancelQueuedScheduledRuns(site._id.toString());
    return toWebsiteDto(site);
  },

  async resumeWebsite(
    websiteId: string,
    userId: string,
    role: UserRole
  ): Promise<WebsiteDto> {
    const site = await getOwnedWebsite(websiteId, userId, role);
    const ownerId = site.userId.toString();
    const { subscription } = await billingService.getMySubscription(ownerId);
    const plan = PLANS[subscription.planId];

    if (site.status === 'paused_by_plan' && plan.maxWebsites !== null) {
      const activeCount = await websiteRepository.countActiveByUserId(ownerId);
      if (activeCount >= plan.maxWebsites) {
        throw new AppError(
          403,
          'PLAN_WEBSITE_LIMIT_REACHED',
          `Your ${plan.name} plan allows up to ${plan.maxWebsites} active website${plan.maxWebsites === 1 ? '' : 's'}. Upgrade to resume.`
        );
      }
    }

    if (site.status === 'active') {
      return toWebsiteDto(site);
    }

    if (site.scheduleIntervalMinutes < plan.minScheduleMinutes) {
      site.scheduleIntervalMinutes = plan.minScheduleMinutes;
    }

    site.status = 'active';
    // Recompute nextRunAt from now so there is no burst of missed runs
    site.nextRunAt = new Date(
      Date.now() + site.scheduleIntervalMinutes * 60 * 1000
    );
    await site.save();
    return toWebsiteDto(site);
  },

  async deleteWebsite(
    websiteId: string,
    userId: string,
    role: UserRole
  ): Promise<void> {
    const site = await getOwnedWebsite(websiteId, userId, role);
    await websiteRepository.deleteWithAllDependents(site._id.toString());
  },
};
