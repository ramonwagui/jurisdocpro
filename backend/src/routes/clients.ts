import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import prisma from '../prisma';
import { formatZodError } from '../utils/validation';

const createClientSchema = z.object({
  nome: z.string().min(2, 'Nome deve ter pelo menos 2 caracteres'),
  cpfCnpj: z.string().optional(),
  email: z.string().email('Email inválido').optional(),
  telefone: z.string().optional(),
  endereco: z.string().optional(),
});

const updateClientSchema = createClientSchema.partial();

export async function clientRoutes(app: FastifyInstance) {
  app.get('/', {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    const { page = '1', limit = '20', search } = request.query as {
      page?: string;
      limit?: string;
      search?: string;
    };

    const skip = (Number(page) - 1) * Number(limit);

    const where = search
      ? {
          OR: [
            { nome: { contains: search, mode: 'insensitive' as const } },
            { cpfCnpj: { contains: search } },
            { email: { contains: search, mode: 'insensitive' as const } },
          ],
        }
      : {};

    const [clients, total] = await Promise.all([
      prisma.client.findMany({
        where,
        skip,
        take: Number(limit),
        orderBy: { createdAt: 'desc' },
        include: {
          _count: {
            select: { processes: true },
          },
        },
      }),
      prisma.client.count({ where }),
    ]);

    return {
      data: clients,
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

    const client = await prisma.client.findUnique({
      where: { id },
      include: {
        processes: {
          select: {
            id: true,
            numeroCnj: true,
            tipoAcao: true,
            status: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'desc' },
          take: 10,
        },
        _count: {
          select: { processes: true },
        },
      },
    });

    if (!client) {
      return reply.status(404).send({
        error: 'NOT_FOUND',
        message: 'Cliente não encontrado',
      });
    }

    return { client };
  });

  app.post('/', {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    try {
      const data = createClientSchema.parse(request.body);

      if (data.cpfCnpj) {
        const existing = await prisma.client.findUnique({
          where: { cpfCnpj: data.cpfCnpj },
        });

        if (existing) {
          return reply.status(400).send({
            error: 'VALIDATION_ERROR',
            message: 'CPF/CNPJ já cadastrado',
            field: 'cpfCnpj',
          });
        }
      }

      const client = await prisma.client.create({ data });

      return reply.status(201).send({ client });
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
      const data = updateClientSchema.parse(request.body);

      const existing = await prisma.client.findUnique({ where: { id } });

      if (!existing) {
        return reply.status(404).send({
          error: 'NOT_FOUND',
          message: 'Cliente não encontrado',
        });
      }

      if (data.cpfCnpj) {
        const cpfExists = await prisma.client.findUnique({
          where: { cpfCnpj: data.cpfCnpj },
        });

        if (cpfExists && cpfExists.id !== id) {
          return reply.status(400).send({
            error: 'VALIDATION_ERROR',
            message: 'CPF/CNPJ já cadastrado',
            field: 'cpfCnpj',
          });
        }
      }

      const client = await prisma.client.update({
        where: { id },
        data,
      });

      return { client };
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

    const client = await prisma.client.findUnique({ where: { id } });

    if (!client) {
      return reply.status(404).send({
        error: 'NOT_FOUND',
        message: 'Cliente não encontrado',
      });
    }

    await prisma.client.delete({ where: { id } });

    return reply.status(204).send();
  });
}
