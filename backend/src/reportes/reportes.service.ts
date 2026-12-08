import { BadRequestException, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { configuracionReportes } from '../administracion/organizacion.service';
import type { Sesion } from '../auth/sesion';
import { zonaHoraria } from '../auth/sucursales';
import { registrarAuditoria } from '../comun/auditoria';
import { prohibido } from '../comun/errores';
import { generarExportacion, type ArchivoGenerado, type ColumnaExportacion } from '../comun/exportacion';
import { tienePermiso } from '../comun/permisos';
import { BaseDatosService } from '../contexto/base-datos.service';
import type { Agrupacion, ConsultaReporteDto, ExportarReporteDto, NombreReporte } from './reportes.dto';

/** Tope de filas de una exportación (igual que los demás módulos). */
const LIMITE_EXPORTACION = 5000;
/** Rango máximo de un reporte (evita series enormes por día). */
const MAXIMO_DIAS = 3700;
const UNIDAD: Record<Agrupacion, string> = { dia: 'day', mes: 'month', anio: 'year' };

/** Arma los parámetros de una consulta: p(valor) devuelve "$n". */
class Sql {
  readonly parametros: unknown[] = [];
  p(valor: unknown): string {
    this.parametros.push(valor);
    return `$${this.parametros.length}`;
  }
}

interface Rango {
  desde: string;
  hasta: string;
}

export interface FilaVentas {
  periodo: string;
  ventas: number;
  total: number;
  anuladas: number;
  monto_anulado: number;
  cobrado: number;
}

export interface FilaUsuario {
  id: string;
  nombre: string;
  ventas: number;
  total: number;
  ticket_promedio: number;
  anuladas: number;
  monto_anulado: number;
  cobrado: number;
}

export interface FilaProducto {
  id: string;
  codigo: string;
  descripcion: string;
  categoria: string;
  unidades: number;
  monto: number;
}

export interface FilaPacientes {
  periodo: string;
  pacientes: number;
}

export interface FilaStock {
  sucursal_id: string;
  sucursal: string;
  categoria_id: string;
  categoria: string;
  unidades: number;
  valor_costo: number;
  valor_venta: number;
  unidades_sin_costo: number;
}

const suma = <T extends object>(filas: T[], campo: keyof T) => Math.round(filas.reduce((s, f) => s + Number(f[campo] ?? 0), 0) * 100) / 100;

/**
 * Inicio en tiempo real (R5) y reportes (R1–R4, R6) de H10. Decisiones E1–E5 (Roger, 08/12/2026):
 * - E1: "ventas" = total de las ventas vigentes por la fecha de la venta; las anuladas aparte.
 *   "Cobrado" = pagos menos reversiones por la fecha del cobro (lo mismo que la caja de esos pagos).
 * - E2: "monturas vendidas" = unidades de la categoría que se elija en Configuración (sin ella, no hay tarjeta).
 * - E3: los menos vendidos incluyen los productos activos con 0 unidades.
 * - E4: el inicio muestra la sucursal activa.
 * - E5: el rendimiento (y el cobrado de cada venta) se atribuye al vendedor de la venta.
 * Sin comisiones: su regla está pendiente de la dueña.
 * Quien no es administrador general ve solo sus sucursales (usuario_sucursales), como en ventas y caja.
 */
@Injectable()
export class ReportesService {
  constructor(private readonly baseDatos: BaseDatosService) {}

  private get m(): EntityManager {
    return this.baseDatos.manager();
  }

  // -------------------------------------------------------------------------
  // Utilidades
  // -------------------------------------------------------------------------

  /** Rango pedido o, por defecto, el mes actual hasta hoy (La Paz). */
  private async rango(consulta: ConsultaReporteDto): Promise<Rango> {
    const [{ hoy, inicio_mes }]: { hoy: string; inicio_mes: string }[] = await this.m.query(
      `SELECT (now() AT TIME ZONE $1)::date::text AS hoy, date_trunc('month', now() AT TIME ZONE $1)::date::text AS inicio_mes`,
      [zonaHoraria()],
    );
    const desde = consulta.desde ?? inicio_mes;
    const hasta = consulta.hasta ?? hoy;
    const d = Date.parse(`${desde}T00:00:00Z`);
    const h = Date.parse(`${hasta}T00:00:00Z`);
    if (Number.isNaN(d)) throw new BadRequestException({ message: 'La fecha "desde" no es válida', errores: [{ campo: 'desde', mensajes: ['La fecha no es válida'] }] });
    if (Number.isNaN(h)) throw new BadRequestException({ message: 'La fecha "hasta" no es válida', errores: [{ campo: 'hasta', mensajes: ['La fecha no es válida'] }] });
    if (d > h) throw new BadRequestException({ message: 'La fecha "desde" no puede ser posterior a "hasta"', errores: [{ campo: 'desde', mensajes: ['Debe ser anterior o igual a "hasta"'] }] });
    if ((h - d) / 86_400_000 > MAXIMO_DIAS) throw new BadRequestException({ message: 'El rango no puede pasar de 10 años', errores: [{ campo: 'desde', mensajes: ['Acota el rango'] }] });
    return { desde, hasta };
  }

  /** columna dentro del rango [desde, hasta] en días de La Paz (aprovecha los índices por fecha). */
  private enRango(sql: Sql, columna: string, rango: Rango, zona: string): string {
    return `${columna} >= (${sql.p(rango.desde)}::date::timestamp AT TIME ZONE ${zona}) AND ${columna} < ((${sql.p(rango.hasta)}::date + 1)::timestamp AT TIME ZONE ${zona})`;
  }

  /** Sucursales que el usuario puede ver en los reportes (null = todas: administrador general). */
  private visibles(sql: Sql, sesion: Sesion, columna: string): string | null {
    if (sesion.esAdministradorGeneral) return null;
    return `${columna} IN (SELECT us.sucursal_id FROM usuario_sucursales us WHERE us.usuario_id = ${sql.p(sesion.usuarioId)})`;
  }

  /** Condiciones comunes sobre una tabla con sucursal y usuario. */
  private filtros(sql: Sql, sesion: Sesion, consulta: ConsultaReporteDto, columnas: { sucursal: string; usuario: string }): string[] {
    const condiciones: string[] = [];
    const visibles = this.visibles(sql, sesion, columnas.sucursal);
    if (visibles) condiciones.push(visibles);
    if (consulta.sucursalId) condiciones.push(`${columnas.sucursal} = ${sql.p(consulta.sucursalId)}`);
    if (consulta.usuarioId) condiciones.push(`${columnas.usuario} = ${sql.p(consulta.usuarioId)}`);
    return condiciones;
  }

  // -------------------------------------------------------------------------
  // Opciones de los filtros
  // -------------------------------------------------------------------------

  async opciones(sesion: Sesion) {
    const sql = new Sql();
    const visibles = this.visibles(sql, sesion, 's.id');
    const [sucursales, usuarios, categorias, organizacion] = await Promise.all([
      this.m.query(
        `SELECT s.id, s.nombre, s.tipo, s.fecha_inicio::text AS fecha_inicio, s.fecha_fin::text AS fecha_fin FROM sucursales s ${visibles ? `WHERE ${visibles}` : ''} ORDER BY s.tipo, s.nombre`,
        sql.parametros,
      ),
      this.m.query('SELECT id, nombre_completo AS nombre, activo FROM usuarios ORDER BY activo DESC, nombre_completo'),
      this.m.query('SELECT id, nombre FROM categorias WHERE activo ORDER BY nombre'),
      this.m.query('SELECT configuracion FROM organizaciones WHERE id = app_organizacion_actual()'),
    ]);
    const { categoriaMonturasId } = configuracionReportes(organizacion[0]?.configuracion);
    return { sucursales, usuarios, categorias, categoriaMonturasId, verCostos: tienePermiso(sesion, 'inventario.ver_costos') };
  }

  // -------------------------------------------------------------------------
  // Ventas por periodo (R6)
  // -------------------------------------------------------------------------

  async ventas(sesion: Sesion, consulta: ConsultaReporteDto) {
    const rango = await this.rango(consulta);
    const agrupacion = consulta.agrupacion ?? 'dia';
    const unidad = UNIDAD[agrupacion];
    const sql = new Sql();
    const zona = sql.p(zonaHoraria());
    const periodo = (columna: string) => `date_trunc('${unidad}', ${columna} AT TIME ZONE ${zona})::date`;

    const condVentas = [this.enRango(sql, 'v.creado_en', rango, zona), ...this.filtros(sql, sesion, consulta, { sucursal: 'v.sucursal_id', usuario: 'v.vendedor_id' })];
    // Cobrado: por la fecha y la sucursal del cobro (como la caja); el usuario es el vendedor (E5).
    const condPagos = [this.enRango(sql, 'p.creado_en', rango, zona), ...this.filtros(sql, sesion, consulta, { sucursal: 'p.sucursal_id', usuario: 'v.vendedor_id' })];
    const desde = sql.p(rango.desde);
    const hasta = sql.p(rango.hasta);

    const filas: FilaVentas[] = await this.m.query(
      `WITH periodos AS (
         SELECT generate_series(date_trunc('${unidad}', ${desde}::date), date_trunc('${unidad}', ${hasta}::date), interval '1 ${unidad}')::date AS periodo
       ),
       ve AS (
         SELECT ${periodo('v.creado_en')} AS periodo,
                count(*) FILTER (WHERE v.estado = 'vigente')::int AS ventas,
                coalesce(sum(v.total) FILTER (WHERE v.estado = 'vigente'), 0) AS total,
                count(*) FILTER (WHERE v.estado = 'anulada')::int AS anuladas,
                coalesce(sum(v.total) FILTER (WHERE v.estado = 'anulada'), 0) AS monto_anulado
           FROM ventas v WHERE ${condVentas.join(' AND ')} GROUP BY 1
       ),
       co AS (
         SELECT ${periodo('p.creado_en')} AS periodo, sum(p.monto) AS cobrado
           FROM pagos p JOIN ventas v ON v.organizacion_id = p.organizacion_id AND v.id = p.venta_id
          WHERE ${condPagos.join(' AND ')} GROUP BY 1
       )
       SELECT pe.periodo::text AS periodo, coalesce(ve.ventas, 0) AS ventas, coalesce(ve.total, 0)::float8 AS total,
              coalesce(ve.anuladas, 0) AS anuladas, coalesce(ve.monto_anulado, 0)::float8 AS monto_anulado,
              coalesce(co.cobrado, 0)::float8 AS cobrado
         FROM periodos pe LEFT JOIN ve USING (periodo) LEFT JOIN co USING (periodo)
        ORDER BY pe.periodo`,
      sql.parametros,
    );
    const total = suma(filas, 'total');
    const ventas = filas.reduce((s, f) => s + f.ventas, 0);
    const pico = filas.reduce<FilaVentas | null>((max, f) => (f.total > 0 && (!max || f.total > max.total) ? f : max), null);
    return {
      ...rango,
      agrupacion,
      filas,
      totales: {
        ventas,
        total,
        ticketPromedio: ventas ? Math.round((total / ventas) * 100) / 100 : 0,
        anuladas: filas.reduce((s, f) => s + f.anuladas, 0),
        montoAnulado: suma(filas, 'monto_anulado'),
        cobrado: suma(filas, 'cobrado'),
      },
      pico: pico ? { periodo: pico.periodo, total: pico.total } : null,
    };
  }

  // -------------------------------------------------------------------------
  // Rendimiento por usuario (R3, sin comisiones)
  // -------------------------------------------------------------------------

  async usuarios(sesion: Sesion, consulta: ConsultaReporteDto) {
    const rango = await this.rango(consulta);
    const sql = new Sql();
    const zona = sql.p(zonaHoraria());
    const condVentas = [this.enRango(sql, 'v.creado_en', rango, zona), ...this.filtros(sql, sesion, consulta, { sucursal: 'v.sucursal_id', usuario: 'v.vendedor_id' })];
    const condPagos = [this.enRango(sql, 'p.creado_en', rango, zona), ...this.filtros(sql, sesion, consulta, { sucursal: 'p.sucursal_id', usuario: 'v.vendedor_id' })];
    const filas: FilaUsuario[] = await this.m.query(
      `WITH ve AS (
         SELECT v.vendedor_id AS uid,
                count(*) FILTER (WHERE v.estado = 'vigente')::int AS ventas,
                coalesce(sum(v.total) FILTER (WHERE v.estado = 'vigente'), 0) AS total,
                count(*) FILTER (WHERE v.estado = 'anulada')::int AS anuladas,
                coalesce(sum(v.total) FILTER (WHERE v.estado = 'anulada'), 0) AS monto_anulado
           FROM ventas v WHERE ${condVentas.join(' AND ')} GROUP BY 1
       ),
       co AS (
         SELECT v.vendedor_id AS uid, sum(p.monto) AS cobrado
           FROM pagos p JOIN ventas v ON v.organizacion_id = p.organizacion_id AND v.id = p.venta_id
          WHERE ${condPagos.join(' AND ')} GROUP BY 1
       )
       SELECT u.id, u.nombre_completo AS nombre, coalesce(ve.ventas, 0) AS ventas, coalesce(ve.total, 0)::float8 AS total,
              CASE WHEN coalesce(ve.ventas, 0) > 0 THEN round(ve.total / ve.ventas, 2) ELSE 0 END::float8 AS ticket_promedio,
              coalesce(ve.anuladas, 0) AS anuladas, coalesce(ve.monto_anulado, 0)::float8 AS monto_anulado,
              coalesce(co.cobrado, 0)::float8 AS cobrado
         FROM ve FULL JOIN co USING (uid)
         JOIN usuarios u ON u.id = coalesce(ve.uid, co.uid)
        ORDER BY 4 DESC, 2`,
      sql.parametros,
    );
    return {
      ...rango,
      filas,
      totales: { ventas: filas.reduce((s, f) => s + f.ventas, 0), total: suma(filas, 'total'), cobrado: suma(filas, 'cobrado'), anuladas: filas.reduce((s, f) => s + f.anuladas, 0) },
    };
  }

  // -------------------------------------------------------------------------
  // Productos más y menos vendidos, cristales, categorías y monturas (R4)
  // -------------------------------------------------------------------------

  /** Líneas de las ventas vigentes del rango y los filtros. */
  private lineas(sesion: Sesion, consulta: ConsultaReporteDto, rango: Rango, sql: Sql): string {
    const zona = sql.p(zonaHoraria());
    const condiciones = [`v.estado = 'vigente'`, this.enRango(sql, 'v.creado_en', rango, zona), ...this.filtros(sql, sesion, consulta, { sucursal: 'v.sucursal_id', usuario: 'v.vendedor_id' })];
    return `SELECT l.* FROM venta_lineas l JOIN ventas v ON v.organizacion_id = l.organizacion_id AND v.id = l.venta_id WHERE ${condiciones.join(' AND ')}`;
  }

  private async productosVendidos(sesion: Sesion, consulta: ConsultaReporteDto, rango: Rango, limite: number | null): Promise<FilaProducto[]> {
    const sql = new Sql();
    const lineas = this.lineas(sesion, consulta, rango, sql);
    const categoria = consulta.categoriaId ? `AND pr.categoria_id = ${sql.p(consulta.categoriaId)}` : '';
    const tope = limite ? `LIMIT ${sql.p(limite)}` : '';
    return this.m.query(
      `WITH l AS (${lineas})
       SELECT pr.id, pr.codigo_modelo AS codigo, pr.descripcion, c.nombre AS categoria,
              sum(l.cantidad)::int AS unidades, sum(l.subtotal)::float8 AS monto
         FROM l JOIN variantes va ON va.organizacion_id = l.organizacion_id AND va.id = l.variante_id
         JOIN productos pr ON pr.organizacion_id = va.organizacion_id AND pr.id = va.producto_id
         JOIN categorias c ON c.organizacion_id = pr.organizacion_id AND c.id = pr.categoria_id
        WHERE l.tipo IN ('producto', 'por_pedido') ${categoria}
        GROUP BY 1, 2, 3, 4 ORDER BY unidades DESC, monto DESC, pr.descripcion ${tope}`,
      sql.parametros,
    );
  }

  async productos(sesion: Sesion, consulta: ConsultaReporteDto) {
    const rango = await this.rango(consulta);
    const masVendidos = await this.productosVendidos(sesion, consulta, rango, 10);

    // E3: los menos vendidos incluyen los productos activos que no se vendieron.
    const sqlMenos = new Sql();
    const lineasMenos = this.lineas(sesion, consulta, rango, sqlMenos);
    const categoriaMenos = consulta.categoriaId ? `AND pr.categoria_id = ${sqlMenos.p(consulta.categoriaId)}` : '';
    const menosVendidos: FilaProducto[] = await this.m.query(
      `WITH l AS (${lineasMenos}),
       vendidos AS (
         SELECT va.producto_id, sum(l.cantidad) AS unidades, sum(l.subtotal) AS monto
           FROM l JOIN variantes va ON va.organizacion_id = l.organizacion_id AND va.id = l.variante_id
          WHERE l.tipo IN ('producto', 'por_pedido') GROUP BY 1
       )
       SELECT pr.id, pr.codigo_modelo AS codigo, pr.descripcion, c.nombre AS categoria,
              coalesce(vd.unidades, 0)::int AS unidades, coalesce(vd.monto, 0)::float8 AS monto
         FROM productos pr
         JOIN categorias c ON c.organizacion_id = pr.organizacion_id AND c.id = pr.categoria_id
         LEFT JOIN vendidos vd ON vd.producto_id = pr.id
        WHERE (pr.activo OR vd.producto_id IS NOT NULL) ${categoriaMenos}
        ORDER BY unidades, monto, pr.descripcion LIMIT 10`,
      sqlMenos.parametros,
    );

    const sqlCristales = new Sql();
    const lineasCristales = this.lineas(sesion, consulta, rango, sqlCristales);
    const cristales: FilaProducto[] = await this.m.query(
      `WITH l AS (${lineasCristales})
       SELECT mc.id, mc.codigo, mc.nombre AS descripcion, 'Cristales' AS categoria,
              sum(l.cantidad)::int AS unidades, sum(l.subtotal)::float8 AS monto
         FROM l JOIN materiales_cristal mc ON mc.organizacion_id = l.organizacion_id AND mc.id = l.material_id
        WHERE l.tipo = 'cristal'
        GROUP BY 1, 2, 3 ORDER BY unidades DESC, monto DESC, mc.codigo`,
      sqlCristales.parametros,
    );

    const sqlCategorias = new Sql();
    const lineasCategorias = this.lineas(sesion, consulta, rango, sqlCategorias);
    const porCategoria: { id: string; nombre: string; unidades: number; monto: number }[] = await this.m.query(
      `WITH l AS (${lineasCategorias})
       SELECT c.id, c.nombre, sum(l.cantidad)::int AS unidades, sum(l.subtotal)::float8 AS monto
         FROM l JOIN variantes va ON va.organizacion_id = l.organizacion_id AND va.id = l.variante_id
         JOIN productos pr ON pr.organizacion_id = va.organizacion_id AND pr.id = va.producto_id
         JOIN categorias c ON c.organizacion_id = pr.organizacion_id AND c.id = pr.categoria_id
        WHERE l.tipo IN ('producto', 'por_pedido')
        GROUP BY 1, 2 ORDER BY unidades DESC, c.nombre`,
      sqlCategorias.parametros,
    );

    // Por tipo de línea: la suma de todos los tipos es el total de ventas vigentes del periodo.
    const sqlTipos = new Sql();
    const lineasTipos = this.lineas(sesion, consulta, rango, sqlTipos);
    const porTipo: { tipo: string; unidades: number; monto: number }[] = await this.m.query(
      `WITH l AS (${lineasTipos})
       SELECT l.tipo::text AS tipo, sum(l.cantidad)::int AS unidades, sum(l.subtotal)::float8 AS monto FROM l GROUP BY 1 ORDER BY 1`,
      sqlTipos.parametros,
    );

    const [organizacion] = await this.m.query('SELECT configuracion FROM organizaciones WHERE id = app_organizacion_actual()');
    const { categoriaMonturasId } = configuracionReportes(organizacion?.configuracion);
    const categoriaMonturas = categoriaMonturasId ? porCategoria.find((c) => c.id === categoriaMonturasId) : undefined;
    let monturas: { categoria: string; unidades: number } | null = null;
    if (categoriaMonturasId) {
      const [c] = await this.m.query('SELECT nombre FROM categorias WHERE id = $1', [categoriaMonturasId]);
      if (c) monturas = { categoria: c.nombre, unidades: categoriaMonturas?.unidades ?? 0 };
    }
    return { ...rango, masVendidos, menosVendidos, cristales, porCategoria, porTipo, monturas, total: suma(porTipo, 'monto') };
  }

  // -------------------------------------------------------------------------
  // Pacientes nuevos por periodo
  // -------------------------------------------------------------------------

  async pacientes(sesion: Sesion, consulta: ConsultaReporteDto) {
    const rango = await this.rango(consulta);
    const agrupacion = consulta.agrupacion ?? 'dia';
    const unidad = UNIDAD[agrupacion];
    const sql = new Sql();
    const zona = sql.p(zonaHoraria());
    const condiciones = [this.enRango(sql, 'pa.creado_en', rango, zona), ...this.filtros(sql, sesion, consulta, { sucursal: 'pa.sucursal_registro_id', usuario: 'pa.creado_por' })];
    const where = condiciones.join(' AND ');
    // Las fechas de la serie solo van en la primera consulta (las otras no usan esos parámetros).
    const base = [...sql.parametros];
    const desde = sql.p(rango.desde);
    const hasta = sql.p(rango.hasta);
    const [filas, porSucursal, porTipo]: [FilaPacientes[], { id: string | null; nombre: string; pacientes: number }[], { tipo: string; pacientes: number }[]] =
      await Promise.all([
        this.m.query(
          `WITH periodos AS (
             SELECT generate_series(date_trunc('${unidad}', ${desde}::date), date_trunc('${unidad}', ${hasta}::date), interval '1 ${unidad}')::date AS periodo
           ),
           nuevos AS (
             SELECT date_trunc('${unidad}', pa.creado_en AT TIME ZONE ${zona})::date AS periodo, count(*)::int AS pacientes
               FROM pacientes pa WHERE ${where} GROUP BY 1
           )
           SELECT pe.periodo::text AS periodo, coalesce(n.pacientes, 0) AS pacientes
             FROM periodos pe LEFT JOIN nuevos n USING (periodo) ORDER BY pe.periodo`,
          sql.parametros,
        ),
        this.m.query(
          `SELECT s.id, coalesce(s.nombre, 'Sin sucursal') AS nombre, count(*)::int AS pacientes
             FROM pacientes pa LEFT JOIN sucursales s ON s.organizacion_id = pa.organizacion_id AND s.id = pa.sucursal_registro_id
            WHERE ${where} GROUP BY 1, 2 ORDER BY 3 DESC, 2`,
          base,
        ),
        this.m.query(`SELECT pa.tipo::text AS tipo, count(*)::int AS pacientes FROM pacientes pa WHERE ${where} GROUP BY 1 ORDER BY 1`, base),
      ]);
    return { ...rango, agrupacion, filas, porSucursal, porTipo, total: filas.reduce((s, f) => s + f.pacientes, 0) };
  }

  // -------------------------------------------------------------------------
  // Stock valorizado (solo con inventario.ver_costos)
  // -------------------------------------------------------------------------

  async stockValorizado(sesion: Sesion, consulta: ConsultaReporteDto) {
    if (!tienePermiso(sesion, 'inventario.ver_costos')) throw prohibido('No tienes permiso para ver los costos del inventario');
    const sql = new Sql();
    const condiciones = ['st.cantidad > 0'];
    const visibles = this.visibles(sql, sesion, 'st.sucursal_id');
    if (visibles) condiciones.push(visibles);
    if (consulta.sucursalId) condiciones.push(`st.sucursal_id = ${sql.p(consulta.sucursalId)}`);
    if (consulta.categoriaId) condiciones.push(`pr.categoria_id = ${sql.p(consulta.categoriaId)}`);
    const filas: FilaStock[] = await this.m.query(
      `SELECT s.id AS sucursal_id, s.nombre AS sucursal, c.id AS categoria_id, c.nombre AS categoria,
              sum(st.cantidad)::int AS unidades,
              coalesce(sum(st.cantidad * va.precio_compra), 0)::float8 AS valor_costo,
              coalesce(sum(st.cantidad * va.precio_venta), 0)::float8 AS valor_venta,
              coalesce(sum(st.cantidad) FILTER (WHERE va.precio_compra IS NULL), 0)::int AS unidades_sin_costo
         FROM stock st
         JOIN variantes va ON va.organizacion_id = st.organizacion_id AND va.id = st.variante_id
         JOIN productos pr ON pr.organizacion_id = va.organizacion_id AND pr.id = va.producto_id
         JOIN categorias c ON c.organizacion_id = pr.organizacion_id AND c.id = pr.categoria_id
         JOIN sucursales s ON s.organizacion_id = st.organizacion_id AND s.id = st.sucursal_id
        WHERE ${condiciones.join(' AND ')}
        GROUP BY 1, 2, 3, 4 ORDER BY s.nombre, c.nombre`,
      sql.parametros,
    );
    return {
      filas,
      totales: {
        unidades: filas.reduce((s, f) => s + f.unidades, 0),
        valorCosto: suma(filas, 'valor_costo'),
        valorVenta: suma(filas, 'valor_venta'),
        unidadesSinCosto: filas.reduce((s, f) => s + f.unidades_sin_costo, 0),
      },
    };
  }

  // -------------------------------------------------------------------------
  // Inicio en tiempo real (R5): sucursal activa (E4), cada tarjeta con su permiso
  // -------------------------------------------------------------------------

  async inicio(sesion: Sesion) {
    const generadoEn = new Date().toISOString();
    if (!sesion.sucursalId) return { sucursal: null, generadoEn, ventas: null, cobrado: null, ordenes: null, pacientes: null, monturas: null };
    const zona = zonaHoraria();
    const [sucursal] = await this.m.query('SELECT id, nombre FROM sucursales WHERE id = $1', [sesion.sucursalId]);
    // Límites de hoy y del mes en La Paz.
    const hoy = `(now() AT TIME ZONE $2)::date::timestamp AT TIME ZONE $2`;
    const mes = `date_trunc('month', now() AT TIME ZONE $2)::timestamp AT TIME ZONE $2`;
    const verVentas = tienePermiso(sesion, 'ventas.ver');

    let ventas = null;
    let monturas = null;
    let ordenes = null;
    if (verVentas) {
      const [v] = await this.m.query(
        `SELECT count(*) FILTER (WHERE creado_en >= ${hoy})::int AS cantidad_hoy,
                coalesce(sum(total) FILTER (WHERE creado_en >= ${hoy}), 0)::float8 AS total_hoy,
                count(*)::int AS cantidad_mes, coalesce(sum(total), 0)::float8 AS total_mes
           FROM ventas WHERE sucursal_id = $1 AND estado = 'vigente' AND creado_en >= ${mes}`,
        [sesion.sucursalId, zona],
      );
      ventas = { hoy: { cantidad: v.cantidad_hoy, total: v.total_hoy }, mes: { cantidad: v.cantidad_mes, total: v.total_mes } };

      const [o] = await this.m.query(
        `SELECT count(*)::int AS pendientes,
                count(*) FILTER (WHERE o.fecha_prometida < (now() AT TIME ZONE $2)::date)::int AS atrasadas
           FROM ordenes_trabajo o
           JOIN ventas v ON v.organizacion_id = o.organizacion_id AND v.id = o.venta_id
           LEFT JOIN etapas_orden e ON e.organizacion_id = o.organizacion_id AND e.id = o.etapa_actual_id
          WHERE o.sucursal_id = $1 AND v.estado = 'vigente' AND NOT coalesce(e.cierra_orden, false)`,
        [sesion.sucursalId, zona],
      );
      ordenes = o;

      const [organizacion] = await this.m.query('SELECT configuracion FROM organizaciones WHERE id = app_organizacion_actual()');
      const { categoriaMonturasId } = configuracionReportes(organizacion?.configuracion);
      if (categoriaMonturasId) {
        const [mo] = await this.m.query(
          `SELECT c.nombre AS categoria, coalesce(x.hoy, 0)::int AS hoy, coalesce(x.mes, 0)::int AS mes
             FROM categorias c
             LEFT JOIN LATERAL (
               SELECT sum(l.cantidad) FILTER (WHERE v.creado_en >= ${hoy}) AS hoy, sum(l.cantidad) AS mes
                 FROM ventas v
                 JOIN venta_lineas l ON l.organizacion_id = v.organizacion_id AND l.venta_id = v.id
                 JOIN variantes va ON va.organizacion_id = l.organizacion_id AND va.id = l.variante_id
                 JOIN productos pr ON pr.organizacion_id = va.organizacion_id AND pr.id = va.producto_id
                WHERE v.sucursal_id = $1 AND v.estado = 'vigente' AND v.creado_en >= ${mes} AND pr.categoria_id = c.id
             ) x ON true
            WHERE c.id = $3`,
          [sesion.sucursalId, zona, categoriaMonturasId],
        );
        monturas = mo ?? null;
      }
    }

    // Cobrado: lo mismo que la caja de los pagos (ingresos menos reversiones).
    let cobrado = null;
    const verSucursal = tienePermiso(sesion, 'caja.ver_sucursal');
    if (verSucursal || tienePermiso(sesion, 'caja.ver_propia')) {
      const parametros: unknown[] = [sesion.sucursalId, zona];
      let propio = '';
      if (!verSucursal) {
        parametros.push(sesion.usuarioId);
        propio = 'AND usuario_id = $3';
      }
      const neto = `CASE WHEN tipo = 'ingreso' THEN monto ELSE -monto END`;
      const [c] = await this.m.query(
        `SELECT coalesce(sum(${neto}) FILTER (WHERE creado_en >= ${hoy}), 0)::float8 AS hoy, coalesce(sum(${neto}), 0)::float8 AS mes
           FROM movimientos_caja WHERE sucursal_id = $1 AND origen <> 'egreso_manual' AND creado_en >= ${mes} ${propio}`,
        parametros,
      );
      cobrado = { alcance: verSucursal ? 'sucursal' : 'propia', hoy: c.hoy, mes: c.mes };
    }

    let pacientes = null;
    if (tienePermiso(sesion, 'pacientes.ver')) {
      const [p] = await this.m.query(
        `SELECT count(*) FILTER (WHERE creado_en >= ${hoy})::int AS hoy, count(*)::int AS mes
           FROM pacientes WHERE sucursal_registro_id = $1 AND creado_en >= ${mes}`,
        [sesion.sucursalId, zona],
      );
      pacientes = p;
    }
    return { sucursal, generadoEn, ventas, cobrado, ordenes, pacientes, monturas };
  }

  // -------------------------------------------------------------------------
  // Exportación
  // -------------------------------------------------------------------------

  async exportar(sesion: Sesion, reporte: NombreReporte, consulta: ExportarReporteDto): Promise<ArchivoGenerado> {
    const bs = (n: number) => `Bs ${n.toFixed(2)}`;
    const subtitulos: string[] = [];
    let titulo: string;
    let columnas: ColumnaExportacion<never>[];
    let filas: unknown[];

    const rangoTexto = (r: { desde: string; hasta: string }) => `Del ${r.desde} al ${r.hasta}`;
    if (reporte === 'ventas') {
      const r = await this.ventas(sesion, consulta);
      titulo = 'Ventas por periodo';
      subtitulos.push(
        rangoTexto(r),
        `Ventas ${r.totales.ventas} · Total ${bs(r.totales.total)} · Cobrado ${bs(r.totales.cobrado)} · Anuladas ${r.totales.anuladas} (${bs(r.totales.montoAnulado)})`,
      );
      if (r.pico) subtitulos.push(`Pico: ${r.pico.periodo} con ${bs(r.pico.total)}`);
      filas = r.filas;
      columnas = [
        { titulo: 'Periodo', valor: (f: FilaVentas) => f.periodo, ancho: 14, pesoPdf: 1 },
        { titulo: 'Ventas', valor: (f: FilaVentas) => f.ventas, ancho: 10, pesoPdf: 0.7 },
        { titulo: 'Total (Bs)', valor: (f: FilaVentas) => f.total, ancho: 14, pesoPdf: 1 },
        { titulo: 'Cobrado (Bs)', valor: (f: FilaVentas) => f.cobrado, ancho: 14, pesoPdf: 1 },
        { titulo: 'Anuladas', valor: (f: FilaVentas) => f.anuladas, ancho: 10, pesoPdf: 0.7 },
        { titulo: 'Monto anulado (Bs)', valor: (f: FilaVentas) => f.monto_anulado, ancho: 16, pesoPdf: 1 },
      ] as ColumnaExportacion<never>[];
    } else if (reporte === 'usuarios') {
      const r = await this.usuarios(sesion, consulta);
      titulo = 'Rendimiento por usuario';
      subtitulos.push(rangoTexto(r), 'Sin comisiones: la regla está pendiente de definir.');
      filas = r.filas;
      columnas = [
        { titulo: 'Usuario', valor: (f: FilaUsuario) => f.nombre, ancho: 28, pesoPdf: 1.8 },
        { titulo: 'Ventas', valor: (f: FilaUsuario) => f.ventas, ancho: 10, pesoPdf: 0.7 },
        { titulo: 'Total (Bs)', valor: (f: FilaUsuario) => f.total, ancho: 14, pesoPdf: 1 },
        { titulo: 'Ticket promedio (Bs)', valor: (f: FilaUsuario) => f.ticket_promedio, ancho: 16, pesoPdf: 1 },
        { titulo: 'Cobrado (Bs)', valor: (f: FilaUsuario) => f.cobrado, ancho: 14, pesoPdf: 1 },
        { titulo: 'Anuladas', valor: (f: FilaUsuario) => f.anuladas, ancho: 10, pesoPdf: 0.7 },
        { titulo: 'Monto anulado (Bs)', valor: (f: FilaUsuario) => f.monto_anulado, ancho: 16, pesoPdf: 1 },
      ] as ColumnaExportacion<never>[];
    } else if (reporte === 'productos') {
      const rango = await this.rango(consulta);
      const productos = await this.productosVendidos(sesion, consulta, rango, LIMITE_EXPORTACION);
      const { cristales } = await this.productos(sesion, consulta);
      titulo = 'Productos y cristales vendidos';
      subtitulos.push(rangoTexto(rango));
      filas = [...productos.map((p) => ({ ...p, tipo: 'Producto' })), ...cristales.map((c) => ({ ...c, tipo: 'Cristal' }))];
      type Fila = FilaProducto & { tipo: string };
      columnas = [
        { titulo: 'Tipo', valor: (f: Fila) => f.tipo, ancho: 10, pesoPdf: 0.7 },
        { titulo: 'Código', valor: (f: Fila) => f.codigo, ancho: 14, pesoPdf: 0.8 },
        { titulo: 'Descripción', valor: (f: Fila) => f.descripcion, ancho: 36, pesoPdf: 2 },
        { titulo: 'Categoría', valor: (f: Fila) => f.categoria, ancho: 18, pesoPdf: 1 },
        { titulo: 'Unidades', valor: (f: Fila) => f.unidades, ancho: 10, pesoPdf: 0.7 },
        { titulo: 'Monto (Bs)', valor: (f: Fila) => f.monto, ancho: 14, pesoPdf: 0.9 },
      ] as ColumnaExportacion<never>[];
    } else if (reporte === 'pacientes') {
      const r = await this.pacientes(sesion, consulta);
      titulo = 'Pacientes nuevos';
      subtitulos.push(rangoTexto(r), `Total: ${r.total}`);
      filas = r.filas;
      columnas = [
        { titulo: 'Periodo', valor: (f: FilaPacientes) => f.periodo, ancho: 14, pesoPdf: 1 },
        { titulo: 'Pacientes nuevos', valor: (f: FilaPacientes) => f.pacientes, ancho: 16, pesoPdf: 1 },
      ] as ColumnaExportacion<never>[];
    } else {
      const r = await this.stockValorizado(sesion, consulta);
      titulo = 'Stock valorizado';
      subtitulos.push(
        `Stock actual · ${r.totales.unidades} unidades · Costo ${bs(r.totales.valorCosto)} · Precio de venta ${bs(r.totales.valorVenta)}`,
        r.totales.unidadesSinCosto ? `${r.totales.unidadesSinCosto} unidades sin precio de compra (no suman al costo)` : 'Todas las unidades tienen precio de compra',
      );
      filas = r.filas;
      columnas = [
        { titulo: 'Sucursal', valor: (f: FilaStock) => f.sucursal, ancho: 22, pesoPdf: 1.3 },
        { titulo: 'Categoría', valor: (f: FilaStock) => f.categoria, ancho: 20, pesoPdf: 1.2 },
        { titulo: 'Unidades', valor: (f: FilaStock) => f.unidades, ancho: 10, pesoPdf: 0.7 },
        { titulo: 'Valor al costo (Bs)', valor: (f: FilaStock) => f.valor_costo, ancho: 18, pesoPdf: 1 },
        { titulo: 'Valor de venta (Bs)', valor: (f: FilaStock) => f.valor_venta, ancho: 18, pesoPdf: 1 },
        { titulo: 'Sin costo', valor: (f: FilaStock) => f.unidades_sin_costo, ancho: 10, pesoPdf: 0.7 },
      ] as ColumnaExportacion<never>[];
    }
    if (filas.length > LIMITE_EXPORTACION) {
      throw new BadRequestException(`El reporte tiene más de ${LIMITE_EXPORTACION.toLocaleString('es-BO')} filas. Acota los filtros y vuelve a exportar.`);
    }

    const [{ optica, usuario }]: { optica: string; usuario: string }[] = await this.m.query(
      `SELECT (SELECT nombre FROM organizaciones WHERE id = app_organizacion_actual()) AS optica,
              (SELECT nombre_completo FROM usuarios WHERE id = $1) AS usuario`,
      [sesion.usuarioId],
    );
    const filtros = await this.textoFiltros(consulta);
    const fecha = new Intl.DateTimeFormat('es-BO', { timeZone: zonaHoraria(), dateStyle: 'short', timeStyle: 'short' });
    const archivo = await generarExportacion(consulta.formato, {
      titulo,
      subtitulos: [optica, ...subtitulos, ...(filtros ? [filtros] : []), `Generado el ${fecha.format(new Date())} por ${usuario}`],
      columnas,
      filas: filas as never[],
      archivo: `reporte-${reporte}`,
    });
    await registrarAuditoria(this.m, sesion, 'exportar', 'reporte', null, {
      reporte,
      formato: consulta.formato,
      filas: filas.length,
      filtros: {
        desde: consulta.desde ?? null,
        hasta: consulta.hasta ?? null,
        sucursal_id: consulta.sucursalId ?? null,
        usuario_id: consulta.usuarioId ?? null,
        categoria_id: consulta.categoriaId ?? null,
        agrupacion: consulta.agrupacion ?? null,
      },
    });
    return archivo;
  }

  /** "Sucursal: X · Usuario: Y · Categoría: Z" para los subtítulos de la exportación. */
  private async textoFiltros(consulta: ConsultaReporteDto): Promise<string> {
    const partes: string[] = [];
    if (consulta.sucursalId) {
      const [s] = await this.m.query('SELECT nombre FROM sucursales WHERE id = $1', [consulta.sucursalId]);
      partes.push(`Sucursal: ${s?.nombre ?? '—'}`);
    }
    if (consulta.usuarioId) {
      const [u] = await this.m.query('SELECT nombre_completo AS nombre FROM usuarios WHERE id = $1', [consulta.usuarioId]);
      partes.push(`Usuario: ${u?.nombre ?? '—'}`);
    }
    if (consulta.categoriaId) {
      const [c] = await this.m.query('SELECT nombre FROM categorias WHERE id = $1', [consulta.categoriaId]);
      partes.push(`Categoría: ${c?.nombre ?? '—'}`);
    }
    return partes.join(' · ');
  }
}
