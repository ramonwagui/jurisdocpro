import { FastifyInstance } from 'fastify';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { z } from 'zod';
import prisma from '../prisma';
import { getUser } from '../utils/auth';
import { hasAnyRole, sendForbidden } from '../utils/authorization';
import { validateDocumentFile, getSafeUploadExtension } from '../utils/fileValidation';
import { getEnv } from '../config/env';
import { extractTextFromArchiveFile } from '../services/archiveIndexer';
import { answerQuestionFromDocumentText } from '../services/archiveAssistant';
import { buildSnippet, normalizeSearchText } from '../utils/text';
import { formatZodError } from '../utils/validation';

const searchSchema = z.object({
  page: z.string().optional(),
  limit: z.string().optional(),
  q: z.string().optional(),
  extensao: z.string().optional(),
  indexStatus: z.enum(['PENDING_INDEX', 'INDEXED', 'FAILED']).optional(),
  uploadedBy: z.string().uuid().optional(),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
  sizeMinMb: z.string().optional(),
  sizeMaxMb: z.string().optional(),
});

const uploadNameSchema = z.object({
  nome: z.string().trim().min(1).max(255).optional(),
});

const askArchiveQuestionSchema = z.object({
  question: z.string().trim().min(3).max(2000),
});

export async function archiveRoutes(app: FastifyInstance) {
  app.post('/archive/files/upload', {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    const user = getUser(request);

    const fileData = await request.file();
    if (!fileData) {
      return reply.status(400).send({
        error: 'VALIDATION_ERROR',
        message: 'Arquivo e obrigatorio',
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

    const fields = fileData.fields as Record<string, any>;
    const parsedName = uploadNameSchema.safeParse({
      nome: typeof fields.nome?.value === 'string' ? fields.nome.value : undefined,
    });

    if (!parsedName.success) {
      return reply.status(400).send(formatZodError(parsedName.error));
    }

    const extension = getSafeUploadExtension(fileData.filename);
    const originalName = path.basename(fileData.filename);
    const displayName = parsedName.data.nome || originalName;
    const normalizedDisplayName = normalizeSearchText(displayName);

    const archiveUploadsDir = path.resolve(process.cwd(), 'uploads', 'archive');
    if (!fs.existsSync(archiveUploadsDir)) {
      fs.mkdirSync(archiveUploadsDir, { recursive: true });
    }

    const storedFilename = `${randomUUID()}${extension}`;
    const filePath = path.join(archiveUploadsDir, storedFilename);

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
    const urlArquivo = `${backendBaseUrl}/uploads/archive/${storedFilename}`;

    const archiveFile = await prisma.archiveFile.create({
      data: {
        nome: displayName,
        nomeOriginal: originalName,
        nomeNormalized: normalizedDisplayName,
        extensao: extension,
        mimeType: fileData.mimetype,
        tamanhoBytes: uploadedBytes,
        urlArquivo,
        uploadedBy: user.id,
        indexStatus: 'PENDING_INDEX',
      },
      include: {
        uploader: {
          select: { id: true, nome: true },
        },
      },
    });

    try {
      const extractedText = await extractTextFromArchiveFile(filePath, extension);
      const normalizedText = normalizeSearchText(extractedText);

      await prisma.archiveFileContent.upsert({
        where: { archiveFileId: archiveFile.id },
        create: {
          archiveFileId: archiveFile.id,
          plainText: extractedText,
          plainTextNormalized: normalizedText,
        },
        update: {
          plainText: extractedText,
          plainTextNormalized: normalizedText,
        },
      });

      await prisma.archiveFile.update({
        where: { id: archiveFile.id },
        data: {
          indexStatus: 'INDEXED',
          indexError: null,
        },
      });
    } catch (error) {
      await prisma.archiveFile.update({
        where: { id: archiveFile.id },
        data: {
          indexStatus: 'FAILED',
          indexError: error instanceof Error ? error.message : 'Falha na indexacao',
        },
      });
    }

    const freshArchiveFile = await prisma.archiveFile.findUnique({
      where: { id: archiveFile.id },
      include: {
        uploader: {
          select: { id: true, nome: true },
        },
      },
    });

    return reply.status(201).send({ archiveFile: freshArchiveFile });
  });

  app.get('/archive/files', {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    try {
      const query = searchSchema.parse(request.query);
      const page = Math.max(1, Number(query.page || '1'));
      const limit = Math.min(100, Math.max(1, Number(query.limit || '20')));
      const q = query.q?.trim() || '';
      const normalizedQ = normalizeSearchText(q);

      const where: Record<string, any> = {};

      if (query.extensao) {
        const ext = query.extensao.toLowerCase();
        where.extensao = ext.startsWith('.') ? ext : `.${ext}`;
      }

      if (query.indexStatus) {
        where.indexStatus = query.indexStatus;
      }

      if (query.uploadedBy) {
        where.uploadedBy = query.uploadedBy;
      }

      if (query.dateFrom || query.dateTo) {
        where.createdAt = {};
        if (query.dateFrom) {
          where.createdAt.gte = new Date(query.dateFrom);
        }
        if (query.dateTo) {
          const endDate = new Date(query.dateTo);
          endDate.setHours(23, 59, 59, 999);
          where.createdAt.lte = endDate;
        }
      }

      if (query.sizeMinMb || query.sizeMaxMb) {
        where.tamanhoBytes = {};

        if (query.sizeMinMb) {
          const sizeMinMb = Math.max(0, Number(query.sizeMinMb));
          where.tamanhoBytes.gte = Math.floor(sizeMinMb * 1024 * 1024);
        }

        if (query.sizeMaxMb) {
          const sizeMaxMb = Math.max(0, Number(query.sizeMaxMb));
          where.tamanhoBytes.lte = Math.floor(sizeMaxMb * 1024 * 1024);
        }
      }

      if (normalizedQ) {
        where.OR = [
          { nomeNormalized: { contains: normalizedQ } },
          { content: { plainTextNormalized: { contains: normalizedQ } } },
        ];
      }

      const files = await prisma.archiveFile.findMany({
        where,
        include: {
          uploader: {
            select: { id: true, nome: true },
          },
          content: {
            select: {
              plainText: true,
              plainTextNormalized: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      });

      let rankedFiles = files.map((file) => {
        let score = 0;
        let snippet = '';

        if (normalizedQ) {
          if (file.nomeNormalized === normalizedQ) {
            score += 120;
          } else if (file.nomeNormalized.includes(normalizedQ)) {
            score += 80;
          }

          if (file.content?.plainTextNormalized.includes(normalizedQ)) {
            score += 40;
            snippet = buildSnippet(file.content.plainText, q);
          }
        }

        return {
          ...file,
          _score: score,
          snippet,
        };
      });

      if (normalizedQ) {
        rankedFiles = rankedFiles.sort((a, b) => {
          if (b._score !== a._score) return b._score - a._score;
          return +new Date(b.createdAt) - +new Date(a.createdAt);
        });
      }

      const total = rankedFiles.length;
      const start = (page - 1) * limit;
      const paginated = rankedFiles.slice(start, start + limit).map((file) => {
        const { content, _score, ...rest } = file;
        return rest;
      });

      return {
        data: paginated,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      };
    } catch (error) {
      if (error instanceof z.ZodError) {
        return reply.status(400).send(formatZodError(error));
      }
      throw error;
    }
  });

  app.get('/archive/files/filters', {
    preHandler: [app.authenticate],
  }, async () => {
    const [uploaders, extensions] = await Promise.all([
      prisma.archiveFile.findMany({
        where: { uploadedBy: { not: null } },
        distinct: ['uploadedBy'],
        select: {
          uploadedBy: true,
          uploader: {
            select: { id: true, nome: true },
          },
        },
      }),
      prisma.archiveFile.findMany({
        distinct: ['extensao'],
        select: { extensao: true },
        orderBy: { extensao: 'asc' },
      }),
    ]);

    return {
      uploaders: uploaders
        .map((row) => row.uploader)
        .filter((item): item is { id: string; nome: string } => Boolean(item)),
      extensions: extensions.map((row) => row.extensao),
      statuses: ['PENDING_INDEX', 'INDEXED', 'FAILED'],
    };
  });

  app.get('/archive/files/:id', {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    const { id } = request.params as { id: string };

    const archiveFile = await prisma.archiveFile.findUnique({
      where: { id },
      include: {
        uploader: {
          select: { id: true, nome: true },
        },
        content: {
          select: { plainText: true },
        },
      },
    });

    if (!archiveFile) {
      return reply.status(404).send({
        error: 'NOT_FOUND',
        message: 'Arquivo do acervo nao encontrado',
      });
    }

    return { archiveFile };
  });

  app.post('/archive/files/:id/reindex', {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const user = getUser(request);

    if (!hasAnyRole(user.cargo, ['ADMIN', 'SUPERVISOR'])) {
      return sendForbidden(reply);
    }

    const archiveFile = await prisma.archiveFile.findUnique({ where: { id } });

    if (!archiveFile) {
      return reply.status(404).send({
        error: 'NOT_FOUND',
        message: 'Arquivo do acervo nao encontrado',
      });
    }

    const marker = '/uploads/archive/';
    const markerIndex = archiveFile.urlArquivo.indexOf(marker);

    if (markerIndex < 0) {
      return reply.status(400).send({
        error: 'VALIDATION_ERROR',
        message: 'URL do arquivo invalida para reindexacao',
      });
    }

    const filename = decodeURIComponent(archiveFile.urlArquivo.slice(markerIndex + marker.length));
    const filePath = path.resolve(process.cwd(), 'uploads', 'archive', filename);

    if (!fs.existsSync(filePath)) {
      return reply.status(404).send({
        error: 'NOT_FOUND',
        message: 'Arquivo fisico nao encontrado para reindexacao',
      });
    }

    await prisma.archiveFile.update({
      where: { id },
      data: { indexStatus: 'PENDING_INDEX', indexError: null },
    });

    try {
      const extractedText = await extractTextFromArchiveFile(filePath, archiveFile.extensao);

      await prisma.archiveFileContent.upsert({
        where: { archiveFileId: archiveFile.id },
        create: {
          archiveFileId: archiveFile.id,
          plainText: extractedText,
          plainTextNormalized: normalizeSearchText(extractedText),
        },
        update: {
          plainText: extractedText,
          plainTextNormalized: normalizeSearchText(extractedText),
        },
      });

      await prisma.archiveFile.update({
        where: { id },
        data: { indexStatus: 'INDEXED', indexError: null },
      });
    } catch (error) {
      await prisma.archiveFile.update({
        where: { id },
        data: {
          indexStatus: 'FAILED',
          indexError: error instanceof Error ? error.message : 'Falha na indexacao',
        },
      });
    }

    const updated = await prisma.archiveFile.findUnique({
      where: { id },
      include: {
        uploader: {
          select: { id: true, nome: true },
        },
      },
    });

    return { archiveFile: updated };
  });

  app.delete('/archive/files/:id', {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const user = getUser(request);

    if (!hasAnyRole(user.cargo, ['ADMIN', 'SUPERVISOR'])) {
      return sendForbidden(reply);
    }

    const archiveFile = await prisma.archiveFile.findUnique({ where: { id } });

    if (!archiveFile) {
      return reply.status(404).send({
        error: 'NOT_FOUND',
        message: 'Arquivo do acervo nao encontrado',
      });
    }

    const marker = '/uploads/archive/';
    const markerIndex = archiveFile.urlArquivo.indexOf(marker);

    if (markerIndex >= 0) {
      const filename = decodeURIComponent(archiveFile.urlArquivo.slice(markerIndex + marker.length));
      const filePath = path.resolve(process.cwd(), 'uploads', 'archive', filename);

      try {
        if (fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        }
      } catch (error) {
        request.log.warn({ error, filePath }, 'Falha ao remover arquivo fisico do acervo');
      }
    }

    await prisma.archiveFile.delete({ where: { id } });

    return reply.status(204).send();
  });

  app.post('/archive/files/:id/ask', {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      const { question } = askArchiveQuestionSchema.parse(request.body);

      const archiveFile = await prisma.archiveFile.findUnique({
        where: { id },
        include: {
          content: {
            select: {
              plainText: true,
            },
          },
        },
      });

      if (!archiveFile) {
        return reply.status(404).send({
          error: 'NOT_FOUND',
          message: 'Arquivo do acervo nao encontrado',
        });
      }

      const plainText = archiveFile.content?.plainText || '';
      if (!plainText.trim()) {
        return {
          answer:
            'Este arquivo ainda nao possui texto indexado para responder perguntas. Tente reindexar o arquivo.',
          grounded: false,
          citations: [],
          source: 'fallback',
        };
      }

      const result = await answerQuestionFromDocumentText(plainText, question);

      return {
        answer: result.answer,
        grounded: result.grounded,
        citations: result.citations,
        source: result.source,
        policy: {
          scope: 'document-only',
          externalReferencesUsed: false,
        },
      };
    } catch (error) {
      if (error instanceof z.ZodError) {
        return reply.status(400).send(formatZodError(error));
      }
      throw error;
    }
  });
}
