import { FastifyInstance } from 'fastify';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { z } from 'zod';
import prisma from '../prisma';
import { formatZodError } from '../utils/validation';
import { getSafeUploadExtension, validateDocumentFile } from '../utils/fileValidation';
import { getEnv } from '../config/env';
import { getUser } from '../utils/auth';

const createClientSchema = z.object({
  nome: z.string().min(2, 'Nome deve ter pelo menos 2 caracteres'),
  cpfCnpj: z.string().optional(),
  email: z.string().email('Email inválido').optional(),
  telefone: z.string().optional(),
  endereco: z.string().optional(),
});

const updateClientSchema = createClientSchema.partial();

const createClientDocumentSchema = z.object({
  nome: z.string().min(1, 'Nome e obrigatorio'),
  tipo: z.string().optional(),
});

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
        documents: {
          select: {
            id: true,
            nome: true,
            tipo: true,
            urlArquivo: true,
            createdAt: true,
            uploader: {
              select: {
                id: true,
                nome: true,
              },
            },
          },
          orderBy: { createdAt: 'desc' },
          take: 30,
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

  app.post('/:id/documents/upload', {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      const { id: userId } = getUser(request);

      const client = await prisma.client.findUnique({ where: { id } });

      if (!client) {
        return reply.status(404).send({
          error: 'NOT_FOUND',
          message: 'Cliente não encontrado',
        });
      }

      const fileData = await request.file();
      if (!fileData) {
        return reply.status(400).send({
          error: 'VALIDATION_ERROR',
          message: 'Arquivo é obrigatório',
          field: 'arquivo',
        });
      }

      const fileValidationError = validateDocumentFile(fileData.filename, fileData.mimetype);
      if (fileValidationError) {
        return reply.status(400).send({
          error: 'VALIDATION_ERROR',
          message: fileValidationError,
          field: 'arquivo',
        });
      }

      const extension = getSafeUploadExtension(fileData.filename);
      const safeName = `${randomUUID()}${extension}`;
      const uploadsDir = path.resolve(process.cwd(), 'uploads');
      const filePath = path.join(uploadsDir, safeName);

      const systemSetting = await prisma.systemSetting.findUnique({
        where: { id: 'system' },
        select: { uploadLimitMb: true },
      });

      const uploadLimitMb = systemSetting?.uploadLimitMb ?? 20;
      const uploadLimitBytes = uploadLimitMb * 1024 * 1024;

      let uploadedBytes = 0;
      const byteCounter = new Transform({
        transform(chunk, _encoding, callback) {
          uploadedBytes += chunk.length;

          if (uploadedBytes > uploadLimitBytes) {
            callback(new Error('UPLOAD_LIMIT_EXCEEDED'));
            return;
          }

          callback(null, chunk);
        },
      });

      try {
        await pipeline(fileData.file, byteCounter, fs.createWriteStream(filePath));
      } catch (error) {
        if (fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        }

        if (error instanceof Error && error.message === 'UPLOAD_LIMIT_EXCEEDED') {
          return reply.status(413).send({
            error: 'PAYLOAD_TOO_LARGE',
            message: `Arquivo excede o limite de ${uploadLimitMb}MB configurado no painel admin`,
            field: 'arquivo',
          });
        }

        throw error;
      }

      const fields = fileData.fields as Record<string, any>;
      const nomeField = fields.nome;
      const tipoField = fields.tipo;

      const parsed = createClientDocumentSchema.parse({
        nome: typeof nomeField?.value === 'string' ? nomeField.value : fileData.filename,
        tipo: typeof tipoField?.value === 'string' ? tipoField.value : undefined,
      });

      const backendBaseUrl = getEnv().backendPublicUrl;
      const urlArquivo = `${backendBaseUrl}/uploads/${safeName}`;

      const document = await prisma.clientDocument.create({
        data: {
          nome: parsed.nome,
          tipo: parsed.tipo,
          urlArquivo,
          clientId: id,
          uploadedBy: userId,
        },
        include: {
          uploader: {
            select: { id: true, nome: true },
          },
        },
      });

      return reply.status(201).send({ document });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return reply.status(400).send(formatZodError(error));
      }
      throw error;
    }
  });

  app.delete('/documents/:documentId', {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    const { documentId } = request.params as { documentId: string };

    const document = await prisma.clientDocument.findUnique({
      where: { id: documentId },
    });

    if (!document) {
      return reply.status(404).send({
        error: 'NOT_FOUND',
        message: 'Documento do cliente não encontrado',
      });
    }

    let filename: string | undefined;

    try {
      if (document.urlArquivo.startsWith('http://') || document.urlArquivo.startsWith('https://')) {
        const parsedUrl = new URL(document.urlArquivo);
        const marker = '/uploads/';
        const markerIndex = parsedUrl.pathname.indexOf(marker);
        if (markerIndex >= 0) {
          filename = decodeURIComponent(parsedUrl.pathname.slice(markerIndex + marker.length));
        }
      } else {
        const marker = '/uploads/';
        const markerIndex = document.urlArquivo.indexOf(marker);
        if (markerIndex >= 0) {
          filename = document.urlArquivo.slice(markerIndex + marker.length);
        }
      }
    } catch {
      filename = undefined;
    }

    if (filename) {
      const filePath = path.resolve(process.cwd(), 'uploads', filename);
      try {
        if (fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        }
      } catch (error) {
        request.log.warn({ error, filePath }, 'Falha ao remover arquivo fisico do cliente');
      }
    }

    await prisma.clientDocument.delete({ where: { id: documentId } });

    return reply.status(204).send();
  });
}
