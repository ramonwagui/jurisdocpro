import { describe, expect, it } from 'vitest';
import { validateDocumentFile } from '../src/utils/fileValidation';

describe('validateDocumentFile', () => {
  it('aceita arquivos validos com extensao e mime corretos', () => {
    expect(validateDocumentFile('peticao.pdf', 'application/pdf')).toBeNull();
    expect(validateDocumentFile('documento.doc', 'application/msword')).toBeNull();
    expect(
      validateDocumentFile(
        'audiencia.docx',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      )
    ).toBeNull();
  });

  it('bloqueia extensao nao permitida', () => {
    expect(validateDocumentFile('script.exe', 'application/x-msdownload')).toBe(
      'Tipo de arquivo invalido. Envie somente PDF, DOC ou DOCX'
    );
  });

  it('bloqueia dupla extensao maliciosa', () => {
    expect(validateDocumentFile('peticao.pdf.exe', 'application/x-msdownload')).toBe(
      'Tipo de arquivo invalido. Envie somente PDF, DOC ou DOCX'
    );
  });

  it('bloqueia mismatch entre extensao e mime', () => {
    expect(validateDocumentFile('peticao.pdf', 'application/msword')).toBe(
      'Formato de arquivo nao permitido'
    );
  });

  it('bloqueia caminho no nome do arquivo', () => {
    expect(validateDocumentFile('../secreto.pdf', 'application/pdf')).toBe('Nome do arquivo invalido');
  });
});
