import type * as ExcelJS from 'exceljs';

/** Igual que sin_tildes() de la base: minúsculas, sin tildes, espacios unidos. */
export const normalizar = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

/** Texto de una celda de Excel, sea número, fórmula, texto enriquecido, enlace o fecha. */
export function textoCelda(celda: ExcelJS.Cell): string {
  const v = celda.value as unknown;
  if (v === null || v === undefined) return '';
  if (typeof v === 'string') return v.trim();
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'object') {
    const o = v as { richText?: { text: string }[]; result?: unknown; text?: string; error?: string };
    if (o.richText) return o.richText.map((r) => r.text).join('').trim();
    if (o.error) return '';
    if (o.result !== undefined && o.result !== null) return String(o.result).trim();
    if (typeof o.text === 'string') return o.text.trim();
  }
  return String(v).trim();
}

/** Un .xlsx es un ZIP: empieza con "PK". */
export function pareceXlsx(archivo: Buffer): boolean {
  return archivo.length >= 4 && archivo[0] === 0x50 && archivo[1] === 0x4b;
}
