import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { EVIDENCE_DIR } from '../db.ts';

export const ALLOWED_EXTENSIONS = new Set(['.pdf', '.txt', '.csv', '.png', '.jpg', '.jpeg']);
export const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/csv',
  'application/vnd.ms-excel',
  'image/png',
  'image/jpeg',
]);
export const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

export function resolveSafeEvidencePath(storedFilename: string): string {
  const safeBase = path.basename(storedFilename);
  const resolved = path.resolve(EVIDENCE_DIR, safeBase);
  if (!resolved.startsWith(EVIDENCE_DIR + path.sep)) {
    throw new Error('Invalid evidence path detected.');
  }
  return resolved;
}

export function computeSha256Buffer(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export function computeSha256File(storedFilename: string): string {
  const absPath = resolveSafeEvidencePath(storedFilename);
  if (!fs.existsSync(absPath)) {
    throw new Error('Stored evidence file is missing from vault.');
  }
  const fileBuf = fs.readFileSync(absPath);
  return computeSha256Buffer(fileBuf);
}

export async function extractTextFromEvidenceFile(
  absFilePath: string,
  ext: string
): Promise<{ text: string; ocrApplied: boolean; status: 'PROCESSED' | 'OCR_PROCESSED' | 'FAILED' }> {
  const lowerExt = ext.toLowerCase();

  try {
    if (lowerExt === '.txt' || lowerExt === '.csv') {
      const content = fs.readFileSync(absFilePath, 'utf8');
      return { text: content.trim(), ocrApplied: false, status: 'PROCESSED' };
    }

    if (lowerExt === '.pdf') {
      const dataBuffer = fs.readFileSync(absFilePath);
      const pdfParseModule = await import('pdf-parse');
      const pdfParseFn =
        typeof (pdfParseModule as unknown as { default?: unknown }).default === 'function'
          ? (pdfParseModule as unknown as { default: (b: Buffer) => Promise<{ text: string }> }).default
          : (pdfParseModule as unknown as (b: Buffer) => Promise<{ text: string }>);

      if (typeof pdfParseFn === 'function') {
        const parsed = await pdfParseFn(dataBuffer);
        const extracted = (parsed?.text ?? '').trim();
        return {
          text: extracted || '[PDF parsed with no embedded selectable text layer]',
          ocrApplied: false,
          status: 'PROCESSED',
        };
      }
      // Fallback PDFParse class (pdf-parse v2 API if installed)
      const PDFParseClass = (pdfParseModule as unknown as { PDFParse?: new (opts: { data: Buffer }) => { getText: () => Promise<{ text: string }> } }).PDFParse;
      if (PDFParseClass) {
        const parser = new PDFParseClass({ data: dataBuffer });
        const result = await parser.getText();
        return {
          text: (result?.text ?? '').trim() || '[PDF parsed with no embedded text]',
          ocrApplied: false,
          status: 'PROCESSED',
        };
      }
      return { text: '[PDF parser unavailable]', ocrApplied: false, status: 'FAILED' };
    }

    if (lowerExt === '.png' || lowerExt === '.jpg' || lowerExt === '.jpeg') {
      const tesseract = await import('tesseract.js');
      const createWorker = tesseract.createWorker ?? tesseract.default?.createWorker;
      if (createWorker) {
        const worker = await createWorker('eng');
        try {
          const {
            data: { text },
          } = await worker.recognize(absFilePath);
          return {
            text: (text ?? '').trim() || '[OCR completed: no legible text detected in image]',
            ocrApplied: true,
            status: 'OCR_PROCESSED',
          };
        } finally {
          await worker.terminate();
        }
      }
      return { text: '[Tesseract OCR worker unavailable]', ocrApplied: true, status: 'FAILED' };
    }

    return { text: '', ocrApplied: false, status: 'FAILED' };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Extraction error';
    return { text: `[Extraction failed: ${msg}]`, ocrApplied: lowerExt === '.png' || lowerExt === '.jpg' || lowerExt === '.jpeg', status: 'FAILED' };
  }
}
