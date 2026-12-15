import { z } from 'zod';

export const planIdSchema = z.enum(['free', 'pro', 'business']);

export const scheduleIntervalSchema = z.union([
  z.literal(15),
  z.literal(60),
  z.literal(360),
  z.literal(1440),
]);

export const signupSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  email: z.string().trim().email('Valid email is required').toLowerCase(),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required').toLowerCase(),
  password: z.string().min(1, 'Password is required'),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Valid email is required').toLowerCase(),
});

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(10, 'Reset token is required'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128),
});

export const createWebsiteSchema = z.object({
  name: z.string().trim().min(1, 'Website name is required').max(100),
  url: z.string().trim().min(4, 'Website URL is required').max(500),
  scheduleIntervalMinutes: scheduleIntervalSchema.default(1440),
});

export const updateWebsiteSchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    url: z.string().trim().min(4).max(500).optional(),
    scheduleIntervalMinutes: scheduleIntervalSchema.optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.url !== undefined ||
      data.scheduleIntervalMinutes !== undefined,
    { message: 'At least one field must be provided' }
  );

export const checkoutSchema = z.object({
  planId: planIdSchema,
});

export const changePlanSchema = z.object({
  planId: planIdSchema,
});
