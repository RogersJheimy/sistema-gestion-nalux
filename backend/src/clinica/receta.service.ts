import { Injectable, NotFoundException } from '@nestjs/common';
import PDFDocument = require('pdfkit');
import { OrganizacionService } from '../administracion/organizacion.service';
import type { Sesion } from '../auth/sesion';
import { zonaHoraria } from '../auth/sucursales';
import { registrarAuditoria } from '../comun/auditoria';
import { conflictoDeCampo } from '../comun/errores';
import { BaseDatosService } from '../contexto/base-datos.service';
import { ConsultasService, type Refraccion } from './consultas.service';

const firma = (v: number | null) => (v === null ? '' : `${v > 0 ? '+' : ''}${v.toFixed(2)}`);
const eje = (v: number | null) => (v === null ? '' : `${v}°`);
const dip = (v: number | null) => (v === null ? '' : v.toFixed(1));

/**
 * Receta de una consulta CERRADA con refracción final (PDF A5). Lleva el logo y los datos de
 * contacto de la óptica. Queda en la auditoría como imprimir_receta (C14).
 * El formato definitivo depende de la foto de la orden impresa que debe enviar la dueña.
 */
@Injectable()
export class RecetaService {
  constructor(
    private readonly baseDatos: BaseDatosService,
    private readonly consultas: ConsultasService,
    private readonly organizacion: OrganizacionService,
  ) {}

  async generar(sesion: Sesion, consultaId: string): Promise<{ contenido: Buffer; nombre: string }> {
    const ficha = await this.consultas.ficha(sesion, consultaId, false);
    if (ficha.estado !== 'cerrada') throw conflictoDeCampo('consulta', 'La receta se imprime cuando la consulta está cerrada');
    const final = ficha.refracciones.final;
    if (!final || Object.values(final).every((v) => v === null)) {
      throw new NotFoundException('La consulta no tiene refracción final: no hay receta que imprimir');
    }
    const datos = await this.organizacion.datos();
    const logo = await this.organizacion.logo();
    const fecha = new Intl.DateTimeFormat('es-BO', { timeZone: zonaHoraria(), dateStyle: 'long' }).format(new Date(ficha.fecha_hora));

    const contenido = await pdf({
      optica: datos.nombre,
      contacto: [datos.contacto.direccion, datos.contacto.telefono, datos.contacto.correo].filter(Boolean).join(' · '),
      // pdfkit no dibuja WebP: en ese caso la receta sale sin logo.
      logo: logo && logo.tipo !== 'image/webp' ? logo.contenido : null,
      paciente: `${ficha.paciente.nombres} ${ficha.paciente.apellidos}`,
      edad: ficha.paciente.edad,
      ci: ficha.paciente.ci,
      fecha,
      profesional: ficha.profesional,
      final,
      indicaciones: ficha.tratamiento,
      control: ficha.control,
    });
    await registrarAuditoria(this.baseDatos.manager(), sesion, 'imprimir_receta', 'consulta', consultaId, { paciente_id: ficha.paciente.id });
    return { contenido, nombre: `receta-${new Date(ficha.fecha_hora).toISOString().slice(0, 10)}.pdf` };
  }
}

interface DatosReceta {
  optica: string;
  contacto: string;
  logo: Buffer | null;
  paciente: string;
  edad: number | null;
  ci: string | null;
  fecha: string;
  profesional: string;
  final: Refraccion;
  indicaciones: string | null;
  control: string | null;
}

function pdf(d: DatosReceta): Promise<Buffer> {
  return new Promise((resolver, rechazar) => {
    const doc = new PDFDocument({ size: 'A5', margin: 36, info: { Title: 'Receta', Creator: 'Sistema NALUX' } });
    const partes: Buffer[] = [];
    doc.on('data', (p: Buffer) => partes.push(p));
    doc.on('end', () => resolver(Buffer.concat(partes)));
    doc.on('error', rechazar);

    const izquierda = doc.page.margins.left;
    const ancho = doc.page.width - doc.page.margins.left - doc.page.margins.right;
    let y = doc.page.margins.top;
    if (d.logo) {
      try {
        doc.image(d.logo, izquierda, y, { fit: [70, 50] });
      } catch {
        /* un logo dañado no impide imprimir la receta */
      }
    }
    const textoX = d.logo ? izquierda + 80 : izquierda;
    doc.font('Helvetica-Bold').fontSize(14).fillColor('#0A0A0A').text(d.optica, textoX, y, { width: ancho - (textoX - izquierda) });
    if (d.contacto) doc.font('Helvetica').fontSize(8).fillColor('#555555').text(d.contacto, textoX, doc.y + 2, { width: ancho - (textoX - izquierda) });
    y = Math.max(doc.y, y + (d.logo ? 50 : 0)) + 10;
    doc.moveTo(izquierda, y).lineTo(izquierda + ancho, y).strokeColor('#D0AD5C').lineWidth(1.5).stroke();

    doc.font('Helvetica-Bold').fontSize(12).fillColor('#0A0A0A').text('RECETA', izquierda, y + 12, { width: ancho, align: 'center' });
    doc.moveDown(0.8).font('Helvetica').fontSize(10);
    const linea = (etiqueta: string, valor: string) => {
      doc.font('Helvetica-Bold').text(`${etiqueta}: `, izquierda, doc.y, { continued: true }).font('Helvetica').text(valor);
    };
    linea('Paciente', d.paciente);
    if (d.edad !== null || d.ci) linea(d.edad !== null ? 'Edad' : 'C.I.', [d.edad !== null ? `${d.edad} años` : null, d.edad !== null && d.ci ? `C.I. ${d.ci}` : d.edad === null ? d.ci : null].filter(Boolean).join(' · '));
    linea('Fecha', d.fecha);

    // Tabla OD / OI
    doc.moveDown(0.8);
    const columnas = ['', 'Esfera', 'Cilindro', 'Eje', 'ADD', 'DIP'];
    const anchoCol = ancho / columnas.length;
    const f = d.final;
    const filas = [
      columnas,
      ['OD', firma(f.esfera_od), firma(f.cilindro_od), eje(f.eje_od), firma(f.add_od), dip(f.dip_od)],
      ['OI', firma(f.esfera_oi), firma(f.cilindro_oi), eje(f.eje_oi), firma(f.add_oi), dip(f.dip_oi)],
    ];
    let filaY = doc.y;
    filas.forEach((fila, i) => {
      if (i === 0) doc.rect(izquierda, filaY - 3, ancho, 18).fill('#0A0A0A');
      fila.forEach((celda, j) => {
        doc
          .font(i === 0 || j === 0 ? 'Helvetica-Bold' : 'Helvetica')
          .fontSize(10)
          .fillColor(i === 0 ? '#FFFFFF' : '#0A0A0A')
          .text(celda, izquierda + j * anchoCol, filaY, { width: anchoCol, align: 'center' });
      });
      filaY += 20;
      doc.moveTo(izquierda, filaY - 3).lineTo(izquierda + ancho, filaY - 3).strokeColor('#DDDDDD').lineWidth(0.5).stroke();
    });
    doc.y = filaY + 4;
    if (f.dip_total !== null) linea('DIP total', `${dip(f.dip_total)} mm`);
    if (d.indicaciones) {
      doc.moveDown(0.6);
      linea('Indicaciones', d.indicaciones);
    }
    if (d.control) linea('Control', d.control);

    // Firma
    const firmaY = doc.page.height - doc.page.margins.bottom - 50;
    doc.moveTo(izquierda + ancho / 2 - 80, firmaY).lineTo(izquierda + ancho / 2 + 80, firmaY).strokeColor('#0A0A0A').lineWidth(0.5).stroke();
    doc.font('Helvetica').fontSize(9).fillColor('#0A0A0A').text(d.profesional, izquierda, firmaY + 4, { width: ancho, align: 'center' });
    doc.end();
  });
}
