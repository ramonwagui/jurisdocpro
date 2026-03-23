import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import prisma from '../prisma';
import { formatZodError } from '../utils/validation';
import { getUser } from '../utils/auth';
import { canManageProcess, sendForbidden } from '../utils/authorization';
import { getEnv } from '../config/env';
import { getSafeUploadExtension, validateDocumentFile } from '../utils/fileValidation';

const createDocumentSchema = z.object({
  nome: z.string().min(1, 'Nome é obrigatório'),
  tipo: z.string().optional(),
});

export async function documentRoutes(app: FastifyInstance) {
  app.get('/processes/:processId/documents', {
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

    const documents = await prisma.document.findMany({
      where: { processId },
      orderBy: { createdAt: 'desc' },
      include: {
        uploader: {
          select: { id: true, nome: true },
        },
      },
    });

    return { data: documents };
  });

  app.post('/processes/:processId/documents/upload', {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    try {
      const { processId } = request.params as { processId: string };
      const { id: userId } = getUser(request);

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

      const processRecord = await prisma.process.findUnique({ where: { id: processId } });

      if (!processRecord) {
        return reply.status(404).send({
          error: 'NOT_FOUND',
          message: 'Processo não encontrado',
        });
      }

      const user = getUser(request);
      if (!canManageProcess(user, processRecord)) {
        return sendForbidden(reply);
      }

      const fields = fileData.fields as Record<string, any>;
      const nomeField = fields.nome;
      const tipoField = fields.tipo;

      const parsed = createDocumentSchema.parse({
        nome: typeof nomeField?.value === 'string' ? nomeField.value : fileData.filename,
        tipo: typeof tipoField?.value === 'string' ? tipoField.value : undefined,
      });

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

      const backendBaseUrl = getEnv().backendPublicUrl;
      const urlArquivo = `${backendBaseUrl}/uploads/${safeName}`;

      const document = await prisma.document.create({
        data: {
          nome: parsed.nome,
          tipo: parsed.tipo,
          urlArquivo,
          processId,
          uploadedBy: userId,
        },
        include: {
          uploader: {
            select: { id: true, nome: true },
          },
        },
      });

      await prisma.process.update({
        where: { id: processId },
        data: { updatedAt: new Date() },
      });

      return reply.status(201).send({ document });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return reply.status(400).send(formatZodError(error));
      }
      throw error;
    }
  });

  app.delete('/documents/:id', {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    const { id } = request.params as { id: string };

    const document = await prisma.document.findUnique({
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

    if (!document) {
      return reply.status(404).send({
        error: 'NOT_FOUND',
        message: 'Documento não encontrado',
      });
    }

    const user = getUser(request);
    if (!canManageProcess(user, document.process)) {
      return sendForbidden(reply);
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
        request.log.warn({ error, filePath }, 'Falha ao remover arquivo fisico do documento');
      }
    }

    await prisma.document.delete({ where: { id } });

    return reply.status(204).send();
  });
}
