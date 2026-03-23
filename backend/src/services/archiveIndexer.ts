import fs from 'node:fs/promises';
import mammoth from 'mammoth';

const pdfParse = require('pdf-parse/lib/pdf-parse.js') as (dataBuffer: Buffer) => Promise<{
  text?: string;
}>;

export async function extractTextFromArchiveFile(filePath: string, extension: string) {
  if (extension === '.pdf') {
    const fileBuffer = await fs.readFile(filePath);
    const parsed = await pdfParse(fileBuffer);
    return parsed.text || '';
  }

  if (extension === '.docx') {
    const result = await mammoth.extractRawText({ path: filePath });
    return result.value || '';
  }

  if (extension === '.doc') {
    throw new Error('Extracao de texto para .doc nao e suportada no MVP. Use .docx ou .pdf');
  }

  throw new Error('Formato nao suportado para indexacao');
}
