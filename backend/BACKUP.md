# Backup do banco local (SQLite)

## O que foi configurado

- O arquivo `backend/prisma/dev.db` nao deve mais ser versionado no Git.
- Foi adicionado o comando de backup local com retencao:

```bash
npm run db:backup
```

Esse comando:

- copia `backend/prisma/dev.db`
- salva em `backend/backups/db/dev-<timestamp>.db`
- remove backups antigos, mantendo os mais recentes (padrao: 30)

## Ajustar quantidade de backups mantidos

Via argumento:

```bash
npm run db:backup -- --keep=60
```

Ou via variavel de ambiente:

```bash
DB_BACKUP_KEEP=60 npm run db:backup
```

## Rotina diaria recomendada (Windows)

Criar tarefa no Agendador de Tarefas para executar diariamente:

```powershell
cd C:\Users\ramon\Documents\BRAIN_CODEIA\jurisdocpro\backend
npm run db:backup
```

Opcional: sincronizar `backend/backups/db` com OneDrive/Google Drive para ter copia fora da maquina.
