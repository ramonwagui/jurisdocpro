import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import prisma from '../prisma';
import { formatZodError } from '../utils/validation';
import { authorize } from '../middlewares/authorize';

const updateUserSchema = z.object({
  nome: z.string().min(2, 'Nome deve ter pelo menos 2 caracteres').optional(),
  email: z.string().email('Email inválido').optional(),
  cargo: z.enum(['ADVOGADO', 'SECRETARIO', 'SUPERVISOR', 'ADMIN']).optional(),
});

export async function userRoutes(app: FastifyInstance) {
  app.get('/', {
    preHandler: [app.authenticate, authorize('ADMIN')],
  }, async (request, reply) => {
    const { page = '1', limit = '20' } = request.query as { page?: string; limit?: string };

    const skip = (Number(page) - 1) * Number(limit);

    const [users, total] = await Promise.all([
      prisma.user.findMany({
        skip,
        take: Number(limit),
        select: {
          id: true,
          nome: true,
          email: true,
          cargo: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.user.count(),
    ]);

    return {
      data: users,
      pagination: {
        page: Number(page),
        limit: Number(limit),
        total,
        totalPages: Math.ceil(total / Number(limit)),
      },
    };
  });

  app.get('/:id', {
    preHandler: [app.authenticate, authorize('ADMIN')],
  }, async (request, reply) => {
    const { id } = request.params as { id: string };

    const user = await prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        nome: true,
        email: true,
        cargo: true,
        createdAt: true,
        _count: {
          select: {
            processes: true,
          },
        },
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

  app.put('/:id', {
    preHandler: [app.authenticate, authorize('ADMIN')],
  }, async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      const data = updateUserSchema.parse(request.body);

      const existingUser = await prisma.user.findUnique({ where: { id } });

      if (!existingUser) {
        return reply.status(404).send({
          error: 'NOT_FOUND',
          message: 'Usuário não encontrado',
        });
      }

      if (data.email) {
        const emailExists = await prisma.user.findUnique({
          where: { email: data.email },
        });

        if (emailExists && emailExists.id !== id) {
          return reply.status(400).send({
            error: 'VALIDATION_ERROR',
            message: 'Email já cadastrado',
            field: 'email',
          });
        }
      }

      const user = await prisma.user.update({
        where: { id },
        data,
        select: {
          id: true,
          nome: true,
          email: true,
          cargo: true,
          createdAt: true,
        },
      });

      return { user };
    } catch (error) {
      if (error instanceof z.ZodError) {
        return reply.status(400).send(formatZodError(error));
      }
      throw error;
    }
  });

  app.delete('/:id', {
    preHandler: [app.authenticate, authorize('ADMIN')],
  }, async (request, reply) => {
    const { id } = request.params as { id: string };

    const user = await prisma.user.findUnique({ where: { id } });

    if (!user) {
      return reply.status(404).send({
        error: 'NOT_FOUND',
        message: 'Usuário não encontrado',
      });
    }

    await prisma.user.delete({ where: { id } });

    return reply.status(204).send();
  });
}
