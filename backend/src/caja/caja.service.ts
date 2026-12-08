import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import type { EntityManager } from 'typeorm';
import { tipoDeImagen } from '../administracion/organizacion.service';
import type { Sesion } from '../auth/sesion';
import { zonaHoraria } from '../auth/sucursales';
import { registrarAuditoria } from '../comun/auditoria';
import { errorDeCampo, errorPostgres, prohibido } from '../comun/errores';
import { generarExportacion, type ArchivoGenerado, type ColumnaExportacion } from '../comun/exportacion';
import { paginar, patronContiene, type Pagina } from '../comun/paginacion';
import { tienePermiso } from '../comun/permisos';
import { carpetaArchivos } from '../clinica/adjuntos.service';
import { BaseDatosService } from '../contexto/base-datos.service';
import type { AlcanceCaja, AnularEgresoDto, ConsultaCajaDto, EgresoDto, ExportarCajaDto } from './caja.dto';

/** Tamaño máximo del archivo del comprobante (K7). */
export const COMPROBANTE_MAX_BYTES = 5 * 1024 * 1024;
const LIMITE_EXPORTACION = 5000;

const EXTENSIONES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' };

export interface MovimientoCaja {
  id: string;
  creado_en: string;
  tipo: 'ingreso' | 'egreso';
  origen: 'pago' | 'reversion' | 'egreso_manual';
  monto: number;
  medio_pago: string;
  sucursal_id: string;
  sucursal: string;
  usuario_id: string;
  usuario: string;
  venta_id: string | null;
  venta_numero: string | null;
  tipo_egreso: string | null;
  descripcion: string | null;
  comprobante_numero: string | null;
  tiene_comprobante: boolean;
  anulado: boolean;
  motivo_anulacion: string | null;
  anulado_en: string | null;
  anulado_por: string | null;
}

export interface TotalesCaja {
  ingresos: number;
  egresos: number;
  neto: number;
  movimientos: number;
}

export interface ResumenCaja {
  general: TotalesCaja;
  porMedio: (TotalesCaja & { id: string; nombre: string })[];
  porUsuario: (TotalesCaja & { id: string; nombre: string })[];
  porSucursal: (TotalesCaja & { id: string; nombre: string })[];
}

const SELECT_MOVIMIENTO = `mc.id, mc.creado_en, mc.tipo, mc.origen, mc.monto::float8 AS monto, mp.nombre AS medio_pago,
  mc.sucursal_id, s.nombre AS sucursal, mc.usuario_id, u.nombre_completo AS usuario, mc.venta_id, v.numero AS venta_numero,
  te.nombre AS tipo_egreso, mc.descripcion, mc.comprobante_numero, (mc.comprobante_ruta IS NOT NULL) AS tiene_comprobante,
  (mc.anulado_en IS NOT NULL) AS anulado, mc.motivo_anulacion, mc.anulado_en, ua.nombre_completo AS anulado_por`;

const DESDE = `movimientos_caja mc
  JOIN medios_pago mp ON mp.organizacion_id = mc.organizacion_id AND mp.id = mc.medio_pago_id
  JOIN sucursales s ON s.organizacion_id = mc.organizacion_id AND s.id = mc.sucursal_id
  JOIN usuarios u ON u.organizacion_id = mc.organizacion_id AND u.id = mc.usuario_id
  LEFT JOIN ventas v ON v.organizacion_id = mc.organizacion_id AND v.id = mc.venta_id
  LEFT JOIN tipos_egreso te ON te.organizacion_id = mc.organizacion_id AND te.id = mc.tipo_egreso_id
  LEFT JOIN usuarios ua ON ua.organizacion_id = mc.organizacion_id AND ua.id = mc.anulado_por`;

/** Suma de un tipo, sin los movimientos anulados. */
const suma = (tipo: 'ingreso' | 'egreso') => `coalesce(sum(mc.monto) FILTER (WHERE mc.tipo = '${tipo}' AND mc.anulado_en IS NULL), 0)::float8`;

const PDF = Buffer.from('%PDF-');

/**
 * Caja (H9, K1–K4). Los movimientos de los pagos los crea la base (trigger de V011); aquí se
 * leen, se registran los egresos manuales y se anulan (K6). Apertura, cierre y arqueo están
 * pendientes de la dueña.
 * - "Mi caja" (caja.ver_propia): los movimientos que registró el usuario.
 * - "Caja de la sucursal" (caja.ver_sucursal): todos los de sus sucursales; el administrador
 *   general, los de toda la óptica.
 */
@Injectable()
export class CajaService {
  constructor(private readonly baseDatos: BaseDatosService) {}

  private get m(): EntityManager {
    return this.baseDatos.manager();
  }

  /** Alcance pedido (o el que el usuario puede ver) y su condición. 403 si no tiene el permiso. */
  private alcance(sesion: Sesion, pedido: AlcanceCaja | undefined, parametros: unknown[]): { alcance: AlcanceCaja; condicion: string | null } {
    const alcance = pedido ?? (tienePermiso(sesion, 'caja.ver_propia') ? 'propia' : 'sucursal');
    if (alcance === 'propia') {
      if (!tienePermiso(sesion, 'caja.ver_propia')) throw prohibido('No tienes permiso para ver tu caja');
      parametros.push(sesion.usuarioId);
      return { alcance, condicion: `mc.usuario_id = $${parametros.length}` };
    }
    if (!tienePermiso(sesion, 'caja.ver_sucursal')) throw prohibido('No tienes permiso para ver la caja de la sucursal');
    if (sesion.esAdministradorGeneral) return { alcance, condicion: null };
    parametros.push(sesion.usuarioId);
    return { alcance, condicion: `mc.sucursal_id IN (SELECT us.sucursal_id FROM usuario_sucursales us WHERE us.usuario_id = $${parametros.length})` };
  }

  /** ¿Puede ver este movimiento con alguno de sus permisos? */
  private visible(sesion: Sesion, parametros: unknown[]): string | null {
    if (sesion.esAdministradorGeneral) return null;
    const partes: string[] = [];
    if (tienePermiso(sesion, 'caja.ver_propia') || tienePermiso(sesion, 'caja.registrar_egreso')) {
      parametros.push(sesion.usuarioId);
      partes.push(`mc.usuario_id = $${parametros.length}`);
    }
    if (tienePermiso(sesion, 'caja.ver_sucursal')) {
      parametros.push(sesion.usuarioId);
      partes.push(`mc.sucursal_id IN (SELECT us.sucursal_id FROM usuario_sucursales us WHERE us.usuario_id = $${parametros.length})`);
    }
    return partes.length ? `(${partes.join(' OR ')})` : 'false';
  }

  private condiciones(sesion: Sesion, consulta: ConsultaCajaDto, parametros: unknown[]): { alcance: AlcanceCaja; condiciones: string[] } {
    const { alcance, condicion } = this.alcance(sesion, consulta.alcance, parametros);
    const condiciones = condicion ? [condicion] : [];
    if (consulta.desde || consulta.hasta) {
      parametros.push(zonaHoraria());
      const zona = `$${parametros.length}`;
      if (consulta.desde) {
        parametros.push(consulta.desde);
        condiciones.push(`(mc.creado_en AT TIME ZONE ${zona})::date >= $${parametros.length}::date`);
      }
      if (consulta.hasta) {
        parametros.push(consulta.hasta);
        condiciones.push(`(mc.creado_en AT TIME ZONE ${zona})::date <= $${parametros.length}::date`);
      }
    }
    for (const [valor, columna] of [
      [consulta.sucursalId, 'mc.sucursal_id'],
      [consulta.usuarioId, 'mc.usuario_id'],
      [consulta.medioPagoId, 'mc.medio_pago_id'],
    ] as const) {
      if (valor) {
        parametros.push(valor);
        condiciones.push(`${columna} = $${parametros.length}`);
      }
    }
    if (consulta.tipo) {
      parametros.push(consulta.tipo);
      condiciones.push(`mc.tipo = $${parametros.length}::tipo_movimiento_caja`);
    }
    if (consulta.busqueda) {
      parametros.push(patronContiene(consulta.busqueda));
      const p = `$${parametros.length}`;
      condiciones.push(`(v.numero ILIKE ${p} OR mc.descripcion ILIKE ${p} OR mc.comprobante_numero ILIKE ${p} OR te.nombre ILIKE ${p})`);
    }
    return { alcance, condiciones };
  }

  listar(sesion: Sesion, consulta: ConsultaCajaDto): Promise<Pagina<MovimientoCaja>> {
    const parametros: unknown[] = [];
    const { condiciones } = this.condiciones(sesion, consulta, parametros);
    return paginar<MovimientoCaja>(this.m, consulta, {
      select: SELECT_MOVIMIENTO,
      desde: DESDE,
      condiciones,
      parametros,
      columnasOrden: { fecha: 'mc.creado_en', monto: 'mc.monto' },
      ordenPorDefecto: { columna: 'fecha', direccion: 'desc' },
      desempate: 'mc.id',
    });
  }

  /** Totales con los mismos filtros (K4): general, por medio de pago, por usuario y por sucursal. Sin anulados. */
  async resumen(sesion: Sesion, consulta: ConsultaCajaDto): Promise<ResumenCaja> {
    const parametros: unknown[] = [];
    const { condiciones } = this.condiciones(sesion, consulta, parametros);
    const where = condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : '';
    const totales = `${suma('ingreso')} AS ingresos, ${suma('egreso')} AS egresos, count(*) FILTER (WHERE mc.anulado_en IS NULL)::int AS movimientos`;
    const agrupado = async (id: string, nombre: string) => {
      const filas: (TotalesCaja & { id: string; nombre: string })[] = await this.m.query(
        `SELECT ${id} AS id, ${nombre} AS nombre, ${totales} FROM ${DESDE} ${where} GROUP BY 1, 2 ORDER BY 2`,
        parametros,
      );
      return filas.map(conNeto);
    };
    const [general]: TotalesCaja[] = await this.m.query(`SELECT ${totales} FROM ${DESDE} ${where}`, parametros);
    return {
      general: conNeto(general),
      porMedio: await agrupado('mp.id', 'mp.nombre'),
      porUsuario: await agrupado('u.id', 'u.nombre_completo'),
      porSucursal: await agrupado('s.id', 's.nombre'),
    };
  }

  /** Datos para los filtros y el formulario de egreso. */
  async opciones(sesion: Sesion) {
    const parametros: unknown[] = [];
    const visible = this.visible(sesion, parametros);
    const [mediosPago, tiposEgreso, usuarios] = await Promise.all([
      this.m.query('SELECT id, nombre, activo FROM medios_pago ORDER BY nombre'),
      this.m.query('SELECT id, nombre FROM tipos_egreso WHERE activo ORDER BY nombre'),
      this.m.query(
        `SELECT DISTINCT u.id, u.nombre_completo AS nombre FROM movimientos_caja mc
           JOIN usuarios u ON u.organizacion_id = mc.organizacion_id AND u.id = mc.usuario_id
          ${visible ? `WHERE ${visible}` : ''} ORDER BY 2`,
        parametros,
      ),
    ]);
    return { mediosPago, tiposEgreso, usuarios };
  }

  private async uno(sesion: Sesion, id: string): Promise<MovimientoCaja & { comprobante_ruta: string | null; comprobante_tipo: string | null }> {
    const parametros: unknown[] = [id];
    const visible = this.visible(sesion, parametros);
    const [fila] = await this.m.query(
      `SELECT ${SELECT_MOVIMIENTO}, mc.comprobante_ruta, mc.comprobante_tipo FROM ${DESDE} WHERE mc.id = $1${visible ? ` AND ${visible}` : ''}`,
      parametros,
    );
    if (!fila) throw new NotFoundException('Movimiento de caja no encontrado');
    return fila;
  }

  // -------------------------------------------------------------------------
  // Egresos manuales
  // -------------------------------------------------------------------------

  /** Egreso manual en la sucursal activa, a nombre del usuario, con comprobante opcional (K7). */
  async registrarEgreso(sesion: Sesion, datos: EgresoDto, archivo: { buffer: Buffer; originalname?: string } | undefined): Promise<MovimientoCaja> {
    const [tipoEgreso]: { activo: boolean }[] = await this.m.query('SELECT activo FROM tipos_egreso WHERE id = $1', [datos.tipoEgresoId]);
    if (!tipoEgreso?.activo) throw errorDeCampo('tipoEgresoId', 'Elige un tipo de egreso activo');
    const [medio]: { activo: boolean }[] = await this.m.query('SELECT activo FROM medios_pago WHERE id = $1', [datos.medioPagoId]);
    if (!medio?.activo) throw errorDeCampo('medioPagoId', 'Elige un medio de pago activo');
    const monto = Number(datos.monto.replace(',', '.'));
    if (!(monto > 0)) throw errorDeCampo('monto', 'El monto debe ser mayor que cero');

    const id = randomUUID();
    let comprobante: { ruta: string; tipo: string; nombre: string } | null = null;
    if (archivo && archivo.buffer.length > 0) {
      if (archivo.buffer.length > COMPROBANTE_MAX_BYTES) throw errorDeCampo('comprobante', 'El comprobante no puede pasar de 5 MB');
      const tipo = tipoDeImagen(archivo.buffer) ?? (archivo.buffer.subarray(0, 5).equals(PDF) ? 'application/pdf' : null);
      if (!tipo) throw errorDeCampo('comprobante', 'El comprobante debe ser una imagen JPG, PNG o WebP, o un PDF');
      comprobante = {
        ruta: `${sesion.organizacionId}/caja/${id}.${EXTENSIONES[tipo]}`,
        tipo,
        nombre: (archivo.originalname ?? 'comprobante').replace(/[\\/\u0000-\u001f]/g, '_').slice(0, 200) || 'comprobante',
      };
    }
    await this.m.query(
      `INSERT INTO movimientos_caja (id, organizacion_id, sucursal_id, usuario_id, tipo, origen, monto, medio_pago_id, tipo_egreso_id,
                                     descripcion, comprobante_numero, comprobante_ruta, comprobante_tipo, comprobante_nombre)
       VALUES ($1, $2, $3, $4, 'egreso', 'egreso_manual', $5, $6, $7, $8, $9, $10, $11, $12)`,
      [
        id,
        sesion.organizacionId,
        sesion.sucursalId,
        sesion.usuarioId,
        monto.toFixed(2),
        datos.medioPagoId,
        datos.tipoEgresoId,
        datos.descripcion,
        datos.comprobanteNumero ?? null,
        comprobante?.ruta ?? null,
        comprobante?.tipo ?? null,
        comprobante?.nombre ?? null,
      ],
    );
    // Primero la fila; si falla la escritura del archivo, la transacción se revierte.
    if (comprobante && archivo) {
      const destino = this.rutaAbsoluta(comprobante.ruta);
      await mkdir(dirname(destino), { recursive: true });
      await writeFile(destino, archivo.buffer);
    }
    await registrarAuditoria(this.m, sesion, 'registrar_egreso', 'movimiento_caja', id, {
      monto: monto.toFixed(2),
      tipo_egreso_id: datos.tipoEgresoId,
      con_comprobante: !!comprobante,
    });
    return this.uno(sesion, id);
  }

  /**
   * Anula un egreso manual con motivo (K6): queda registrado y deja de sumar. Lo anula quien lo
   * registró o quien ve la caja de esa sucursal, con caja.registrar_egreso.
   */
  async anularEgreso(sesion: Sesion, id: string, datos: AnularEgresoDto): Promise<MovimientoCaja> {
    const actual = await this.uno(sesion, id);
    const propio = actual.usuario_id === sesion.usuarioId;
    if (!propio && !sesion.esAdministradorGeneral && !tienePermiso(sesion, 'caja.ver_sucursal')) {
      throw prohibido('Solo puedes anular los egresos que registraste');
    }
    if (actual.origen !== 'egreso_manual') {
      throw new ConflictException({ statusCode: 409, error: 'Conflicto', message: 'Los movimientos de una venta no se anulan aquí: se anula la venta' });
    }
    if (actual.anulado) throw new ConflictException({ statusCode: 409, error: 'Conflicto', message: 'Este egreso ya está anulado' });
    try {
      await this.m.query('UPDATE movimientos_caja SET anulado_en = clock_timestamp(), anulado_por = $2, motivo_anulacion = $3 WHERE id = $1', [
        id,
        sesion.usuarioId,
        datos.motivo,
      ]);
    } catch (e) {
      if (errorPostgres(e).codigo === 'NX008') throw new ConflictException({ statusCode: 409, error: 'Conflicto', message: 'Este egreso ya está anulado' });
      throw e;
    }
    await registrarAuditoria(this.m, sesion, 'anular_egreso', 'movimiento_caja', id, { monto: actual.monto.toFixed(2), motivo: datos.motivo });
    return this.uno(sesion, id);
  }

  async comprobante(sesion: Sesion, id: string): Promise<{ contenido: Buffer; tipo: string; nombre: string }> {
    const fila = await this.uno(sesion, id);
    if (!fila.comprobante_ruta || !fila.comprobante_tipo) throw new NotFoundException('Este movimiento no tiene comprobante');
    let contenido: Buffer;
    try {
      contenido = await readFile(this.rutaAbsoluta(fila.comprobante_ruta));
    } catch {
      throw new NotFoundException('No se encontró el archivo del comprobante');
    }
    return { contenido, tipo: fila.comprobante_tipo, nombre: `comprobante.${EXTENSIONES[fila.comprobante_tipo] ?? 'bin'}` };
  }

  private rutaAbsoluta(ruta: string): string {
    const base = carpetaArchivos();
    const destino = resolve(base, ruta);
    if (!destino.startsWith(base + sep)) throw new BadRequestException('Ruta de archivo no válida');
    return destino;
  }

  // -------------------------------------------------------------------------
  // Exportación
  // -------------------------------------------------------------------------

  async exportar(sesion: Sesion, consulta: ExportarCajaDto): Promise<ArchivoGenerado> {
    const parametros: unknown[] = [];
    const { alcance, condiciones } = this.condiciones(sesion, consulta, parametros);
    const where = condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : '';
    parametros.push(LIMITE_EXPORTACION + 1);
    const filas: MovimientoCaja[] = await this.m.query(
      `SELECT ${SELECT_MOVIMIENTO} FROM ${DESDE} ${where} ORDER BY mc.creado_en, mc.id LIMIT $${parametros.length}`,
      parametros,
    );
    if (filas.length > LIMITE_EXPORTACION) {
      throw new BadRequestException(`Hay más de ${LIMITE_EXPORTACION.toLocaleString('es-BO')} movimientos con esos filtros. Acota las fechas y vuelve a exportar.`);
    }
    const resumen = await this.resumen(sesion, consulta);
    const [{ optica, usuario }]: { optica: string; usuario: string }[] = await this.m.query(
      `SELECT (SELECT nombre FROM organizaciones WHERE id = app_organizacion_actual()) AS optica,
              (SELECT nombre_completo FROM usuarios WHERE id = $1) AS usuario`,
      [sesion.usuarioId],
    );
    const zona = zonaHoraria();
    const fecha = new Intl.DateTimeFormat('es-BO', { timeZone: zona, dateStyle: 'short', timeStyle: 'short' });
    const bs = (n: number) => `Bs ${n.toFixed(2)}`;
    const origen = (f: MovimientoCaja) =>
      f.origen === 'pago' ? `Pago venta ${f.venta_numero}` : f.origen === 'reversion' ? `Reversión venta ${f.venta_numero}` : (f.tipo_egreso ?? 'Egreso');
    const columnas: ColumnaExportacion<MovimientoCaja>[] = [
      { titulo: 'Fecha', valor: (f) => fecha.format(new Date(f.creado_en)), ancho: 16, pesoPdf: 1.1 },
      { titulo: 'Tipo', valor: (f) => (f.tipo === 'ingreso' ? 'Ingreso' : 'Egreso'), ancho: 9, pesoPdf: 0.7 },
      { titulo: 'Concepto', valor: origen, ancho: 26, pesoPdf: 1.6 },
      { titulo: 'Descripción', valor: (f) => f.descripcion, ancho: 30, pesoPdf: 1.6 },
      { titulo: 'Medio', valor: (f) => f.medio_pago, ancho: 16, pesoPdf: 1 },
      { titulo: 'Sucursal', valor: (f) => f.sucursal, ancho: 18, pesoPdf: 1 },
      { titulo: 'Usuario', valor: (f) => f.usuario, ancho: 22, pesoPdf: 1.2 },
      { titulo: 'Comprobante', valor: (f) => f.comprobante_numero, ancho: 14, pesoPdf: 0.8 },
      { titulo: 'Monto (Bs)', valor: (f) => (f.tipo === 'ingreso' ? f.monto : -f.monto), ancho: 12, pesoPdf: 0.8 },
      { titulo: 'Estado', valor: (f) => (f.anulado ? `Anulado: ${f.motivo_anulacion}` : ''), ancho: 24, pesoPdf: 1 },
    ];
    const periodo = consulta.desde || consulta.hasta ? `Del ${consulta.desde ?? '…'} al ${consulta.hasta ?? '…'}` : 'Todas las fechas';
    const archivo = await generarExportacion(consulta.formato, {
      titulo: alcance === 'propia' ? 'Mi caja' : 'Caja de la sucursal',
      subtitulos: [
        optica,
        periodo,
        `Ingresos ${bs(resumen.general.ingresos)} · Egresos ${bs(resumen.general.egresos)} · Neto ${bs(resumen.general.neto)} (sin anulados)`,
        `Por medio: ${resumen.porMedio.map((x) => `${x.nombre} ${bs(x.neto)}`).join(' · ') || '—'}`,
        `${filas.length} movimiento${filas.length === 1 ? '' : 's'} · Generado el ${fecha.format(new Date())} por ${usuario}`,
      ],
      columnas,
      filas,
      archivo: `caja-${consulta.desde ?? 'inicio'}-${consulta.hasta ?? 'hoy'}`,
    });
    await registrarAuditoria(this.m, sesion, 'exportar', 'caja', null, {
      formato: consulta.formato,
      alcance,
      filas: filas.length,
      filtros: { desde: consulta.desde ?? null, hasta: consulta.hasta ?? null, sucursal_id: consulta.sucursalId ?? null, usuario_id: consulta.usuarioId ?? null },
    });
    return archivo;
  }
}

function conNeto<T extends { ingresos: number; egresos: number }>(t: T): T & { neto: number } {
  return { ...t, neto: (Math.round(t.ingresos * 100) - Math.round(t.egresos * 100)) / 100 };
}
