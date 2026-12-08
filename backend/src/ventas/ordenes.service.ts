import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { Sesion } from '../auth/sesion';
import { zonaHoraria } from '../auth/sucursales';
import { registrarAuditoria } from '../comun/auditoria';
import { siguienteContador } from '../comun/contadores';
import { errorDeCampo, errorPostgres } from '../comun/errores';
import { paginar, patronContiene, type Pagina } from '../comun/paginacion';
import { numero } from '../cotizador/materiales.service';
import { BaseDatosService } from '../contexto/base-datos.service';
import type { CambiarEtapaDto, ConsultaOrdenesDto, DatosLaboratorioDto, OrdenVentaDto } from './ventas.dto';

export interface Graduacion {
  esfera_od: number | null;
  cilindro_od: number | null;
  eje_od: number | null;
  add_od: number | null;
  dip_od: number | null;
  esfera_oi: number | null;
  cilindro_oi: number | null;
  eje_oi: number | null;
  add_oi: number | null;
  dip_oi: number | null;
  dip_total: number | null;
}

export interface OrdenListado {
  id: string;
  numero: string;
  creado_en: string;
  venta_id: string;
  venta_numero: string;
  venta_estado: 'vigente' | 'anulada';
  paciente: string | null;
  sucursal: string;
  etapa: string | null;
  cierra_orden: boolean;
  fecha_prometida: string | null;
  laboratorio: string | null;
}

export interface FichaOrden extends Graduacion {
  id: string;
  numero: string;
  creado_en: string;
  creado_por: string;
  venta: { id: string; numero: string; estado: 'vigente' | 'anulada'; total: number; pagado: number; saldo: number; creado_en: string; vendedor: string };
  sucursal: { id: string; nombre: string };
  paciente: { id: string; nombre: string; ci: string | null; celular: string | null } | null;
  medida: { id: string; origen: 'consulta' | 'receta_externa'; fecha: string } | null;
  laboratorio: string | null;
  montura: string | null;
  indicaciones: string | null;
  fecha_prometida: string | null;
  etapa: { id: string; nombre: string; cierra_orden: boolean; desde: string } | null;
  cristales: { ojo: 'OD' | 'OI'; material: string; codigo: string; tipo_lente: string | null; tratamiento: string | null; precio: number }[];
  otros: { descripcion: string; cantidad: number; subtotal: number }[];
  historial: { id: string; etapa: string; usuario: string; nota: string | null; creado_en: string }[];
}

/** Lo que la pestaña "Órdenes y pagos" del paciente muestra de cada venta (P3). */
export interface OrdenPagoPaciente {
  venta_id: string;
  venta_numero: string;
  fecha: string;
  estado: 'vigente' | 'anulada';
  sucursal: string;
  total: number;
  pagado: number;
  saldo: number;
  orden: { id: string; numero: string; etapa: string | null; cierra_orden: boolean } | null;
  tipos_lente: string[];
  materiales: string[];
  graduacion: Graduacion | null;
  otros: string[];
}

interface LineaCristal {
  ojo: 'OD' | 'OI';
  esfera: number | null;
  cilindro: number | null;
  eje: number | null;
  medidaId: string | null;
}

const COLUMNAS_GRADUACION = `o.esfera_od::float8 AS esfera_od, o.cilindro_od::float8 AS cilindro_od, o.eje_od, o.add_od::float8 AS add_od, o.dip_od::float8 AS dip_od,
  o.esfera_oi::float8 AS esfera_oi, o.cilindro_oi::float8 AS cilindro_oi, o.eje_oi, o.add_oi::float8 AS add_oi, o.dip_oi::float8 AS dip_oi,
  o.dip_total::float8 AS dip_total`;

const PAGADO = `(SELECT coalesce(sum(p.monto), 0) FROM pagos p WHERE p.organizacion_id = v.organizacion_id AND p.venta_id = v.id)`;

/**
 * Órdenes de trabajo (H8, parte B). Decisiones aprobadas por Roger (08/12/2026), pendientes de
 * validar con la dueña:
 * - B1: la orden se crea con la venta que tiene cristales (misma transacción), una por venta.
 * - B2: etapas de un catálogo editable, sin reglas de transición: se pasa a cualquier etapa activa
 *   y todo queda en el historial. La orden nueva arranca en la primera etapa activa (o sin etapa).
 * - B4: la graduación se copia al crear la orden y no se edita; quien ve ventas ve esos números.
 * Una orden de venta anulada no cambia (lo impide la base).
 */
@Injectable()
export class OrdenesService {
  constructor(private readonly baseDatos: BaseDatosService) {}

  private get m(): EntityManager {
    return this.baseDatos.manager();
  }

  private visibles(sesion: Sesion, parametros: unknown[], columna = 'o.sucursal_id'): string | null {
    if (sesion.esAdministradorGeneral) return null;
    parametros.push(sesion.usuarioId);
    return `${columna} IN (SELECT us.sucursal_id FROM usuario_sucursales us WHERE us.usuario_id = $${parametros.length})`;
  }

  // -------------------------------------------------------------------------
  // Crear (desde VentasService.crear, en la misma transacción)
  // -------------------------------------------------------------------------

  async crearParaVenta(
    sesion: Sesion,
    venta: { id: string; sucursalId: string; pacienteId: string | null },
    cristales: LineaCristal[],
    datos: OrdenVentaDto | undefined,
  ): Promise<string> {
    // B4: con medida del paciente se copia completa; si no, las líneas más ADD/DIP escritos.
    const medidaId = cristales.find((c) => c.medidaId)?.medidaId ?? null;
    let g: Graduacion;
    if (medidaId) {
      const [me]: Graduacion[] = await this.m.query(
        `SELECT esfera_od::float8 AS esfera_od, cilindro_od::float8 AS cilindro_od, eje_od, add_od::float8 AS add_od, dip_od::float8 AS dip_od,
                esfera_oi::float8 AS esfera_oi, cilindro_oi::float8 AS cilindro_oi, eje_oi, add_oi::float8 AS add_oi, dip_oi::float8 AS dip_oi,
                dip_total::float8 AS dip_total
           FROM medidas WHERE id = $1`,
        [medidaId],
      );
      g = me;
    } else {
      const od = cristales.find((c) => c.ojo === 'OD');
      const oi = cristales.find((c) => c.ojo === 'OI');
      const n = (t: string | null | undefined) => (t ? numero(t) : null);
      g = {
        esfera_od: od?.esfera ?? null,
        cilindro_od: od?.cilindro ?? null,
        eje_od: od?.eje ?? null,
        add_od: od ? n(datos?.addOd) : null,
        dip_od: od ? n(datos?.dipOd) : null,
        esfera_oi: oi?.esfera ?? null,
        cilindro_oi: oi?.cilindro ?? null,
        eje_oi: oi?.eje ?? null,
        add_oi: oi ? n(datos?.addOi) : null,
        dip_oi: oi ? n(datos?.dipOi) : null,
        dip_total: n(datos?.dipTotal),
      };
    }
    const numeroOrden = await this.siguienteNumero();
    const [{ id }]: { id: string }[] = await this.m.query(
      `INSERT INTO ordenes_trabajo (organizacion_id, numero, venta_id, sucursal_id, paciente_id, medida_id,
                                    esfera_od, cilindro_od, eje_od, add_od, dip_od, esfera_oi, cilindro_oi, eje_oi, add_oi, dip_oi, dip_total,
                                    laboratorio, montura, indicaciones, fecha_prometida, creado_por)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22) RETURNING id`,
      [
        sesion.organizacionId,
        numeroOrden,
        venta.id,
        venta.sucursalId,
        venta.pacienteId,
        medidaId,
        g.esfera_od,
        g.cilindro_od,
        g.eje_od,
        g.add_od,
        g.dip_od,
        g.esfera_oi,
        g.cilindro_oi,
        g.eje_oi,
        g.add_oi,
        g.dip_oi,
        g.dip_total,
        datos?.laboratorio ?? null,
        datos?.montura ?? null,
        datos?.indicaciones ?? null,
        datos?.fechaPrometida ?? null,
        sesion.usuarioId,
      ],
    );
    const [primera]: { id: string }[] = await this.m.query('SELECT id FROM etapas_orden WHERE activo ORDER BY posicion, nombre LIMIT 1');
    if (primera) {
      await this.m.query(
        `INSERT INTO orden_etapas_historial (organizacion_id, orden_id, etapa_id, usuario_id, nota) VALUES ($1, $2, $3, $4, 'Orden creada')`,
        [sesion.organizacionId, id, primera.id, sesion.usuarioId],
      );
    }
    await registrarAuditoria(this.m, sesion, 'crear', 'orden', id, { numero: numeroOrden, venta_id: venta.id, con_medida: !!medidaId });
    return id;
  }

  private async siguienteNumero(): Promise<string> {
    const [{ prefijo }]: { prefijo: string | null }[] = await this.m.query(
      `SELECT configuracion->'ventas'->>'prefijo_orden' AS prefijo FROM organizaciones WHERE id = app_organizacion_actual()`,
    );
    const n = await siguienteContador(this.m, 'nro_orden');
    return `${prefijo ?? ''}${String(n).padStart(6, '0')}`;
  }

  // -------------------------------------------------------------------------
  // Listado y ficha
  // -------------------------------------------------------------------------

  listar(sesion: Sesion, consulta: ConsultaOrdenesDto): Promise<Pagina<OrdenListado>> {
    const condiciones: string[] = [];
    const parametros: unknown[] = [];
    const visibles = this.visibles(sesion, parametros);
    if (visibles) condiciones.push(visibles);
    const estado = consulta.estado ?? 'todas';
    if (estado === 'pendientes') condiciones.push(`v.estado = 'vigente' AND NOT coalesce(e.cierra_orden, false)`);
    if (estado === 'cerradas') condiciones.push(`v.estado = 'vigente' AND coalesce(e.cierra_orden, false)`);
    if (estado === 'anuladas') condiciones.push(`v.estado = 'anulada'`);
    if (consulta.etapaId) {
      parametros.push(consulta.etapaId);
      condiciones.push(`o.etapa_actual_id = $${parametros.length}`);
    }
    if (consulta.sucursalId) {
      parametros.push(consulta.sucursalId);
      condiciones.push(`o.sucursal_id = $${parametros.length}`);
    }
    if (consulta.desde || consulta.hasta) {
      parametros.push(zonaHoraria());
      const zona = `$${parametros.length}`;
      if (consulta.desde) {
        parametros.push(consulta.desde);
        condiciones.push(`(o.creado_en AT TIME ZONE ${zona})::date >= $${parametros.length}::date`);
      }
      if (consulta.hasta) {
        parametros.push(consulta.hasta);
        condiciones.push(`(o.creado_en AT TIME ZONE ${zona})::date <= $${parametros.length}::date`);
      }
    }
    if (consulta.busqueda) {
      for (const palabra of consulta.busqueda.split(/\s+/).filter(Boolean)) {
        parametros.push(patronContiene(palabra));
        const p = `$${parametros.length}`;
        condiciones.push(
          `(o.numero ILIKE ${p} OR v.numero ILIKE ${p} OR sin_tildes(coalesce(pa.nombres || ' ' || pa.apellidos, '')) LIKE sin_tildes(lower(${p})))`,
        );
      }
    }
    return paginar<OrdenListado>(this.m, consulta, {
      select: `o.id, o.numero, o.creado_en, v.id AS venta_id, v.numero AS venta_numero, v.estado AS venta_estado,
               CASE WHEN pa.id IS NULL THEN NULL ELSE pa.nombres || ' ' || pa.apellidos END AS paciente,
               s.nombre AS sucursal, e.nombre AS etapa, coalesce(e.cierra_orden, false) AS cierra_orden,
               to_char(o.fecha_prometida, 'YYYY-MM-DD') AS fecha_prometida, o.laboratorio`,
      desde: `ordenes_trabajo o
              JOIN ventas v ON v.organizacion_id = o.organizacion_id AND v.id = o.venta_id
              JOIN sucursales s ON s.organizacion_id = o.organizacion_id AND s.id = o.sucursal_id
              LEFT JOIN pacientes pa ON pa.organizacion_id = o.organizacion_id AND pa.id = o.paciente_id
              LEFT JOIN etapas_orden e ON e.organizacion_id = o.organizacion_id AND e.id = o.etapa_actual_id`,
      condiciones,
      parametros,
      columnasOrden: { fecha: 'o.creado_en', numero: 'o.numero', prometida: 'o.fecha_prometida', etapa: 'e.posicion' },
      ordenPorDefecto: { columna: 'fecha', direccion: 'desc' },
      desempate: 'o.id',
    });
  }

  /** Número e id de la orden de una venta (o null). */
  async resumenDeVenta(ventaId: string): Promise<{ id: string; numero: string } | null> {
    const [o]: { id: string; numero: string }[] = await this.m.query('SELECT id, numero FROM ordenes_trabajo WHERE venta_id = $1', [ventaId]);
    return o ?? null;
  }

  /** Etapas para el filtro del listado (todas) y "Cambiar etapa" (solo las activas). */
  opciones(): Promise<{ id: string; nombre: string; cierra_orden: boolean; activo: boolean }[]> {
    return this.m.query('SELECT id, nombre, cierra_orden, activo FROM etapas_orden ORDER BY posicion, nombre, id');
  }

  async ficha(sesion: Sesion, id: string): Promise<FichaOrden> {
    const parametros: unknown[] = [id];
    const visibles = this.visibles(sesion, parametros);
    const [o] = await this.m.query(
      `SELECT o.id, o.numero, o.creado_en, uc.nombre_completo AS creado_por, ${COLUMNAS_GRADUACION},
              o.laboratorio, o.montura, o.indicaciones, to_char(o.fecha_prometida, 'YYYY-MM-DD') AS fecha_prometida,
              v.id AS venta_id, v.numero AS venta_numero, v.estado AS venta_estado, v.total::float8 AS total, ${PAGADO}::float8 AS pagado,
              v.creado_en AS venta_creado_en, uv.nombre_completo AS vendedor,
              s.id AS sucursal_id, s.nombre AS sucursal,
              pa.id AS paciente_id, pa.nombres || ' ' || pa.apellidos AS paciente, pa.ci, pa.celular,
              me.id AS medida_id, me.origen AS medida_origen, me.fecha AS medida_fecha,
              e.id AS etapa_id, e.nombre AS etapa, e.cierra_orden, o.etapa_actualizada_en
         FROM ordenes_trabajo o
         JOIN ventas v ON v.organizacion_id = o.organizacion_id AND v.id = o.venta_id
         JOIN usuarios uv ON uv.organizacion_id = v.organizacion_id AND uv.id = v.vendedor_id
         JOIN usuarios uc ON uc.organizacion_id = o.organizacion_id AND uc.id = o.creado_por
         JOIN sucursales s ON s.organizacion_id = o.organizacion_id AND s.id = o.sucursal_id
         LEFT JOIN pacientes pa ON pa.organizacion_id = o.organizacion_id AND pa.id = o.paciente_id
         LEFT JOIN medidas me ON me.organizacion_id = o.organizacion_id AND me.id = o.medida_id
         LEFT JOIN etapas_orden e ON e.organizacion_id = o.organizacion_id AND e.id = o.etapa_actual_id
        WHERE o.id = $1${visibles ? ` AND ${visibles}` : ''}`,
      parametros,
    );
    if (!o) throw new NotFoundException('Orden no encontrada');
    const lineas: { tipo: string; ojo: 'OD' | 'OI' | null; descripcion: string; cantidad: number; subtotal: number; codigo: string | null; material: string | null; tipo_lente: string | null; tratamiento: string | null }[] =
      await this.m.query(
        `SELECT l.tipo, l.ojo, l.descripcion, l.cantidad, l.subtotal::float8 AS subtotal, mc.codigo, mc.nombre AS material,
                tl.nombre AS tipo_lente, tr.nombre AS tratamiento
           FROM venta_lineas l
           LEFT JOIN materiales_cristal mc ON mc.organizacion_id = l.organizacion_id AND mc.id = l.material_id
           LEFT JOIN clasificaciones_cristal tl ON tl.organizacion_id = mc.organizacion_id AND tl.id = mc.tipo_lente_id
           LEFT JOIN clasificaciones_cristal tr ON tr.organizacion_id = mc.organizacion_id AND tr.id = mc.tratamiento_id
          WHERE l.venta_id = $1 ORDER BY l.orden`,
        [o.venta_id],
      );
    const historial = await this.m.query(
      `SELECT h.id, e.nombre AS etapa, u.nombre_completo AS usuario, h.nota, h.creado_en
         FROM orden_etapas_historial h
         JOIN etapas_orden e ON e.organizacion_id = h.organizacion_id AND e.id = h.etapa_id
         JOIN usuarios u ON u.organizacion_id = h.organizacion_id AND u.id = h.usuario_id
        WHERE h.orden_id = $1 ORDER BY h.creado_en, h.id`,
      [id],
    );
    const centavos = (x: number) => Math.round(x * 100);
    return {
      id: o.id,
      numero: o.numero,
      creado_en: o.creado_en,
      creado_por: o.creado_por,
      esfera_od: o.esfera_od,
      cilindro_od: o.cilindro_od,
      eje_od: o.eje_od,
      add_od: o.add_od,
      dip_od: o.dip_od,
      esfera_oi: o.esfera_oi,
      cilindro_oi: o.cilindro_oi,
      eje_oi: o.eje_oi,
      add_oi: o.add_oi,
      dip_oi: o.dip_oi,
      dip_total: o.dip_total,
      venta: {
        id: o.venta_id,
        numero: o.venta_numero,
        estado: o.venta_estado,
        total: o.total,
        pagado: o.pagado,
        saldo: o.venta_estado === 'anulada' ? 0 : (centavos(o.total) - centavos(o.pagado)) / 100,
        creado_en: o.venta_creado_en,
        vendedor: o.vendedor,
      },
      sucursal: { id: o.sucursal_id, nombre: o.sucursal },
      paciente: o.paciente_id ? { id: o.paciente_id, nombre: o.paciente, ci: o.ci, celular: o.celular } : null,
      medida: o.medida_id ? { id: o.medida_id, origen: o.medida_origen, fecha: o.medida_fecha } : null,
      laboratorio: o.laboratorio,
      montura: o.montura,
      indicaciones: o.indicaciones,
      fecha_prometida: o.fecha_prometida,
      etapa: o.etapa_id ? { id: o.etapa_id, nombre: o.etapa, cierra_orden: o.cierra_orden, desde: o.etapa_actualizada_en } : null,
      cristales: lineas
        .filter((l) => l.tipo === 'cristal')
        .map((l) => ({ ojo: l.ojo!, material: l.material!, codigo: l.codigo!, tipo_lente: l.tipo_lente, tratamiento: l.tratamiento, precio: l.subtotal })),
      otros: lineas.filter((l) => l.tipo !== 'cristal').map((l) => ({ descripcion: l.descripcion, cantidad: l.cantidad, subtotal: l.subtotal })),
      historial,
    };
  }

  // -------------------------------------------------------------------------
  // Cambios
  // -------------------------------------------------------------------------

  /** Datos del laboratorio (la graduación no se edita, B4). */
  async editar(sesion: Sesion, id: string, datos: DatosLaboratorioDto): Promise<FichaOrden> {
    const antes = await this.ficha(sesion, id);
    if (antes.venta.estado === 'anulada') throw this.anulada();
    const despues = {
      laboratorio: datos.laboratorio ?? null,
      montura: datos.montura ?? null,
      indicaciones: datos.indicaciones ?? null,
      fecha_prometida: datos.fechaPrometida ?? null,
    };
    const cambios: Record<string, { antes: unknown; despues: unknown }> = {};
    for (const clave of Object.keys(despues) as (keyof typeof despues)[]) {
      if (antes[clave] !== despues[clave]) cambios[clave] = { antes: antes[clave], despues: despues[clave] };
    }
    if (!Object.keys(cambios).length) return antes;
    await this.conErroresDeOrden(() =>
      this.m.query('UPDATE ordenes_trabajo SET laboratorio = $2, montura = $3, indicaciones = $4, fecha_prometida = $5 WHERE id = $1', [
        id,
        despues.laboratorio,
        despues.montura,
        despues.indicaciones,
        despues.fecha_prometida,
      ]),
    );
    await registrarAuditoria(this.m, sesion, 'editar', 'orden', id, { numero: antes.numero, cambios });
    return this.ficha(sesion, id);
  }

  /** Pasa la orden a cualquier etapa activa (B2: sin reglas de transición). Queda en el historial. */
  async cambiarEtapa(sesion: Sesion, id: string, datos: CambiarEtapaDto): Promise<FichaOrden> {
    const orden = await this.ficha(sesion, id);
    if (orden.venta.estado === 'anulada') throw this.anulada();
    const [etapa]: { nombre: string; activo: boolean }[] = await this.m.query('SELECT nombre, activo FROM etapas_orden WHERE id = $1', [datos.etapaId]);
    if (!etapa || !etapa.activo) throw errorDeCampo('etapaId', 'Elige una etapa activa');
    if (orden.etapa?.id === datos.etapaId) throw errorDeCampo('etapaId', `La orden ya está en «${etapa.nombre}»`);
    await this.conErroresDeOrden(() =>
      this.m.query('INSERT INTO orden_etapas_historial (organizacion_id, orden_id, etapa_id, usuario_id, nota) VALUES ($1, $2, $3, $4, $5)', [
        sesion.organizacionId,
        id,
        datos.etapaId,
        sesion.usuarioId,
        datos.nota ?? null,
      ]),
    );
    await registrarAuditoria(this.m, sesion, 'cambiar_etapa', 'orden', id, {
      numero: orden.numero,
      antes: orden.etapa?.nombre ?? null,
      despues: etapa.nombre,
    });
    return this.ficha(sesion, id);
  }

  private anulada() {
    return new ConflictException({ statusCode: 409, error: 'Conflicto', message: 'La venta de esta orden está anulada: la orden ya no cambia' });
  }

  private async conErroresDeOrden<T>(trabajo: () => Promise<T>): Promise<T> {
    try {
      return await trabajo();
    } catch (e) {
      const { codigo } = errorPostgres(e);
      if (codigo === 'NX003') throw this.anulada();
      if (codigo === 'NX006') throw errorDeCampo('etapaId', 'Elige una etapa activa');
      throw e;
    }
  }

  // -------------------------------------------------------------------------
  // Pestaña "Órdenes y pagos" del paciente (P3)
  // -------------------------------------------------------------------------

  async delPaciente(sesion: Sesion, pacienteId: string): Promise<OrdenPagoPaciente[]> {
    const [paciente] = await this.m.query('SELECT id FROM pacientes WHERE id = $1', [pacienteId]);
    if (!paciente) throw new NotFoundException('Paciente no encontrado');
    const parametros: unknown[] = [pacienteId];
    const visibles = this.visibles(sesion, parametros, 'v.sucursal_id');
    const filas = await this.m.query(
      `SELECT v.id AS venta_id, v.numero AS venta_numero, v.creado_en AS fecha, v.estado, s.nombre AS sucursal,
              v.total::float8 AS total, ${PAGADO}::float8 AS pagado,
              o.id AS orden_id, o.numero AS orden_numero, e.nombre AS etapa, coalesce(e.cierra_orden, false) AS cierra_orden,
              ${COLUMNAS_GRADUACION},
              (SELECT coalesce(array_agg(DISTINCT tl.nombre) FILTER (WHERE tl.nombre IS NOT NULL), '{}')
                 FROM venta_lineas l
                 JOIN materiales_cristal mc ON mc.organizacion_id = l.organizacion_id AND mc.id = l.material_id
                 LEFT JOIN clasificaciones_cristal tl ON tl.organizacion_id = mc.organizacion_id AND tl.id = mc.tipo_lente_id
                WHERE l.venta_id = v.id) AS tipos_lente,
              (SELECT coalesce(array_agg(DISTINCT mc.codigo || ' · ' || mc.nombre), '{}')
                 FROM venta_lineas l
                 JOIN materiales_cristal mc ON mc.organizacion_id = l.organizacion_id AND mc.id = l.material_id
                WHERE l.venta_id = v.id) AS materiales,
              (SELECT coalesce(array_agg(l.descripcion ORDER BY l.orden), '{}')
                 FROM venta_lineas l WHERE l.venta_id = v.id AND l.tipo <> 'cristal') AS otros
         FROM ventas v
         JOIN sucursales s ON s.organizacion_id = v.organizacion_id AND s.id = v.sucursal_id
         LEFT JOIN ordenes_trabajo o ON o.organizacion_id = v.organizacion_id AND o.venta_id = v.id
         LEFT JOIN etapas_orden e ON e.organizacion_id = o.organizacion_id AND e.id = o.etapa_actual_id
        WHERE v.paciente_id = $1${visibles ? ` AND ${visibles}` : ''}
        ORDER BY v.creado_en DESC, v.id`,
      parametros,
    );
    await registrarAuditoria(this.m, sesion, 'ver_ordenes_pagos', 'paciente', pacienteId, { ventas: filas.length });
    return filas.map(
      (f: Record<string, unknown> & Graduacion & { total: number; pagado: number }): OrdenPagoPaciente => ({
        venta_id: f.venta_id as string,
        venta_numero: f.venta_numero as string,
        fecha: f.fecha as string,
        estado: f.estado as 'vigente' | 'anulada',
        sucursal: f.sucursal as string,
        total: f.total,
        pagado: f.pagado,
        saldo: f.estado === 'anulada' ? 0 : (Math.round(f.total * 100) - Math.round(f.pagado * 100)) / 100,
        orden: f.orden_id ? { id: f.orden_id as string, numero: f.orden_numero as string, etapa: (f.etapa as string) ?? null, cierra_orden: f.cierra_orden as boolean } : null,
        tipos_lente: f.tipos_lente as string[],
        materiales: f.materiales as string[],
        graduacion: f.orden_id
          ? {
              esfera_od: f.esfera_od,
              cilindro_od: f.cilindro_od,
              eje_od: f.eje_od,
              add_od: f.add_od,
              dip_od: f.dip_od,
              esfera_oi: f.esfera_oi,
              cilindro_oi: f.cilindro_oi,
              eje_oi: f.eje_oi,
              add_oi: f.add_oi,
              dip_oi: f.dip_oi,
              dip_total: f.dip_total,
            }
          : null,
        otros: f.otros as string[],
      }),
    );
  }
}
