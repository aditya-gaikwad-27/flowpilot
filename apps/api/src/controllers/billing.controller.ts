import type { Request, Response } from 'express';
import { z } from 'zod';
import { planIdSchema } from '@flowpilot/shared';
import type { RequestWithRawBody } from '../app';
import type { AuthenticatedRequest } from '../middleware/auth.middleware';
import { billingService } from '../services/billing/billing.service';
import { AppError, sendSuccess } from '../utils/apiResponse';

const mockCompleteSchema = z.object({
  orderId: z.string().min(1),
  planId: planIdSchema,
  outcome: z.enum(['success', 'failed']),
  reason: z.string().max(300).optional(),
});

const razorpayVerifySchema = z.object({
  razorpay_order_id: z.string().min(1),
  razorpay_payment_id: z.string().min(1),
  razorpay_signature: z.string().min(1),
  planId: planIdSchema,
});

export const billingController = {
  async listPlans(_req: Request, res: Response): Promise<void> {
    sendSuccess(res, billingService.listPlans());
  },

  async mySubscription(req: AuthenticatedRequest, res: Response): Promise<void> {
    const result = await billingService.getMySubscription(req.user!.id);
    sendSuccess(res, result);
  },

  async checkout(req: AuthenticatedRequest, res: Response): Promise<void> {
    const result = await billingService.createCheckout({
      userId: req.user!.id,
      userEmail: req.user!.email,
      planId: req.body.planId,
    });
    sendSuccess(res, result);
  },

  async changePlan(req: AuthenticatedRequest, res: Response): Promise<void> {
    const targetPlan = req.body.planId;
    if (targetPlan !== 'free') {
      throw new AppError(
        402,
        'CHECKOUT_REQUIRED',
        'Upgrading to a paid plan requires checkout verification'
      );
    }
    const subscription = await billingService.changePlanToFree(req.user!.id);
    sendSuccess(res, { subscription });
  },

  async cancel(req: AuthenticatedRequest, res: Response): Promise<void> {
    const subscription = await billingService.cancelSubscription(req.user!.id);
    sendSuccess(res, { subscription });
  },

  async mockComplete(req: AuthenticatedRequest, res: Response): Promise<void> {
    const body = mockCompleteSchema.parse(req.body);
    const result = await billingService.completeMockPayment({
      userId: req.user!.id,
      orderId: body.orderId,
      planId: body.planId,
      outcome: body.outcome,
      reason: body.reason,
    });
    sendSuccess(res, result);
  },

  async razorpayVerify(req: AuthenticatedRequest, res: Response): Promise<void> {
    const body = razorpayVerifySchema.parse(req.body);
    const result = await billingService.verifyRazorpayCallback({
      userId: req.user!.id,
      orderId: body.razorpay_order_id,
      paymentId: body.razorpay_payment_id,
      signature: body.razorpay_signature,
      planId: body.planId,
    });
    sendSuccess(res, result);
  },

  async webhook(req: Request, res: Response): Promise<void> {
    const rawBody =
      (req as RequestWithRawBody).rawBody ??
      Buffer.from(JSON.stringify(req.body ?? {}), 'utf8');

    const razorpaySig = req.headers['x-razorpay-signature'] as string | undefined;
    const mockSig = req.headers['x-mock-signature'] as string | undefined;

    const providerHint = mockSig
      ? 'mock'
      : razorpaySig
        ? 'razorpay'
        : 'auto';
    const sig = mockSig ?? razorpaySig;

    const result = await billingService.processWebhook(providerHint, rawBody, sig);
    sendSuccess(res, result);
  },
};
