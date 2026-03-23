import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import prisma from '../prisma';
import { formatZodError } from '../utils/validation';
import { getUser } from '../utils/auth';
import { authorize } from '../middlewares/authorize';
import { getEnv } from '../config/env';

const loginSchema = z.object({
  email: z.string().email('Email inválido'),
  senha: z.string().min(6, 'Senha deve ter pelo menos 6 caracteres'),
});

const registerSchema = z.object({
  nome: z.string().min(2, 'Nome deve ter pelo menos 2 caracteres'),
  email: z.string().email('Email inválido'),
  senha: z.string().min(6, 'Senha deve ter pelo menos 6 caracteres'),
  cargo: z.enum(['ADVOGADO', 'SECRETARIO', 'SUPERVISOR', 'ADMIN']),
});

export async function authRoutes(app: FastifyInstance) {
  const env = getEnv();

  app.post('/login', {
    config: {
      rateLimit: {
        max: env.loginRateLimitMax,
        timeWindow: env.loginRateLimitTimeWindowMs,
      },
    },
  }, async (request, reply) => {
    try {
      const { email, senha } = loginSchema.parse(request.body);

      const user = await prisma.user.findUnique({
        where: { email },
      });

      if (!user) {
        return reply.status(401).send({
          error: 'UNAUTHORIZED',
          message: 'Email ou senha incorretos',
        });
      }

      const validPassword = await bcrypt.compare(senha, user.senhaHash);

      if (!validPassword) {
        return reply.status(401).send({
          error: 'UNAUTHORIZED',
          message: 'Email ou senha incorretos',
        });
      }

      const token = app.jwt.sign({
        id: user.id,
        email: user.email,
        cargo: user.cargo,
      });

      return {
        token,
        user: {
          id: user.id,
          nome: user.nome,
          email: user.email,
          cargo: user.cargo,
        },
      };
    } catch (error) {
      if (error instanceof z.ZodError) {
        return reply.status(400).send(formatZodError(error));
      }
      throw error;
    }
  });

  app.post('/register', {
    preHandler: [app.authenticate, authorize('ADMIN')],
  }, async (request, reply) => {
    try {
      const { nome, email, senha, cargo } = registerSchema.parse(request.body);

      const existingUser = await prisma.user.findUnique({
        where: { email },
      });

      if (existingUser) {
        return reply.status(400).send({
          error: 'VALIDATION_ERROR',
          message: 'Email já cadastrado',
          field: 'email',
        });
      }

      const salt = await bcrypt.genSalt(12);
      const senhaHash = await bcrypt.hash(senha, salt);

      const user = await prisma.user.create({
        data: {
          nome,
          email,
          senhaHash,
          cargo,
        },
      });

      const token = app.jwt.sign({
        id: user.id,
        email: user.email,
        cargo: user.cargo,
      });

      return reply.status(201).send({
        token,
        user: {
          id: user.id,
          nome: user.nome,
          email: user.email,
          cargo: user.cargo,
        },
      });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return reply.status(400).send(formatZodError(error));
      }
      throw error;
    }
  });

  app.get('/me', {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    const { id } = getUser(request);

    const user = await prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        nome: true,
        email: true,
        cargo: true,
        createdAt: true,
      },
    });

    if (!user) {
      return reply.status(404).send({
        error: 'NOT_FOUND',
        message: 'Usuário não encontrado',
      });
    }

    return { user };
  });
}
