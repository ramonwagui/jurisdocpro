import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import prisma from '../prisma';
import { formatZodError } from '../utils/validation';
import { getUser } from '../utils/auth';
import { canManageProcess, sendForbidden } from '../utils/authorization';

const cnjRegex = /^\d{7}-\d{2}\.\d{4}\.\d{1}\.\d{2}\.\d{4}$/;

const createProcessSchema = z.object({
  numeroCnj: z.string().regex(cnjRegex, 'Formato CNJ inválido (NNNNNNN-DD.AAAA.J.TR.OOOO)'),
  vara: z.string().optional(),
  comarca: z.string().optional(),
  estado: z.string().max(2).optional(),
  tipoAcao: z.string().optional(),
  clientId: z.string().uuid().optional(),
  valorCausa: z.number().positive().optional(),
});

const updateProcessSchema = z.object({
  vara: z.string().optional(),
  comarca: z.string().optional(),
  estado: z.string().max(2).optional(),
  tipoAcao: z.string().optional(),
  status: z.enum(['ATIVO', 'ARQUIVADO', 'SUSPENSO']).optional(),
  clientId: z.string().uuid().optional(),
  valorCausa: z.number().positive().optional(),
});

export async function processRoutes(app: FastifyInstance) {
  app.get('/', {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    const { page = '1', limit = '20', status, clientId, assignedTo, search } = request.query as {
      page?: string;
      limit?: string;
      status?: string;
      clientId?: string;
      assignedTo?: string;
      search?: string;
    };

    const skip = (Number(page) - 1) * Number(limit);

    const where: any = {};

    if (status) where.status = status;
    if (clientId) where.clientId = clientId;
    if (assignedTo) where.assignedTo = assignedTo;

    if (search) {
      where.OR = [
        { numeroCnj: { contains: search } },
        { vara: { contains: search, mode: 'insensitive' } },
        { comarca: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [processes, total] = await Promise.all([
      prisma.process.findMany({
        where,
        skip,
        take: Number(limit),
        orderBy: { createdAt: 'desc' },
        include: {
          client: {
            select: { id: true, nome: true },
          },
          assigned: {
            select: { id: true, nome: true },
          },
          _count: {
            select: {
              movements: true,
              deadlines: true,
              hearings: true,
              documents: true,
            },
          },
        },
      }),
      prisma.process.count({ where }),
    ]);

    return {
      data: processes,
      pagination: {
        page: Number(page),
        limit: Number(limit),
        total,
        totalPages: Math.ceil(total / Number(limit)),
      },
    };
  });

  app.get('/:id', {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    const { id } = request.params as { id: string };

    const process = await prisma.process.findUnique({
      where: { id },
      include: {
        client: {
          select: { id: true, nome: true, cpfCnpj: true },
        },
        assigned: {
          select: { id: true, nome: true, email: true },
        },
        creator: {
          select: { id: true, nome: true },
        },
        movements: {
          orderBy: { data: 'desc' },
          take: 20,
        },
        deadlines: {
          orderBy: { dataPrazo: 'asc' },
        },
        hearings: {
          orderBy: { dataHora: 'asc' },
        },
        documents: {
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!process) {
      return reply.status(404).send({
        error: 'NOT_FOUND',
        message: 'Processo não encontrado',
      });
    }

    return { process };
  });

  app.post('/', {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    try {
      const data = createProcessSchema.parse(request.body);
      const { id: userId } = getUser(request);

      const existing = await prisma.process.findUnique({
        where: { numeroCnj: data.numeroCnj },
      });

      if (existing) {
        return reply.status(400).send({
          error: 'VALIDATION_ERROR',
          message: 'Número CNJ já cadastrado',
          field: 'numeroCnj',
        });
      }

      const process = await prisma.process.create({
        data: {
          ...data,
          createdBy: userId,
        },
        include: {
          client: {
            select: { id: true, nome: true },
          },
          assigned: {
            select: { id: true, nome: true },
          },
        },
      });

      return reply.status(201).send({ process });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return reply.status(400).send(formatZodError(error));
      }
      throw error;
    }
  });

  app.put('/:id', {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      const data = updateProcessSchema.parse(request.body);
      const user = getUser(request);

      const existing = await prisma.process.findUnique({ where: { id } });

      if (!existing) {
        return reply.status(404).send({
          error: 'NOT_FOUND',
          message: 'Processo não encontrado',
        });
      }

      if (!canManageProcess(user, existing)) {
        return sendForbidden(reply);
      }

      const process = await prisma.process.update({
        where: { id },
        data,
        include: {
          client: {
            select: { id: true, nome: true },
          },
          assigned: {
            select: { id: true, nome: true },
          },
        },
      });

      return { process };
    } catch (error) {
      if (error instanceof z.ZodError) {
        return reply.status(400).send(formatZodError(error));
      }
      throw error;
    }
  });

  app.delete('/:id', {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const user = getUser(request);

    const process = await prisma.process.findUnique({ where: { id } });

    if (!process) {
      return reply.status(404).send({
        error: 'NOT_FOUND',
        message: 'Processo não encontrado',
      });
    }

    if (!canManageProcess(user, process)) {
      return sendForbidden(reply);
    }

    await prisma.process.update({
      where: { id },
      data: { status: 'ARQUIVADO' },
    });

    return reply.status(204).send();
  });

  app.patch('/:id/assign', {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { userId } = request.body as { userId: string };
    const user = getUser(request);

    const process = await prisma.process.findUnique({ where: { id } });

    if (!process) {
      return reply.status(404).send({
        error: 'NOT_FOUND',
        message: 'Processo não encontrado',
      });
    }

    if (!canManageProcess(user, process)) {
      return sendForbidden(reply);
    }

    const assignee = await prisma.user.findUnique({ where: { id: userId } });

    if (!assignee) {
      return reply.status(404).send({
        error: 'NOT_FOUND',
        message: 'Usuário não encontrado',
      });
    }

    const updated = await prisma.process.update({
      where: { id },
      data: { assignedTo: userId },
      include: {
        assigned: {
          select: { id: true, nome: true },
        },
      },
    });

    return { process: updated };
  });
}
