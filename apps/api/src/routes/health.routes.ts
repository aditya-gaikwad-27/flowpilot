import { Router } from 'express';
import { isDatabaseReady } from '../config/db';
import { sendError, sendSuccess } from '../utils/apiResponse';

export const healthRouter = Router();

healthRouter.get('/health', async (_req, res) => {
  const dbReady = await isDatabaseReady();
  sendSuccess(res, {
    status: 'ok',
    service: 'flowpilot-api',
    database: dbReady ? 'connected' : 'disconnected',
    timestamp: new Date().toISOString(),
  });
});

healthRouter.get('/ready', async (_req, res) => {
  const dbReady = await isDatabaseReady();
  if (!dbReady) {
    sendError(res, 503, 'SERVICE_UNAVAILABLE', 'Database not ready');
    return;
  }
  sendSuccess(res, {
    status: 'ready',
    database: 'connected',
    timestamp: new Date().toISOString(),
  });
});
