import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import prisma from '../prisma';
import { formatZodError } from '../utils/validation';
import { answerQuestionFromProcess } from '../services/processAssistant';

const validateProcessAccessSchema = z.object({
  cpfLast4: z.string().trim().regex(/^\d{4}$/, 'Informe exatamente os 4 ultimos digitos do CPF/CNPJ'),
  processNumber: z.string().trim().min(7, 'Informe o numero do processo').max(40, 'Numero do processo invalido'),
});

const askPublicProcessQuestionSchema = z.object({
  question: z.string().trim().min(3).max(2000),
});

interface PublicAccessJwtPayload {
  scope: 'public_process';
  processId: string;
  linkId: string;
}

function hashProcessLinkToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

function sanitizeDigits(value?: string | null) {
  return (value || '').replace(/\D/g, '');
}

function normalizeProcessNumber(value: string) {
  return sanitizeDigits(value);
}

async function authorizePublicProcessAccess(
  request: FastifyRequest,
  reply: FastifyReply,
  token: string
) {
  try {
    await request.jwtVerify<PublicAccessJwtPayload>();
  } catch {
    reply.status(401).send({
      error: 'UNAUTHORIZED',
      message: 'Sessao publica invalida ou expirada',
    });
    return null;
  }

  const payload = request.user as PublicAccessJwtPayload;
  if (!payload || payload.scope !== 'public_process') {
    reply.status(401).send({
      error: 'UNAUTHORIZED',
      message: 'Sessao publica invalida',
    });
    return null;
  }

  const tokenHash = hashProcessLinkToken(token);

  const accessLink = await prisma.processAccessLink.findFirst({
    where: {
      id: payload.linkId,
      processId: payload.processId,
      tokenHash,
      revokedAt: null,
      expiresAt: {
        gt: new Date(),
      },
    },
  });

  if (!accessLink) {
    reply.status(401).send({
      error: 'UNAUTHORIZED',
      message: 'Link invalido, expirado ou revogado',
    });
    return null;
  }

  return payload;
}

export async function publicProcessRoutes(app: FastifyInstance) {
  app.post('/process/:token/validate', {
    config: {
      rateLimit: {
        max: 10,
        timeWindow: 60 * 1000,
      },
    },
  }, async (request, reply) => {
    try {
      const { token } = request.params as { token: string };
      const { cpfLast4, processNumber } = validateProcessAccessSchema.parse(request.body || {});
      const tokenHash = hashProcessLinkToken(token);

      const accessLink = await prisma.processAccessLink.findFirst({
        where: {
          tokenHash,
          revokedAt: null,
          expiresAt: {
            gt: new Date(),
          },
        },
        include: {
          process: {
            select: {
              id: true,
              numeroCnj: true,
              client: {
                select: {
                  nome: true,
                  cpfCnpj: true,
                },
              },
            },
          },
        },
      });

      if (!accessLink) {
        return reply.status(401).send({
          error: 'UNAUTHORIZED',
          message: 'Link invalido, expirado ou revogado',
        });
      }

      const requestedProcessNumber = normalizeProcessNumber(processNumber);
      const realProcessNumber = normalizeProcessNumber(accessLink.process.numeroCnj);

      if (!requestedProcessNumber || requestedProcessNumber !== realProcessNumber) {
        return reply.status(401).send({
          error: 'UNAUTHORIZED',
          message: 'Numero do processo nao confere',
        });
      }

      const clientDigits = sanitizeDigits(accessLink.process.client?.cpfCnpj);
      if (clientDigits.length < 4 || !clientDigits.endsWith(cpfLast4)) {
        return reply.status(401).send({
          error: 'UNAUTHORIZED',
          message: 'Validacao de CPF/CNPJ nao confere',
        });
      }

      await prisma.processAccessLink.update({
        where: { id: accessLink.id },
        data: { lastAccessAt: new Date() },
      });

      const accessToken = app.jwt.sign(
        {
          scope: 'public_process',
          processId: accessLink.process.id,
          linkId: accessLink.id,
        },
        {
          expiresIn: '45m',
        }
      );

      return {
        accessToken,
        accessTokenExpiresInMinutes: 45,
        process: {
          id: accessLink.process.id,
          numeroCnj: accessLink.process.numeroCnj,
          clientName: accessLink.process.client?.nome || null,
        },
      };
    } catch (error) {
      if (error instanceof z.ZodError) {
        return reply.status(400).send(formatZodError(error));
      }
      throw error;
    }
  });

  app.get('/process/:token', {
    config: {
      rateLimit: {
        max: 60,
        timeWindow: 60 * 1000,
      },
    },
  }, async (request, reply) => {
    const { token } = request.params as { token: string };
    const authResult = await authorizePublicProcessAccess(request, reply, token);
    if (!authResult) {
      return;
    }

    const process = await prisma.process.findUnique({
      where: { id: authResult.processId },
      include: {
        client: {
          select: {
            nome: true,
          },
        },
        movements: {
          orderBy: { data: 'desc' },
          take: 30,
        },
        deadlines: {
          orderBy: { dataPrazo: 'asc' },
          take: 30,
        },
        hearings: {
          orderBy: { dataHora: 'asc' },
          take: 30,
        },
        documents: {
          orderBy: { createdAt: 'desc' },
          take: 30,
          select: {
            id: true,
            nome: true,
            tipo: true,
            createdAt: true,
          },
        },
      },
    });

    if (!process) {
      return reply.status(404).send({
        error: 'NOT_FOUND',
        message: 'Processo nao encontrado',
      });
    }

    return {
      process,
      policy: {
        scope: 'process-only',
      },
    };
  });

  app.post('/process/:token/chat', {
    config: {
      rateLimit: {
        max: 20,
        timeWindow: 60 * 1000,
      },
    },
  }, async (request, reply) => {
    try {
      const { token } = request.params as { token: string };
      const authResult = await authorizePublicProcessAccess(request, reply, token);
      if (!authResult) {
        return;
      }

      const { question } = askPublicProcessQuestionSchema.parse(request.body || {});

      const process = await prisma.process.findUnique({
        where: { id: authResult.processId },
        include: {
          client: {
            select: {
              nome: true,
            },
          },
          movements: {
            orderBy: { data: 'desc' },
            take: 40,
          },
          deadlines: {
            orderBy: { dataPrazo: 'asc' },
            take: 40,
          },
          hearings: {
            orderBy: { dataHora: 'asc' },
            take: 40,
          },
          documents: {
            orderBy: { createdAt: 'desc' },
            take: 40,
            select: {
              nome: true,
              tipo: true,
              createdAt: true,
            },
          },
        },
      });

      if (!process) {
        return reply.status(404).send({
          error: 'NOT_FOUND',
          message: 'Processo nao encontrado',
        });
      }

      await prisma.processAccessLink.update({
        where: { id: authResult.linkId },
        data: { lastAccessAt: new Date() },
      });

      const result = await answerQuestionFromProcess(process, question);

      return {
        answer: result.answer,
        grounded: result.grounded,
        citations: result.citations,
        source: result.source,
        insight: result.insight,
        policy: {
          scope: 'process-only',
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
