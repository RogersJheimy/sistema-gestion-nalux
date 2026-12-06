import * as ExcelJS from 'exceljs';
import PDFDocument = require('pdfkit');

/**
 * Exportación de listados a Excel (.xlsx) y PDF, en el servidor.
 * La genera la API para que respete los mismos permisos y filtros que el listado
 * (y, en inventario, que nunca salgan costos sin inventario.ver_costos).
 * Reutilizable por cada módulo (H3 pacientes, H5 inventario, H9 caja, H10 reportes).
 */

export type FormatoExportacion = 'xlsx' | 'pdf';
export const FORMATOS_EXPORTACION: FormatoExportacion[] = ['xlsx', 'pdf'];

export interface ColumnaExportacion<T> {
  titulo: string;
  valor: (fila: T) => string | number | null;
  /** Ancho en caracteres (Excel). */
  ancho?: number;
  /** Peso relativo del ancho en el PDF; 0 = no se incluye en el PDF (ej. dirección larga). */
  pesoPdf?: number;
}

export interface DatosExportacion<T> {
  /** Título del documento, ej. "Pacientes". */
  titulo: string;
  /** Líneas bajo el título: óptica, filtros, fecha de generación. */
  subtitulos: string[];
  columnas: ColumnaExportacion<T>[];
  filas: T[];
  /** Nombre del archivo sin extensión. */
  archivo: string;
}

export interface ArchivoGenerado {
  contenido: Buffer;
  tipo: string;
  nombre: string;
}

export const TIPOS_CONTENIDO: Record<FormatoExportacion, string> = {
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pdf: 'application/pdf',
};

export async function generarExportacion<T>(formato: FormatoExportacion, datos: DatosExportacion<T>): Promise<ArchivoGenerado> {
  const contenido = formato === 'xlsx' ? await generarXlsx(datos) : await generarPdf(datos);
  return { contenido, tipo: TIPOS_CONTENIDO[formato], nombre: `${datos.archivo}.${formato}` };
}

async function generarXlsx<T>(datos: DatosExportacion<T>): Promise<Buffer> {
  const libro = new ExcelJS.Workbook();
  libro.creator = 'Sistema NALUX';
  libro.created = new Date();
  const hoja = libro.addWorksheet(datos.titulo.slice(0, 31));

  hoja.addRow([datos.titulo]).font = { bold: true, size: 14 };
  for (const linea of datos.subtitulos) hoja.addRow([linea]).font = { italic: true, color: { argb: 'FF555555' } };
  hoja.addRow([]);

  const encabezado = hoja.addRow(datos.columnas.map((c) => c.titulo));
  encabezado.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  encabezado.eachCell((celda) => {
    celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0A0A0A' } };
  });
  const filaEncabezado = encabezado.number;

  for (const fila of datos.filas) hoja.addRow(datos.columnas.map((c) => c.valor(fila) ?? ''));

  datos.columnas.forEach((c, i) => {
    hoja.getColumn(i + 1).width = c.ancho ?? 16;
  });
  hoja.views = [{ state: 'frozen', ySplit: filaEncabezado }];
  hoja.autoFilter = { from: { row: filaEncabezado, column: 1 }, to: { row: filaEncabezado, column: datos.columnas.length } };

  return Buffer.from(await libro.xlsx.writeBuffer());
}

function generarPdf<T>(datos: DatosExportacion<T>): Promise<Buffer> {
  return new Promise((resolver, rechazar) => {
    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 36, bufferPages: true, info: { Title: datos.titulo, Creator: 'Sistema NALUX' } });
    const partes: Buffer[] = [];
    doc.on('data', (p: Buffer) => partes.push(p));
    doc.on('end', () => resolver(Buffer.concat(partes)));
    doc.on('error', rechazar);

    const columnas = datos.columnas.filter((c) => (c.pesoPdf ?? 1) > 0);
    const izquierda = doc.page.margins.left;
    const anchoUtil = doc.page.width - doc.page.margins.left - doc.page.margins.right;
    const pesoTotal = columnas.reduce((s, c) => s + (c.pesoPdf ?? 1), 0);
    const anchos = columnas.map((c) => (anchoUtil * (c.pesoPdf ?? 1)) / pesoTotal);
    const relleno = 3;
    const fuente = 8;
    const limiteInferior = () => doc.page.height - doc.page.margins.bottom;

    doc.font('Helvetica-Bold').fontSize(14).fillColor('#0A0A0A').text(datos.titulo, izquierda, doc.page.margins.top);
    doc.font('Helvetica').fontSize(9).fillColor('#555555');
    for (const linea of datos.subtitulos) doc.text(linea);
    doc.moveDown(0.6);

    const dibujarFila = (valores: string[], encabezado: boolean) => {
      doc.font(encabezado ? 'Helvetica-Bold' : 'Helvetica').fontSize(fuente);
      const alto = Math.max(...valores.map((v, i) => doc.heightOfString(v, { width: anchos[i] - relleno * 2 }))) + relleno * 2;
      if (doc.y + alto > limiteInferior()) {
        doc.addPage();
        doc.y = doc.page.margins.top;
        if (!encabezado) dibujarFila(columnas.map((c) => c.titulo), true);
        doc.font('Helvetica').fontSize(fuente);
      }
      const y = doc.y;
      if (encabezado) doc.rect(izquierda, y, anchoUtil, alto).fill('#0A0A0A');
      let x = izquierda;
      valores.forEach((v, i) => {
        doc.fillColor(encabezado ? '#FFFFFF' : '#0A0A0A').text(v, x + relleno, y + relleno, { width: anchos[i] - relleno * 2, lineBreak: true });
        x += anchos[i];
      });
      doc.moveTo(izquierda, y + alto).lineTo(izquierda + anchoUtil, y + alto).lineWidth(0.5).strokeColor('#D0AD5C').stroke();
      doc.x = izquierda;
      doc.y = y + alto;
    };

    dibujarFila(columnas.map((c) => c.titulo), true);
    if (datos.filas.length === 0) {
      doc.moveDown(0.5).font('Helvetica-Oblique').fontSize(9).fillColor('#555555').text('Sin resultados para los filtros aplicados.', izquierda);
    }
    for (const fila of datos.filas) dibujarFila(columnas.map((c) => String(c.valor(fila) ?? '')), false);

    // Número de página en cada hoja
    const rango = doc.bufferedPageRange();
    for (let i = rango.start; i < rango.start + rango.count; i++) {
      doc.switchToPage(i);
      const inferior = doc.page.margins.bottom;
      doc.page.margins.bottom = 0; // escribir en el margen sin que PDFKit agregue otra página
      doc
        .font('Helvetica')
        .fontSize(8)
        .fillColor('#555555')
        .text(`Página ${i + 1} de ${rango.count}`, izquierda, doc.page.height - inferior + 12, {
          width: anchoUtil,
          align: 'right',
          lineBreak: false,
        });
      doc.page.margins.bottom = inferior;
    }
    doc.end();
  });
}
