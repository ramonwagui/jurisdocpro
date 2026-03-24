import { FastifyInstance } from 'fastify';
import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import prisma from '../prisma';
import { formatZodError } from '../utils/validation';
import { getUser } from '../utils/auth';
import { canManageProcess, sendForbidden } from '../utils/authorization';
import { getEnv } from '../config/env';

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

const accessLinkSchema = z.object({
  expiresInDays: z.coerce.number().int().min(1).max(90).optional(),
});

const DEFAULT_LINK_EXPIRATION_DAYS = 30;

function hashProcessLinkToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

function buildPublicProcessUrl(token: string) {
  const env = getEnv();
  return `${env.frontendPublicUrl.replace(/\/$/, '')}/consulta/${token}`;
}

function getCpfCnpjDigits(value?: string | null) {
  return (value || '').replace(/\D/g, '');
}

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

  app.get('/:id/access-link', {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const user = getUser(request);

    const process = await prisma.process.findUnique({
      where: { id },
      select: {
        id: true,
        createdBy: true,
        assignedTo: true,
        client: {
          select: {
            cpfCnpj: true,
          },
        },
        accessLink: {
          select: {
            id: true,
            expiresAt: true,
            revokedAt: true,
            lastAccessAt: true,
            createdAt: true,
            updatedAt: true,
          },
        },
      },
    });

    if (!process) {
      return reply.status(404).send({
        error: 'NOT_FOUND',
        message: 'Processo não encontrado',
      });
    }

    if (!canManageProcess(user, process)) {
      return sendForbidden(reply);
    }

    const cpfDigits = getCpfCnpjDigits(process.client?.cpfCnpj);
    const hasCpfCnpjForValidation = cpfDigits.length >= 4;
    const isActive = Boolean(
      process.accessLink &&
        !process.accessLink.revokedAt &&
        new Date(process.accessLink.expiresAt).getTime() > Date.now()
    );

    return {
      accessLink: process.accessLink
        ? {
            ...process.accessLink,
            isActive,
          }
        : null,
      hasCpfCnpjForValidation,
      validationHint: hasCpfCnpjForValidation ? cpfDigits.slice(-4) : null,
    };
  });

  app.post('/:id/access-link', {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      const { expiresInDays = DEFAULT_LINK_EXPIRATION_DAYS } = accessLinkSchema.parse(request.body || {});
      const user = getUser(request);

      const process = await prisma.process.findUnique({
        where: { id },
        select: {
          id: true,
          createdBy: true,
          assignedTo: true,
          client: {
            select: {
              cpfCnpj: true,
            },
          },
        },
      });

      if (!process) {
        return reply.status(404).send({
          error: 'NOT_FOUND',
          message: 'Processo não encontrado',
        });
      }

      if (!canManageProcess(user, process)) {
        return sendForbidden(reply);
      }

      const cpfDigits = getCpfCnpjDigits(process.client?.cpfCnpj);
      if (cpfDigits.length < 4) {
        return reply.status(400).send({
          error: 'VALIDATION_ERROR',
          message: 'Cliente do processo precisa ter CPF/CNPJ com pelo menos 4 dígitos para ativar o link',
          field: 'client.cpfCnpj',
        });
      }

      const publicToken = randomBytes(32).toString('hex');
      const tokenHash = hashProcessLinkToken(publicToken);
      const expiresAt = new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000);

      const accessLink = await prisma.processAccessLink.upsert({
        where: {
          processId: process.id,
        },
        create: {
          processId: process.id,
          tokenHash,
          expiresAt,
          revokedAt: null,
          lastAccessAt: null,
          createdBy: user.id,
        },
        update: {
          tokenHash,
          expiresAt,
          revokedAt: null,
          lastAccessAt: null,
          createdBy: user.id,
        },
        select: {
          id: true,
          expiresAt: true,
          revokedAt: true,
          createdAt: true,
          updatedAt: true,
          lastAccessAt: true,
        },
      });

      return reply.status(201).send({
        accessLink: {
          ...accessLink,
          isActive: true,
          url: buildPublicProcessUrl(publicToken),
        },
      });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return reply.status(400).send(formatZodError(error));
      }
      throw error;
    }
  });

  app.delete('/:id/access-link', {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const user = getUser(request);

    const process = await prisma.process.findUnique({
      where: { id },
      select: {
        id: true,
        createdBy: true,
        assignedTo: true,
      },
    });

    if (!process) {
      return reply.status(404).send({
        error: 'NOT_FOUND',
        message: 'Processo não encontrado',
      });
    }

    if (!canManageProcess(user, process)) {
      return sendForbidden(reply);
    }

    const existing = await prisma.processAccessLink.findUnique({
      where: { processId: process.id },
      select: { id: true },
    });

    if (!existing) {
      return reply.status(404).send({
        error: 'NOT_FOUND',
        message: 'Link de acesso não encontrado para este processo',
      });
    }

    const revoked = await prisma.processAccessLink.update({
      where: { processId: process.id },
      data: {
        revokedAt: new Date(),
      },
      select: {
        id: true,
        expiresAt: true,
        revokedAt: true,
        lastAccessAt: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    return {
      accessLink: {
        ...revoked,
        isActive: false,
      },
    };
  });
}
