import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import prisma from '../src/prisma';

const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

function makeEmail(prefix: string) {
  return `${prefix}-${runId}@example.com`;
}

function makeCnj() {
  const n1 = Math.floor(Math.random() * 10000000).toString().padStart(7, '0');
  const n2 = Math.floor(Math.random() * 100).toString().padStart(2, '0');
  const tr = Math.floor(Math.random() * 100).toString().padStart(2, '0');
  const n3 = Math.floor(Math.random() * 10000).toString().padStart(4, '0');
  return `${n1}-${n2}.2026.1.${tr}.${n3}`;
}

function makeCpf() {
  const raw = `${Date.now()}${Math.floor(Math.random() * 10000)}`.replace(/\D/g, '');
  return raw.slice(0, 11).padStart(11, '0');
}

function extractTokenFromUrl(url: string) {
  const parsed = new URL(url);
  const token = parsed.pathname.split('/').pop();

  if (!token) {
    throw new Error('Nao foi possivel extrair token da URL');
  }

  return token;
}

describe('Public process link flow', () => {
  let app: Awaited<ReturnType<typeof buildApp>>;
  let adminToken = '';
  let adminId = '';

  beforeAll(async () => {
    app = await buildApp();
    await app.ready();

    const admin = await prisma.user.create({
      data: {
        nome: `Admin Public ${runId}`,
        email: makeEmail('admin-public'),
        senhaHash: 'hash',
        cargo: 'ADMIN',
      },
    });

    adminId = admin.id;
    adminToken = app.jwt.sign({ id: admin.id, email: admin.email, cargo: admin.cargo });
  });

  afterAll(async () => {
    await prisma.process.deleteMany({
      where: { createdBy: adminId },
    });

    await prisma.client.deleteMany({
      where: {
        nome: {
          contains: runId,
        },
      },
    });

    await prisma.user.deleteMany({
      where: {
        email: {
          contains: runId,
        },
      },
    });

    await app.close();
  });

  it('valida acesso com CPF parcial correto e bloqueia CPF incorreto', async () => {
    const cpf = makeCpf();

    const client = await prisma.client.create({
      data: {
        nome: `Cliente Publico ${runId}`,
        cpfCnpj: cpf,
      },
    });

    const process = await prisma.process.create({
      data: {
        numeroCnj: makeCnj(),
        clientId: client.id,
        createdBy: adminId,
      },
    });

    const createLinkResponse = await app.inject({
      method: 'POST',
      url: `/api/processes/${process.id}/access-link`,
      headers: {
        authorization: `Bearer ${adminToken}`,
      },
      payload: {
        expiresInDays: 30,
      },
    });

    expect(createLinkResponse.statusCode).toBe(201);

    const createdLinkBody = createLinkResponse.json() as {
      accessLink: { url: string };
    };
    const publicToken = extractTokenFromUrl(createdLinkBody.accessLink.url);

    const wrongValidation = await app.inject({
      method: 'POST',
      url: `/api/public/process/${publicToken}/validate`,
      payload: {
        processNumber: process.numeroCnj,
        cpfLast4: '0000',
      },
    });

    expect(wrongValidation.statusCode).toBe(401);

    const wrongProcessNumberValidation = await app.inject({
      method: 'POST',
      url: `/api/public/process/${publicToken}/validate`,
      payload: {
        processNumber: '9999999-99.9999.9.99.9999',
        cpfLast4: cpf.slice(-4),
      },
    });

    expect(wrongProcessNumberValidation.statusCode).toBe(401);

    const correctValidation = await app.inject({
      method: 'POST',
      url: `/api/public/process/${publicToken}/validate`,
      payload: {
        processNumber: process.numeroCnj,
        cpfLast4: cpf.slice(-4),
      },
    });

    expect(correctValidation.statusCode).toBe(200);

    const validationBody = correctValidation.json() as {
      accessToken: string;
      process: { id: string };
    };

    expect(validationBody.accessToken).toBeTruthy();
    expect(validationBody.process.id).toBe(process.id);
  });

  it('bloqueia token antigo apos regeneracao, bloqueia link revogado e expirado', async () => {
    const cpf = makeCpf();

    const client = await prisma.client.create({
      data: {
        nome: `Cliente Rotacao ${runId}`,
        cpfCnpj: cpf,
      },
    });

    const process = await prisma.process.create({
      data: {
        numeroCnj: makeCnj(),
        clientId: client.id,
        createdBy: adminId,
      },
    });

    const firstLinkResponse = await app.inject({
      method: 'POST',
      url: `/api/processes/${process.id}/access-link`,
      headers: {
        authorization: `Bearer ${adminToken}`,
      },
    });

    expect(firstLinkResponse.statusCode).toBe(201);
    const firstBody = firstLinkResponse.json() as { accessLink: { url: string } };
    const firstToken = extractTokenFromUrl(firstBody.accessLink.url);

    const secondLinkResponse = await app.inject({
      method: 'POST',
      url: `/api/processes/${process.id}/access-link`,
      headers: {
        authorization: `Bearer ${adminToken}`,
      },
    });

    expect(secondLinkResponse.statusCode).toBe(201);
    const secondBody = secondLinkResponse.json() as { accessLink: { url: string } };
    const secondToken = extractTokenFromUrl(secondBody.accessLink.url);

    const oldTokenValidation = await app.inject({
      method: 'POST',
      url: `/api/public/process/${firstToken}/validate`,
      payload: {
        processNumber: process.numeroCnj,
        cpfLast4: cpf.slice(-4),
      },
    });

    expect(oldTokenValidation.statusCode).toBe(401);

    const activeTokenValidation = await app.inject({
      method: 'POST',
      url: `/api/public/process/${secondToken}/validate`,
      payload: {
        processNumber: process.numeroCnj,
        cpfLast4: cpf.slice(-4),
      },
    });

    expect(activeTokenValidation.statusCode).toBe(200);

    const revokeResponse = await app.inject({
      method: 'DELETE',
      url: `/api/processes/${process.id}/access-link`,
      headers: {
        authorization: `Bearer ${adminToken}`,
      },
    });

    expect(revokeResponse.statusCode).toBe(200);

    const revokedValidation = await app.inject({
      method: 'POST',
      url: `/api/public/process/${secondToken}/validate`,
      payload: {
        processNumber: process.numeroCnj,
        cpfLast4: cpf.slice(-4),
      },
    });

    expect(revokedValidation.statusCode).toBe(401);

    const expiringLinkResponse = await app.inject({
      method: 'POST',
      url: `/api/processes/${process.id}/access-link`,
      headers: {
        authorization: `Bearer ${adminToken}`,
      },
    });

    expect(expiringLinkResponse.statusCode).toBe(201);
    const expiringBody = expiringLinkResponse.json() as { accessLink: { url: string } };
    const expiringToken = extractTokenFromUrl(expiringBody.accessLink.url);

    await prisma.processAccessLink.update({
      where: {
        processId: process.id,
      },
      data: {
        expiresAt: new Date(Date.now() - 60 * 1000),
      },
    });

    const expiredValidation = await app.inject({
      method: 'POST',
      url: `/api/public/process/${expiringToken}/validate`,
      payload: {
        processNumber: process.numeroCnj,
        cpfLast4: cpf.slice(-4),
      },
    });

    expect(expiredValidation.statusCode).toBe(401);
  });

  it('retorna dados publicos e permite chat apenas com sessao valida', async () => {
    const cpf = makeCpf();

    const client = await prisma.client.create({
      data: {
        nome: `Cliente Chat ${runId}`,
        cpfCnpj: cpf,
      },
    });

    const process = await prisma.process.create({
      data: {
        numeroCnj: makeCnj(),
        clientId: client.id,
        createdBy: adminId,
        tipoAcao: 'Cobranca',
        comarca: 'Curitiba',
      },
    });

    await prisma.movement.create({
      data: {
        processId: process.id,
        data: new Date('2026-03-10T00:00:00.000Z'),
        descricao: 'Juiz determinou intimacao da parte re',
        createdBy: adminId,
      },
    });

    const linkResponse = await app.inject({
      method: 'POST',
      url: `/api/processes/${process.id}/access-link`,
      headers: {
        authorization: `Bearer ${adminToken}`,
      },
    });

    expect(linkResponse.statusCode).toBe(201);
    const linkBody = linkResponse.json() as { accessLink: { url: string } };
    const publicToken = extractTokenFromUrl(linkBody.accessLink.url);

    const forbiddenWithoutSession = await app.inject({
      method: 'GET',
      url: `/api/public/process/${publicToken}`,
    });
    expect(forbiddenWithoutSession.statusCode).toBe(401);

    const validationResponse = await app.inject({
      method: 'POST',
      url: `/api/public/process/${publicToken}/validate`,
      payload: {
        processNumber: process.numeroCnj,
        cpfLast4: cpf.slice(-4),
      },
    });
    expect(validationResponse.statusCode).toBe(200);

    const validationBody = validationResponse.json() as { accessToken: string };

    const publicDataResponse = await app.inject({
      method: 'GET',
      url: `/api/public/process/${publicToken}`,
      headers: {
        authorization: `Bearer ${validationBody.accessToken}`,
      },
    });

    expect(publicDataResponse.statusCode).toBe(200);

    const publicBody = publicDataResponse.json() as {
      process: {
        numeroCnj: string;
        client: { nome: string } | null;
      };
    };

    expect(publicBody.process.numeroCnj).toBe(process.numeroCnj);
    expect(publicBody.process.client?.nome).toBe(client.nome);
    expect(Object.keys(publicBody.process.client || {})).toEqual(['nome']);

    const chatResponse = await app.inject({
      method: 'POST',
      url: `/api/public/process/${publicToken}/chat`,
      headers: {
        authorization: `Bearer ${validationBody.accessToken}`,
      },
      payload: {
        question: 'Qual foi o ultimo andamento?',
      },
    });

    expect(chatResponse.statusCode).toBe(200);

    const chatBody = chatResponse.json() as {
      answer: string;
      citations: Array<{ chunkIndex: number; snippet: string }>;
      policy: { scope: string; externalReferencesUsed: boolean };
    };

    expect(chatBody.answer.length).toBeGreaterThan(10);
    expect(Array.isArray(chatBody.citations)).toBe(true);
    expect(chatBody.policy.scope).toBe('process-only');
    expect(chatBody.policy.externalReferencesUsed).toBe(false);
  });
});
