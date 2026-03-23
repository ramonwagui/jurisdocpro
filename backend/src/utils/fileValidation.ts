import path from 'node:path';

const ALLOWED_FILE_RULES: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

const ALLOWED_EXTENSIONS = new Set(Object.keys(ALLOWED_FILE_RULES));

function normalizeFilename(filename: string) {
  return path.basename(filename).trim();
}

export function validateDocumentFile(filename: string, mimetype: string) {
  const originalFilename = filename.trim();

  if (originalFilename.includes('\0') || originalFilename.includes('/') || originalFilename.includes('\\')) {
    return 'Nome do arquivo invalido';
  }

  const safeFilename = normalizeFilename(originalFilename);

  if (!safeFilename) {
    return 'Nome do arquivo invalido';
  }

  if (safeFilename !== originalFilename) {
    return 'Nome do arquivo invalido';
  }

  const extension = path.extname(safeFilename).toLowerCase();

  if (!ALLOWED_EXTENSIONS.has(extension)) {
    return 'Tipo de arquivo invalido. Envie somente PDF, DOC ou DOCX';
  }

  const expectedMimeType = ALLOWED_FILE_RULES[extension];
  if (expectedMimeType !== mimetype) {
    return 'Formato de arquivo nao permitido';
  }

  return null;
}

export function getSafeUploadExtension(filename: string) {
  return path.extname(normalizeFilename(filename)).toLowerCase();
}
