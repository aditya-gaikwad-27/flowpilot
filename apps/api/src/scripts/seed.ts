import bcrypt from 'bcryptjs';
import { connectDatabase, disconnectDatabase } from '../config/db';
import { env } from '../config/env';
import { RefreshTokenModel } from '../models/RefreshToken.model';
import { SubscriptionModel } from '../models/Subscription.model';
import { UserModel } from '../models/User.model';
import { WebsiteModel } from '../models/Website.model';
import { logger } from '../utils/logger';

async function seed() {
  await connectDatabase(env.MONGODB_URI);

  const adminEmail = env.SEED_ADMIN_EMAIL.trim().toLowerCase();
  const adminPassword = env.SEED_ADMIN_PASSWORD;
  const demoEmail = 'demo@flowpilot.local';
  const provider =
    env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET ? 'razorpay' : 'mock';

  let adminSeeded = false;

  if ((adminEmail && !adminPassword) || (!adminEmail && adminPassword)) {
    throw new Error(
      'Both SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD must be provided together to seed or rotate an admin account.'
    );
  }

  if (adminEmail && adminPassword) {
    if (adminPassword.length < 12) {
      throw new Error('SEED_ADMIN_PASSWORD must be at least 12 characters long.');
    }

    const adminHash = await bcrypt.hash(adminPassword, 10);
    const adminUser = await UserModel.findOneAndUpdate(
      { email: adminEmail },
      {
        $set: {
          passwordHash: adminHash,
          role: 'admin',
          isDisabled: false,
          planId: 'business',
          subscriptionStatus: 'active',
        },
        $setOnInsert: {
          email: adminEmail,
          name: 'FlowPilot Admin',
        },
      },
      { upsert: true, new: true }
    );

    await RefreshTokenModel.updateMany(
      { userId: adminUser._id, revokedAt: null },
      { $set: { revokedAt: new Date() } }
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

    adminSeeded = true;
  } else {
    logger.info(
      'Skipping admin seed: SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD are unset'
    );
  }

  const demoHash = await bcrypt.hash('DemoPass123!', 10);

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
    adminSeeded,
    ...(adminSeeded ? { adminEmail } : {}),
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
