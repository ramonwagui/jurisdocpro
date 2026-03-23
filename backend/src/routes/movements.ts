import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import prisma from '../prisma';
import { formatZodError } from '../utils/validation';
import { getUser } from '../utils/auth';
import { canManageProcess, sendForbidden } from '../utils/authorization';

const createMovementSchema = z.object({
  data: z.string().transform((str) => new Date(str)),
  descricao: z.string().min(1, 'Descrição é obrigatória'),
});

export async function movementRoutes(app: FastifyInstance) {
  app.get('/processes/:processId/movements', {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    const { processId } = request.params as { processId: string };
    const { page = '1', limit = '20' } = request.query as { page?: string; limit?: string };

    const skip = (Number(page) - 1) * Number(limit);

    const process = await prisma.process.findUnique({ where: { id: processId } });

    if (!process) {
      return reply.status(404).send({
        error: 'NOT_FOUND',
        message: 'Processo não encontrado',
      });
    }

    const [movements, total] = await Promise.all([
      prisma.movement.findMany({
        where: { processId },
        skip,
        take: Number(limit),
        orderBy: { data: 'desc' },
        include: {
          creator: {
            select: { id: true, nome: true },
          },
        },
      }),
      prisma.movement.count({ where: { processId } }),
    ]);

    return {
      data: movements,
      pagination: {
        page: Number(page),
        limit: Number(limit),
        total,
        totalPages: Math.ceil(total / Number(limit)),
      },
    };
  });

  app.post('/processes/:processId/movements', {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    try {
      const { processId } = request.params as { processId: string };
      const { id: userId } = getUser(request);
      const data = createMovementSchema.parse(request.body);

      const process = await prisma.process.findUnique({ where: { id: processId } });

      if (!process) {
        return reply.status(404).send({
          error: 'NOT_FOUND',
          message: 'Processo não encontrado',
        });
      }

      const user = getUser(request);
      if (!canManageProcess(user, process)) {
        return sendForbidden(reply);
      }

      const movement = await prisma.movement.create({
        data: {
          ...data,
          processId,
          createdBy: userId,
        },
        include: {
          creator: {
            select: { id: true, nome: true },
          },
        },
      });

      await prisma.process.update({
        where: { id: processId },
        data: { updatedAt: new Date() },
      });

      return reply.status(201).send({ movement });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return reply.status(400).send(formatZodError(error));
      }
      throw error;
    }
  });
}
