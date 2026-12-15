import bcrypt from 'bcryptjs';
import { connectDatabase, disconnectDatabase } from '../config/db';
import { env } from '../config/env';
import { SubscriptionModel } from '../models/Subscription.model';
import { UserModel } from '../models/User.model';
import { WebsiteModel } from '../models/Website.model';
import { logger } from '../utils/logger';

async function seed() {
  await connectDatabase(env.MONGODB_URI);

  const adminEmail = 'admin@flowpilot.local';
  const demoEmail = 'demo@flowpilot.local';
  const provider =
    env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET ? 'razorpay' : 'mock';

  const adminHash = await bcrypt.hash('AdminPass123!', 10);
  const demoHash = await bcrypt.hash('DemoPass123!', 10);

  const adminUser = await UserModel.findOneAndUpdate(
    { email: adminEmail },
    {
      $setOnInsert: {
        email: adminEmail,
        name: 'FlowPilot Admin',
        passwordHash: adminHash,
        role: 'admin',
        isDisabled: false,
        planId: 'business',
        subscriptionStatus: 'active',
      },
    },
    { upsert: true, new: true }
  );

  await SubscriptionModel.findOneAndUpdate(
    { userId: adminUser._id },
    {
      $setOnInsert: {
        userId: adminUser._id,
        planId: 'business',
        status: 'active',
        provider,
        cancelAtPeriodEnd: false,
      },
    },
    { upsert: true, new: true }
  );

  const demoUser = await UserModel.findOneAndUpdate(
    { email: demoEmail },
    {
      $setOnInsert: {
        email: demoEmail,
        name: 'Demo User',
        passwordHash: demoHash,
        role: 'user',
        isDisabled: false,
        planId: 'pro',
        subscriptionStatus: 'active',
      },
    },
    { upsert: true, new: true }
  );

  await SubscriptionModel.findOneAndUpdate(
    { userId: demoUser._id },
    {
      $setOnInsert: {
        userId: demoUser._id,
        planId: 'pro',
        status: 'active',
        provider,
        cancelAtPeriodEnd: false,
      },
    },
    { upsert: true, new: true }
  );

  // Seed one real, live website without fabricating any audit run or report
  await WebsiteModel.findOneAndUpdate(
    { userId: demoUser._id, normalizedUrl: 'https://example.com' },
    {
      $setOnInsert: {
        userId: demoUser._id,
        name: 'Example Domain',
        originalUrl: 'https://example.com',
        normalizedUrl: 'https://example.com',
        status: 'active',
        scheduleIntervalMinutes: 60,
        nextRunAt: new Date(),
      },
    },
    { upsert: true, new: true }
  );

  logger.info('Seed completed cleanly', {
    adminEmail,
    demoEmail,
    seededWebsite: 'https://example.com',
  });

  await disconnectDatabase();
}

seed().catch((err) => {
  logger.error('Seed failed', {
    error: err instanceof Error ? err.message : String(err),
  });
  process.exit(1);
});
