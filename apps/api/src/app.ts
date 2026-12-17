import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Request } from 'express';
import helmet from 'helmet';
import { getAllowedOrigins } from './config/env';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { adminRouter } from './routes/admin.routes';
import { authRouter } from './routes/auth.routes';
import { billingRouter } from './routes/billing.routes';
import { healthRouter } from './routes/health.routes';
import { runRouter } from './routes/run.routes';
import { websiteRouter } from './routes/website.routes';

export interface RequestWithRawBody extends Request {
  rawBody?: Buffer;
}

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) {
          callback(null, true);
          return;
        }
        const allowed = getAllowedOrigins();
        callback(null, allowed.includes(origin));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: [
        'Content-Type',
        'Authorization',
        'X-Razorpay-Signature',
        'X-Mock-Signature',
      ],
    })
  );

  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as RequestWithRawBody).rawBody = buf;
      },
    })
  );
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));
  app.use(cookieParser());

  app.use('/', healthRouter);
  app.use('/api/v1', healthRouter);
  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/billing', billingRouter);
  app.use('/api/v1/websites', websiteRouter);
  app.use('/api/v1/runs', runRouter);
  app.use('/api/v1/admin', adminRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
