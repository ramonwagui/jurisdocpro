import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import prisma from '../prisma';
import { formatZodError } from '../utils/validation';
import { getUser } from '../utils/auth';
import { canManageProcess, sendForbidden } from '../utils/authorization';

const createDeadlineSchema = z.object({
  descricao: z.string().min(1, 'Descrição é obrigatória'),
  dataPrazo: z.string().transform((str) => new Date(str)),
  responsavelId: z.string().uuid().optional(),
});

const updateStatusSchema = z.object({
  status: z.enum(['PENDENTE', 'CUMPRIDO', 'DESCUMPRIDO']),
});

export async function deadlineRoutes(app: FastifyInstance) {
  app.get('/processes/:processId/deadlines', {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    const { processId } = request.params as { processId: string };

    const process = await prisma.process.findUnique({ where: { id: processId } });

    if (!process) {
      return reply.status(404).send({
        error: 'NOT_FOUND',
        message: 'Processo não encontrado',
      });
    }

    const deadlines = await prisma.deadline.findMany({
      where: { processId },
      orderBy: { dataPrazo: 'asc' },
      include: {
        responsavel: {
          select: { id: true, nome: true },
        },
      },
    });

    return { data: deadlines };
  });

  app.post('/processes/:processId/deadlines', {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    try {
      const { processId } = request.params as { processId: string };
      const data = createDeadlineSchema.parse(request.body);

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

      if (data.responsavelId) {
        const user = await prisma.user.findUnique({ where: { id: data.responsavelId } });

        if (!user) {
          return reply.status(404).send({
            error: 'NOT_FOUND',
            message: 'Usuário responsável não encontrado',
          });
        }
      }

      const deadline = await prisma.deadline.create({
        data: {
          ...data,
          processId,
        },
        include: {
          responsavel: {
            select: { id: true, nome: true },
          },
        },
      });

      await prisma.process.update({
        where: { id: processId },
        data: { updatedAt: new Date() },
      });

      return reply.status(201).send({ deadline });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return reply.status(400).send(formatZodError(error));
      }
      throw error;
    }
  });

  app.patch('/deadlines/:id/status', {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      const { status } = updateStatusSchema.parse(request.body);

      const deadline = await prisma.deadline.findUnique({
        where: { id },
        include: {
          process: {
            select: {
              createdBy: true,
              assignedTo: true,
            },
          },
        },
      });

      if (!deadline) {
        return reply.status(404).send({
          error: 'NOT_FOUND',
          message: 'Prazo não encontrado',
        });
      }

      const user = getUser(request);
      if (!canManageProcess(user, deadline.process)) {
        return sendForbidden(reply);
      }

      const updated = await prisma.deadline.update({
        where: { id },
        data: { status },
        include: {
          responsavel: {
            select: { id: true, nome: true },
          },
        },
      });

      return { deadline: updated };
    } catch (error) {
      if (error instanceof z.ZodError) {
        return reply.status(400).send(formatZodError(error));
      }
      throw error;
    }
  });
}
