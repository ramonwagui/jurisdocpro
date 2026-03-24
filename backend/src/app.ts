import Fastify from 'fastify';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import rateLimit from '@fastify/rate-limit';
import fs from 'node:fs';
import path from 'node:path';
import { authRoutes } from './routes/auth';
import { userRoutes } from './routes/users';
import { clientRoutes } from './routes/clients';
import { processRoutes } from './routes/processes';
import { movementRoutes } from './routes/movements';
import { deadlineRoutes } from './routes/deadlines';
import { hearingRoutes } from './routes/hearings';
import { documentRoutes } from './routes/documents';
import { adminSettingsRoutes } from './routes/adminSettings';
import { archiveRoutes } from './routes/archive';
import { publicProcessRoutes } from './routes/publicProcess';
import { authMiddleware } from './middlewares/auth';
import { getEnv } from './config/env';

export async function buildApp() {
  const env = getEnv();

  const uploadsDir = path.resolve(process.cwd(), 'uploads');
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }

  const app = Fastify({
    logger: {
      level: env.logLevel,
    },
  });

  await app.register(cors, {
    origin: (origin, cb) => {
      if (!origin) {
        cb(null, true);
        return;
      }

      if (env.corsOrigins.includes(origin)) {
        cb(null, true);
        return;
      }

      cb(new Error('Origin not allowed by CORS'), false);
    },
    credentials: true,
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });

  await app.register(jwt, {
    secret: env.jwtSecret,
    sign: {
      expiresIn: '8h',
    },
  });

  await app.register(rateLimit, {
    global: true,
    max: env.rateLimitMax,
    timeWindow: env.rateLimitTimeWindowMs,
    errorResponseBuilder: (_request, context) => {
      return {
        error: 'RATE_LIMIT_EXCEEDED',
        message: `Limite de requisicoes excedido. Tente novamente em ${Math.ceil(context.ttl / 1000)}s`,
      };
    },
  });

  await app.register(multipart, {
    limits: {
      fileSize: 50 * 1024 * 1024,
    },
  });

  await app.register(fastifyStatic, {
    root: uploadsDir,
    prefix: '/uploads/',
  });

  app.decorate('authenticate', authMiddleware);

  await app.register(authRoutes, { prefix: '/api/auth' });
  await app.register(userRoutes, { prefix: '/api/users' });
  await app.register(clientRoutes, { prefix: '/api/clients' });
  await app.register(processRoutes, { prefix: '/api/processes' });
  await app.register(movementRoutes, { prefix: '/api' });
  await app.register(deadlineRoutes, { prefix: '/api' });
  await app.register(hearingRoutes, { prefix: '/api' });
  await app.register(documentRoutes, { prefix: '/api' });
  await app.register(adminSettingsRoutes, { prefix: '/api' });
  await app.register(archiveRoutes, { prefix: '/api' });
  await app.register(publicProcessRoutes, { prefix: '/api/public' });

  app.get('/health', async () => {
    return { status: 'ok', timestamp: new Date().toISOString() };
  });

  return app;
}
