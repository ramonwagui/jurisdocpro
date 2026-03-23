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

describe('RBAC', () => {
  let app: Awaited<ReturnType<typeof buildApp>>;

  let adminToken = '';
  let advogadoToken = '';
  let outsiderToken = '';

  let adminId = '';
  let advogadoId = '';
  let outsiderId = '';

  beforeAll(async () => {
    app = await buildApp();
    await app.ready();

    const [admin, advogado, outsider] = await Promise.all([
      prisma.user.create({
        data: {
          nome: 'Admin Teste',
          email: makeEmail('admin'),
          senhaHash: 'hash',
          cargo: 'ADMIN',
        },
      }),
      prisma.user.create({
        data: {
          nome: 'Advogado Teste',
          email: makeEmail('advogado'),
          senhaHash: 'hash',
          cargo: 'ADVOGADO',
        },
      }),
      prisma.user.create({
        data: {
          nome: 'Outro Advogado',
          email: makeEmail('outsider'),
          senhaHash: 'hash',
          cargo: 'ADVOGADO',
        },
      }),
    ]);

    adminId = admin.id;
    advogadoId = advogado.id;
    outsiderId = outsider.id;

    adminToken = app.jwt.sign({ id: admin.id, email: admin.email, cargo: admin.cargo });
    advogadoToken = app.jwt.sign({ id: advogado.id, email: advogado.email, cargo: advogado.cargo });
    outsiderToken = app.jwt.sign({ id: outsider.id, email: outsider.email, cargo: outsider.cargo });
  });

  afterAll(async () => {
    await prisma.process.deleteMany({
      where: {
        OR: [{ createdBy: adminId }, { createdBy: advogadoId }, { createdBy: outsiderId }],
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

  it('bloqueia register sem autenticacao', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        nome: 'Novo Usuario',
        email: makeEmail('novo-sem-token'),
        senha: '123456',
        cargo: 'ADVOGADO',
      },
    });

    expect(response.statusCode).toBe(401);
  });

  it('permite register apenas para ADMIN', async () => {
    const forbidden = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      headers: {
        authorization: `Bearer ${advogadoToken}`,
      },
      payload: {
        nome: 'Novo Usuario 1',
        email: makeEmail('novo-advogado-bloqueado'),
        senha: '123456',
        cargo: 'ADVOGADO',
      },
    });

    expect(forbidden.statusCode).toBe(403);

    const allowed = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      headers: {
        authorization: `Bearer ${adminToken}`,
      },
      payload: {
        nome: 'Novo Usuario 2',
        email: makeEmail('novo-admin-liberado'),
        senha: '123456',
        cargo: 'ADVOGADO',
      },
    });

    expect(allowed.statusCode).toBe(201);
  });

  it('permite rota de usuarios apenas para ADMIN', async () => {
    const forbidden = await app.inject({
      method: 'GET',
      url: '/api/users',
      headers: {
        authorization: `Bearer ${advogadoToken}`,
      },
    });

    expect(forbidden.statusCode).toBe(403);

    const allowed = await app.inject({
      method: 'GET',
      url: '/api/users',
      headers: {
        authorization: `Bearer ${adminToken}`,
      },
    });

    expect(allowed.statusCode).toBe(200);
  });

  it('bloqueia edicao de processo para quem nao e owner/assigned/admin/supervisor', async () => {
    const process = await prisma.process.create({
      data: {
        numeroCnj: makeCnj(),
        createdBy: advogadoId,
      },
    });

    const forbidden = await app.inject({
      method: 'PUT',
      url: `/api/processes/${process.id}`,
      headers: {
        authorization: `Bearer ${outsiderToken}`,
      },
      payload: {
        vara: 'Vara indevida',
      },
    });

    expect(forbidden.statusCode).toBe(403);

    const allowed = await app.inject({
      method: 'PUT',
      url: `/api/processes/${process.id}`,
      headers: {
        authorization: `Bearer ${advogadoToken}`,
      },
      payload: {
        vara: 'Vara permitida',
      },
    });

    expect(allowed.statusCode).toBe(200);
  });
});
