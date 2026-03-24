import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const currentFilePath = fileURLToPath(import.meta.url);
const backendRoot = path.resolve(path.dirname(currentFilePath), '..');
const dbPath = path.join(backendRoot, 'prisma', 'dev.db');
const backupDir = path.join(backendRoot, 'backups', 'db');

function getArgValue(prefix) {
  const arg = process.argv.find((entry) => entry.startsWith(prefix));
  return arg ? arg.slice(prefix.length) : null;
}

function resolveKeepCount() {
  const fromArg = getArgValue('--keep=');
  const fromEnv = process.env.DB_BACKUP_KEEP;
  const raw = fromArg ?? fromEnv ?? '30';
  const parsed = Number(raw);

  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new Error(`Invalid keep count: ${raw}`);
  }

  return parsed;
}

function timestampNow() {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

function listBackupFiles() {
  if (!fs.existsSync(backupDir)) {
    return [];
  }

  return fs
    .readdirSync(backupDir)
    .filter((file) => /^dev-\d{4}-\d{2}-\d{2}T.*\.db$/.test(file))
    .map((file) => {
      const fullPath = path.join(backupDir, file);
      const stat = fs.statSync(fullPath);
      return {
        file,
        fullPath,
        mtimeMs: stat.mtimeMs,
      };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs);
}

function main() {
  const keepCount = resolveKeepCount();

  if (!fs.existsSync(dbPath)) {
    throw new Error(`Database file not found: ${dbPath}`);
  }

  fs.mkdirSync(backupDir, { recursive: true });

  const backupFileName = `dev-${timestampNow()}.db`;
  const backupFullPath = path.join(backupDir, backupFileName);
  fs.copyFileSync(dbPath, backupFullPath);

  const backups = listBackupFiles();
  const toDelete = backups.slice(keepCount);

  for (const file of toDelete) {
    fs.unlinkSync(file.fullPath);
  }

  console.log(`[db:backup] source=${dbPath}`);
  console.log(`[db:backup] created=${backupFullPath}`);
  console.log(`[db:backup] keep=${keepCount} total=${Math.min(backups.length, keepCount)} removed=${toDelete.length}`);
}

try {
  main();
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`[db:backup] failed: ${message}`);
  process.exit(1);
}
