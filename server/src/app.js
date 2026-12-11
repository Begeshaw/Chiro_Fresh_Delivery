import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import healthRoutes from './routes/healthRoutes.js';
import { createAuthRoutes } from './routes/authRoutes.js';
import { createAdminRoutes } from './routes/adminRoutes.js';
import { createKebeleRoutes } from './routes/kebeleRoutes.js';
import { createCategoryRoutes } from './routes/categoryRoutes.js';
import { createFarmerProductRoutes, createProductRoutes } from './routes/productRoutes.js';
import { createFarmerOrderRoutes, createOrderRoutes } from './routes/orderRoutes.js';
import { createPaymentRoutes } from './routes/paymentRoutes.js';
import { createWalletRoutes } from './routes/walletRoutes.js';
import {
  createAdminDeliveryRoutes,
  createDriverDeliveryRoutes,
} from './routes/deliveryRoutes.js';
import { createNotificationRoutes } from './routes/notificationRoutes.js';
import {
  createFarmerSettlementRoutes,
  createFeedbackRoutes,
} from './routes/feedbackRoutes.js';
import { createFavoriteRoutes } from './routes/favoriteRoutes.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { getSupabaseAdmin, isSupabaseConfigured } from './services/supabaseAdmin.js';
import { createChapaClient } from './services/chapaService.js';
import { getEnv } from './utils/env.js';

/**
 * Creates the configured Express application.
 * Exported without calling listen() so it works both locally and on Vercel serverless.
 */
export function createApp(deps = {}) {
  const getClient = deps.getSupabaseClient || getSupabaseAdmin;
  const checkConfigured = deps.isSupabaseConfigured || isSupabaseConfigured;
  const chapaClient = deps.chapaClient || createChapaClient();

  const app = express();
  const { allowedOrigins } = getEnv();

  app.set('trust proxy', 1);

  // Security headers
  app.use(helmet());

  // CORS allow-list
  app.use(
    cors({
      origin(origin, callback) {
        // Allow non-browser tools (like curl/Supertest) and configured frontend origins
        if (!origin || allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        const corsError = new Error('Not allowed by CORS');
        corsError.statusCode = 403;
        return callback(corsError);
      },
      credentials: true,
    })
  );

  // Basic API rate limiting (stateless default store; suitable per-instance)
  app.use(
    '/api',
    rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 300,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: 'Too many requests, please try again later.' },
    })
  );

  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        req.rawBody = buf.toString('utf8');
      },
    })
  );

  app.use('/api/health', healthRoutes);
  app.use('/api/auth', createAuthRoutes(getClient));
  app.use('/api/admin', createAdminRoutes(getClient));
  app.use('/api/kebeles', createKebeleRoutes(getClient, checkConfigured));
  app.use('/api/categories', createCategoryRoutes(getClient, checkConfigured));
  app.use('/api/products', createProductRoutes(getClient, checkConfigured));
  app.use('/api/farmer/products', createFarmerProductRoutes(getClient, checkConfigured));
  app.use('/api/orders', createOrderRoutes(getClient));
  app.use('/api/farmer/orders', createFarmerOrderRoutes(getClient));
  app.use('/api/payments', createPaymentRoutes(getClient, chapaClient));
  app.use('/api/wallet', createWalletRoutes(getClient));
  app.use('/api/admin/deliveries', createAdminDeliveryRoutes(getClient));
  app.use('/api/driver/deliveries', createDriverDeliveryRoutes(getClient));
  app.use('/api/notifications', createNotificationRoutes(getClient));
  app.use('/api/feedback', createFeedbackRoutes(getClient));
  app.use('/api/farmer/settlements', createFarmerSettlementRoutes(getClient));
  app.use('/api/favorites', createFavoriteRoutes(getClient));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

const app = createApp();
export default app;
