import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import prisma from '../prisma';
import { formatZodError } from '../utils/validation';
import { getUser } from '../utils/auth';
import { canManageProcess, sendForbidden } from '../utils/authorization';

const createHearingSchema = z.object({
  tipo: z.string().optional(),
  dataHora: z.string().transform((str) => new Date(str)),
  local: z.string().optional(),
  linkVirtual: z.string().url().optional(),
});

const updateStatusSchema = z.object({
  status: z.enum(['AGENDADA', 'REALIZADA', 'ADIADA']),
});

export async function hearingRoutes(app: FastifyInstance) {
  app.get('/processes/:processId/hearings', {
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

    const hearings = await prisma.hearing.findMany({
      where: { processId },
      orderBy: { dataHora: 'asc' },
    });

    return { data: hearings };
  });

  app.post('/processes/:processId/hearings', {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    try {
      const { processId } = request.params as { processId: string };
      const data = createHearingSchema.parse(request.body);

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

      const hearing = await prisma.hearing.create({
        data: {
          ...data,
          processId,
        },
      });

      await prisma.process.update({
        where: { id: processId },
        data: { updatedAt: new Date() },
      });

      return reply.status(201).send({ hearing });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return reply.status(400).send(formatZodError(error));
      }
      throw error;
    }
  });

  app.patch('/hearings/:id/status', {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      const { status } = updateStatusSchema.parse(request.body);

      const hearing = await prisma.hearing.findUnique({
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

      if (!hearing) {
        return reply.status(404).send({
          error: 'NOT_FOUND',
          message: 'Audiência não encontrada',
        });
      }

      const user = getUser(request);
      if (!canManageProcess(user, hearing.process)) {
        return sendForbidden(reply);
      }

      const updated = await prisma.hearing.update({
        where: { id },
        data: { status },
      });

      return { hearing: updated };
    } catch (error) {
      if (error instanceof z.ZodError) {
        return reply.status(400).send(formatZodError(error));
      }
      throw error;
    }
  });
}
