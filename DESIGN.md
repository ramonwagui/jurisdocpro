# JURISDOCPRO — Documento de Design

**Data:** 23/03/2026
**Status:** Aprovado
**Fase:** MVP

---

## 1. Resumo do Entendimento

- **O que será construído:** Sistema de gestão de processos jurídicos para escritórios de advocacia
- **Por que existe:** Organizar processos, prazos, audiências e distribuição de trabalho entre advogados
- **Para quem:** Escritórios médios (5–30 advogados) com departamentos e supervisão
- **Acesso:** Web (browser), sem instalação
- **Volume inicial:** Até 500 processos ativos
- **Segurança:** Básica (autenticação por senha, HTTPS, backups)
- **Stack:** Node.js (Fastify + React + PostgreSQL)

---

## 2. Premissas Assumidas

- Banco de dados relacional (PostgreSQL) para estrutura de processos
- Frontend em React + Vite
- Hospedagem em nuvem (Vercel, Railway ou similar)

---

## 3. Não-Escopo Inicial

- CRM completo de clientes (fase 2)
- Controle financeiro (fase 3)
- Integração com APIs de tribunais (futuro)
- Mobile nativo

---

## 4. Visão Geral da Arquitetura

```
┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│   FRONTEND      │     │   BACKEND       │     │   BANCO         │
│   React + Vite  │────▶│   Fastify       │────▶│   PostgreSQL    │
│   SPA           │     │   REST API      │     │   Prisma ORM    │
└─────────────────┘     └─────────────────┘     └─────────────────┘
                              │
                              ▼
                        ┌───────────┐
                        │   JWT     │
                        │   Auth    │
                        └───────────┘
```

### Estrutura de Pastas

```
jurisdocpro/
├── backend/
│   ├── src/
│   │   ├── routes/          # Endpoints da API
│   │   ├── controllers/     # Lógica de negócio
│   │   ├── services/        # Serviços auxiliares
│   │   ├── middlewares/      # Auth, validação, logs
│   │   ├── prisma/          # Schema e migrations
│   │   └── app.ts           # Configuração Fastify
│   └── package.json
│
├── frontend/
│   ├── src/
│   │   ├── pages/           # Tela principal de cada rota
│   │   ├── components/      # Componentes reutilizáveis
│   │   ├── services/        # Chamadas à API
│   │   ├── hooks/           # Lógica React customizada
│   │   └── App.tsx
│   └── package.json
│
└── docker-compose.yml       # PostgreSQL local
```

---

## 5. Modelo de Dados

### User (Usuários)

```sql
User {
  id          UUID PRIMARY KEY
  nome        VARCHAR(255) NOT NULL
  email       VARCHAR(255) UNIQUE NOT NULL
  senha_hash  VARCHAR(255) NOT NULL
  cargo       ENUM(ADVOGADO, SECRETARIO, SUPERVISOR, ADMIN)
  created_at  TIMESTAMP DEFAULT NOW()
}
```

### Client (Clientes)

```sql
Client {
  id          UUID PRIMARY KEY
  nome        VARCHAR(255) NOT NULL
  cpf_cnpj    VARCHAR(14) UNIQUE
  email       VARCHAR(255)
  telefone    VARCHAR(20)
  endereco    TEXT
  created_at  TIMESTAMP DEFAULT NOW()
}
```

### Part (Partes Adversas)

```sql
Part {
  id          UUID PRIMARY KEY
  nome        VARCHAR(255) NOT NULL
  cpf_cnpj    VARCHAR(14)
  tipo        ENUM(REU, AUTOR, TERCEIRO)
  created_at  TIMESTAMP DEFAULT NOW()
}
```

### Process (Processo Principal)

```sql
Process {
  id              UUID PRIMARY KEY
  numero_cnj      VARCHAR(25) UNIQUE NOT NULL
  vara            VARCHAR(255)
  comarca         VARCHAR(255)
  estado          VARCHAR(2)
  tipo_acao       VARCHAR(255)
  status          ENUM(ATIVO, ARQUIVADO, SUSPENSO) DEFAULT ATIVO
  client_id       UUID REFERENCES Client(id)
  assigned_to     UUID REFERENCES User(id)
  created_by      UUID REFERENCES User(id)
  valor_causa     DECIMAL(15,2)
  created_at      TIMESTAMP DEFAULT NOW()
  updated_at      TIMESTAMP DEFAULT NOW()
}
```

### Movement (Andamentos)

```sql
Movement {
  id            UUID PRIMARY KEY
  process_id    UUID REFERENCES Process(id)
  data          DATE NOT NULL
  descricao     TEXT NOT NULL
  created_by    UUID REFERENCES User(id)
  created_at    TIMESTAMP DEFAULT NOW()
}
```

### Deadline (Prazos)

```sql
Deadline {
  id              UUID PRIMARY KEY
  process_id      UUID REFERENCES Process(id)
  descricao       VARCHAR(500) NOT NULL
  data_prazo      DATE NOT NULL
  status          ENUM(PENDENTE, CUMPRIDO, DESCUMPRIDO) DEFAULT PENDENTE
  responsavel_id  UUID REFERENCES User(id)
  created_at      TIMESTAMP DEFAULT NOW()
}
```

### Hearing (Audiências)

```sql
Hearing {
  id              UUID PRIMARY KEY
  process_id      UUID REFERENCES Process(id)
  tipo            VARCHAR(100)
  data_hora       TIMESTAMP NOT NULL
  local           VARCHAR(500)
  link_virtual    VARCHAR(500)
  status          ENUM(AGENDADA, REALIZADA, ADIADA) DEFAULT AGENDADA
  created_at      TIMESTAMP DEFAULT NOW()
}
```

### Document (Documentos)

```sql
Document {
  id              UUID PRIMARY KEY
  process_id      UUID REFERENCES Process(id)
  nome            VARCHAR(255) NOT NULL
  tipo            VARCHAR(100)
  url_arquivo     VARCHAR(500) NOT NULL
  uploaded_by     UUID REFERENCES User(id)
  created_at      TIMESTAMP DEFAULT NOW()
}
```

### Relacionamentos

- Um `Process` pertence a um `Client`
- Um `Process` tem N `Movements`, `Deadlines`, `Hearings`, `Documents`
- Um `Process` é atribuído a um `User` (advogado responsável)

---

## 6. Endpoints da API REST

### Autenticação

| Método | Rota | Descrição |
|--------|------|-----------|
| POST | `/api/auth/login` | Login com email/senha |
| POST | `/api/auth/register` | Cadastro de usuário (apenas admin) |
| GET | `/api/auth/me` | Dados do usuário logado |

### Usuários

| Método | Rota | Descrição |
|--------|------|-----------|
| GET | `/api/users` | Listar usuários do escritório |
| GET | `/api/users/:id` | Detalhe de um usuário |
| PUT | `/api/users/:id` | Atualizar dados |
| DELETE | `/api/users/:id` | Remover (soft delete) |

### Clientes

| Método | Rota | Descrição |
|--------|------|-----------|
| GET | `/api/clients` | Listar clientes (busca/filtro) |
| GET | `/api/clients/:id` | Detalhe com processos vinculados |
| POST | `/api/clients` | Criar cliente |
| PUT | `/api/clients/:id` | Atualizar |
| DELETE | `/api/clients/:id` | Remover |

### Processos

| Método | Rota | Descrição |
|--------|------|-----------|
| GET | `/api/processes` | Listar processos (filtro por status, cliente, advogado) |
| GET | `/api/processes/:id` | Detalhe completo (com andamentos, prazos, audiências) |
| POST | `/api/processes` | Criar processo |
| PUT | `/api/processes/:id` | Atualizar dados básicos |
| DELETE | `/api/processes/:id` | Arquivar (não deletar) |
| PATCH | `/api/processes/:id/assign` | Atribuir a outro advogado |

### Andamentos

| Método | Rota | Descrição |
|--------|------|-----------|
| GET | `/api/processes/:id/movements` | Listar andamentos |
| POST | `/api/processes/:id/movements` | Adicionar andamento |

### Prazos

| Método | Rota | Descrição |
|--------|------|-----------|
| GET | `/api/processes/:id/deadlines` | Listar prazos |
| POST | `/api/processes/:id/deadlines` | Criar prazo |
| PATCH | `/api/deadlines/:id/status` | Marcar cumprido/descumprido |

### Audiências

| Método | Rota | Descrição |
|--------|------|-----------|
| GET | `/api/processes/:id/hearings` | Listar audiências |
| POST | `/api/processes/:id/hearings` | Criar audiência |
| PATCH | `/api/hearings/:id/status` | Atualizar status |

### Documentos

| Método | Rota | Descrição |
|--------|------|-----------|
| GET | `/api/processes/:id/documents` | Listar documentos |
| POST | `/api/processes/:id/documents/upload` | Upload de documento |
| DELETE | `/api/documents/:id` | Remover documento |

### Padrões da API

- JWT no header `Authorization: Bearer <token>`
- Paginação em listas: `?page=1&limit=20`
- Filtros via query params: `?status=ATIVO&client_id=1`

---

## 7. Validações e Segurança

### Validações Obrigatórias

| Campo | Regra |
|-------|-------|
| `numero_cnj` | Formato padrão CNJ (NNNNNNN-DD.AAAA.J.TR.OOOO) |
| `email` | Formato válido, único no sistema |
| `cpf_cnpj` | Formato numérico válido (11 ou 14 dígitos) |
| `data_prazo` | Não pode ser retroativa ao criar |
| `data_hora audiência` | Não pode ser retroativa ao criar |

### Padrão de Respostas de Erro

```json
// 400 - Validação
{
  "error": "VALIDATION_ERROR",
  "message": "Número CNJ inválido",
  "field": "numero_cnj"
}

// 401 - Não autorizado
{
  "error": "UNAUTHORIZED",
  "message": "Token inválido ou expirado"
}

// 404 - Não encontrado
{
  "error": "NOT_FOUND",
  "message": "Processo não encontrado"
}
```

### Segurança Aplicada

- Senhas hasheadas com bcrypt (salt rounds 12)
- JWT com expiração de 8h (turno de trabalho)
- Rate limiting: 100 req/min por IP
- Validação de entrada em todas as rotas
- CORS restrito ao domínio do frontend

### Controle de Acesso (MVP)

- Todos os usuários autenticados veem todos os processos (escritório médio, colaborativo)
- Apenas quem criou ou é responsável pode editar
- Apenas admin pode gerenciar usuários

---

## 8. Testes e Implantação

### Estratégia de Testes

| Nível | Foco | Ferramenta |
|-------|------|------------|
| Unitários | Controllers, services, validações | Vitest |
| Integração | Endpoints + banco (rotas CRUD) | Supertest + Vitest |
| E2E básico | Fluxo crítico: login → criar processo → adicionar andamento | Playwright (futuro) |

### Cobertura Mínima para MVP

- Autenticação (login, token expirado, acesso negado)
- CRUD de processos
- Atribuição de processos
- Validação CNJ

### Ambientes

| Ambiente | Backend | Frontend |
|----------|---------|----------|
| Local | Docker (PostgreSQL) + npm run dev | npm run dev |
| Staging | Railway/Render | Vercel/Netlify |
| Produção | Mesmo stack, domínio próprio | Mesmo stack |

### Deploy Simplificado

```
backend:  npm run build → deploy automático (push main)
frontend: npm run build → deploy automático (push main)
banco:    migrations Prisma aplicadas via CI
```

---

## 9. Decision Log

| Decisão | Alternativas Consideradas | Razão da Escolha |
|---------|--------------------------|-------------------|
| Fastify ao invés de Express | Express, Koa, Hapi | Fastify é mais performático, schema validation built-in, TypeScript nativo |
| Prisma ORM | Sequelize, TypeORM, Knex | Prisma tem melhor DX, migrations automáticas, type-safe queries |
| React + Vite | Next.js, Vue.js, Angular | SPA leve, Vite é rápido, React tem maior ecossistema |
| PostgreSQL | MySQL, SQLite, MongoDB | Relacional para dados estruturados, suporte nativo a JSON, escalável |
| JWT ao invés de Session | Session-based, OAuth | Stateless, ideal para SPA, sem necessidade de Redis |
| Arquitetura API + SPA | Monolito SSR, BaaS | Separação clara, evolução modular, controle total |

---

## 10. Próximos Passos

- [ ] Configurar repositório Git
- [ ] Inicializar backend com Fastify + Prisma
- [ ] Configurar PostgreSQL via Docker
- [ ] Criar schema Prisma com todas as entidades
- [ ] Implementar autenticação (login/register)
- [ ] Implementar CRUD de processos
- [ ] Inicializar frontend com React + Vite
- [ ] Criar tela de login
- [ ] Criar listagem e detalhe de processos
