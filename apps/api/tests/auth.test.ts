import bcrypt from 'bcryptjs';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { EmailOutboxModel } from '../src/models/EmailOutbox.model';
import { UserModel } from '../src/models/User.model';
import { clearTestDb, startTestDb, stopTestDb } from './helpers/testDb';

function extractCookie(setCookieHeader: string[] | string | undefined, name: string): string {
  const list = Array.isArray(setCookieHeader)
    ? setCookieHeader
    : setCookieHeader
      ? [setCookieHeader]
      : [];
  const match = list.find((c) => c.startsWith(`${name}=`));
  if (!match) return '';
  return match.split(';')[0] ?? '';
}

describe('Phase 2: Authentication, token rotation, password reset, and admin RBAC', () => {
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

  it('supports signup, duplicate email rejection, login, and /me', async () => {
    const signupRes = await request(app).post('/api/v1/auth/signup').send({
      name: 'Alice Dev',
      email: 'alice@example.com',
      password: 'Password123!',
    });

    expect(signupRes.status).toBe(201);
    expect(signupRes.body.success).toBe(true);
    expect(signupRes.body.data.user.email).toBe('alice@example.com');
    expect(signupRes.body.data.accessToken).toBeTruthy();

    const cookie = extractCookie(signupRes.headers['set-cookie'], 'fp_refresh_token');
    expect(cookie).toContain('fp_refresh_token=');

    const dupRes = await request(app).post('/api/v1/auth/signup').send({
      name: 'Alice Two',
      email: 'alice@example.com',
      password: 'Password123!',
    });
    expect(dupRes.status).toBe(409);

    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${signupRes.body.data.accessToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.email).toBe('alice@example.com');

    const badLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'alice@example.com',
      password: 'wrong-password',
    });
    expect(badLogin.status).toBe(401);

    const loginRes = await request(app).post('/api/v1/auth/login').send({
      email: 'alice@example.com',
      password: 'Password123!',
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.accessToken).toBeTruthy();
  });

  it('rotates refresh tokens, detects reuse and revokes token family, and checks Origin', async () => {
    const signupRes = await request(app).post('/api/v1/auth/signup').send({
      name: 'Bob',
      email: 'bob@example.com',
      password: 'Password123!',
    });
    const cookie1 = extractCookie(signupRes.headers['set-cookie'], 'fp_refresh_token');

    // Untrusted origin must be blocked
    const badOriginRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', 'https://evil.example.net')
      .set('Cookie', cookie1);
    expect(badOriginRes.status).toBe(403);

    // Legitimate refresh rotates token
    const refresh1 = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', 'http://localhost:3000')
      .set('Cookie', cookie1);
    expect(refresh1.status).toBe(200);
    const cookie2 = extractCookie(refresh1.headers['set-cookie'], 'fp_refresh_token');
    expect(cookie2).toBeTruthy();
    expect(cookie2).not.toBe(cookie1);

    // Replaying cookie1 triggers reuse detection and revokes the whole family (including cookie2)
    const reuseRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', 'http://localhost:3000')
      .set('Cookie', cookie1);
    expect(reuseRes.status).toBe(401);
    expect(reuseRes.body.error.code).toBe('TOKEN_REUSE_DETECTED');

    // Now cookie2 must also be invalid because family was revoked
    const afterRevokeRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', 'http://localhost:3000')
      .set('Cookie', cookie2);
    expect(afterRevokeRes.status).toBe(401);
  });

  it('revokes refresh session on logout', async () => {
    const signupRes = await request(app).post('/api/v1/auth/signup').send({
      name: 'Carol',
      email: 'carol@example.com',
      password: 'Password123!',
    });
    const cookie = extractCookie(signupRes.headers['set-cookie'], 'fp_refresh_token');

    const logoutRes = await request(app)
      .post('/api/v1/auth/logout')
      .set('Origin', 'http://localhost:3000')
      .set('Cookie', cookie);
    expect(logoutRes.status).toBe(200);

    const refreshAfterLogout = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', 'http://localhost:3000')
      .set('Cookie', cookie);
    expect(refreshAfterLogout.status).toBe(401);
  });

  it('handles forgot-password and single-use reset-password and revokes sessions', async () => {
    const signupRes = await request(app).post('/api/v1/auth/signup').send({
      name: 'Dave',
      email: 'dave@example.com',
      password: 'OldPassword123!',
    });
    const cookie = extractCookie(signupRes.headers['set-cookie'], 'fp_refresh_token');

    const forgotRes = await request(app).post('/api/v1/auth/forgot-password').send({
      email: 'dave@example.com',
    });
    expect(forgotRes.status).toBe(200);

    const outbox = await EmailOutboxModel.findOne({ to: 'dave@example.com' }).lean();
    expect(outbox).toBeTruthy();
    const token = String((outbox?.metadata as { token?: string }).token ?? '');
    expect(token.length).toBeGreaterThan(10);

    const resetRes = await request(app).post('/api/v1/auth/reset-password').send({
      token,
      password: 'NewPassword456!',
    });
    expect(resetRes.status).toBe(200);

    // Token is single-use
    const reuseReset = await request(app).post('/api/v1/auth/reset-password').send({
      token,
      password: 'AnotherPassword789!',
    });
    expect(reuseReset.status).toBe(400);

    // Old refresh cookie revoked after password reset
    const refreshAfterReset = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookie);
    expect(refreshAfterReset.status).toBe(401);

    // New password works
    const loginNew = await request(app).post('/api/v1/auth/login').send({
      email: 'dave@example.com',
      password: 'NewPassword456!',
    });
    expect(loginNew.status).toBe(200);
  });

  it('enforces admin role and revokes sessions when disabling a user', async () => {
    const userSignup = await request(app).post('/api/v1/auth/signup').send({
      name: 'Regular User',
      email: 'user@example.com',
      password: 'Password123!',
    });
    const userToken = userSignup.body.data.accessToken as string;
    const userCookie = extractCookie(userSignup.headers['set-cookie'], 'fp_refresh_token');
    const userId = userSignup.body.data.user.id as string;

    // Regular user cannot hit admin route
    const forbiddenRes = await request(app)
      .get('/api/v1/admin/users')
      .set('Authorization', `Bearer ${userToken}`);
    expect(forbiddenRes.status).toBe(403);

    // Create admin directly in DB
    const adminHash = await bcrypt.hash('TestSuiteAdmin99!', 10);
    await UserModel.create({
      email: 'admin@example.com',
      name: 'Admin User',
      passwordHash: adminHash,
      role: 'admin',
      planId: 'business',
      subscriptionStatus: 'active',
    });

    const adminLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'admin@example.com',
      password: 'TestSuiteAdmin99!',
    });
    const adminToken = adminLogin.body.data.accessToken as string;

    const listRes = await request(app)
      .get('/api/v1/admin/users')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.users.length).toBe(2);

    // Disable regular user
    const disableRes = await request(app)
      .patch(`/api/v1/admin/users/${userId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isDisabled: true });
    expect(disableRes.status).toBe(200);
    expect(disableRes.body.data.user.isDisabled).toBe(true);

    // Disabled user blocked from /me, /login, and /refresh
    const blockedMe = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${userToken}`);
    expect(blockedMe.status).toBe(403);

    const blockedLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'user@example.com',
      password: 'Password123!',
    });
    expect(blockedLogin.status).toBe(403);

    const blockedRefresh = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', userCookie);
    expect(blockedRefresh.status).toBe(403);
  });
});
