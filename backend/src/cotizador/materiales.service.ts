import { Injectable, NotFoundException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { Sesion } from '../auth/sesion';
import { registrarAuditoria } from '../comun/auditoria';
import { conflictoDeCampo, conUnicidad, errorDeCampo, errorPostgres } from '../comun/errores';
import { condicionEstado } from '../comun/estado.dto';
import { paginar, patronContiene, type Pagina } from '../comun/paginacion';
import { BaseDatosService } from '../contexto/base-datos.service';
import { hoyEnZona } from '../pacientes/pacientes.service';
import {
  NOMBRE_CLASIFICACION,
  type ClasificacionDto,
  type ConsultaClasificacionesDto,
  type ConsultaMaterialesDto,
  type MaterialDto,
  type NombreClasificacionDto,
  type TarifaDto,
  type TipoClasificacion,
} from './cotizador.dto';

export interface Clasificacion {
  id: string;
  tipo: TipoClasificacion;
  nombre: string;
  activo: boolean;
  cantidad_materiales: number;
}

export interface MaterialListado {
  id: string;
  codigo: string;
  nombre: string;
  tipo_lente_id: string | null;
  tipo_lente: string | null;
  tratamiento_id: string | null;
  tratamiento: string | null;
  activo: boolean;
  /** Tarifas activas y vigentes hoy. */
  tarifas_vigentes: number;
}

export interface Tarifa {
  id: string;
  esfera_desde: number;
  esfera_hasta: number;
  cilindro_desde: number;
  cilindro_hasta: number;
  precio: number;
  vigente_desde: string;
  vigente_hasta: string | null;
  activo: boolean;
  /** Activa y vigente hoy. */
  vigente: boolean;
}

export interface FichaMaterial extends MaterialListado {
  tarifas: Tarifa[];
}

const SELECT_TARIFA = `t.id, t.esfera_desde::float8 AS esfera_desde, t.esfera_hasta::float8 AS esfera_hasta,
  t.cilindro_desde::float8 AS cilindro_desde, t.cilindro_hasta::float8 AS cilindro_hasta, t.precio::float8 AS precio,
  to_char(t.vigente_desde, 'YYYY-MM-DD') AS vigente_desde, to_char(t.vigente_hasta, 'YYYY-MM-DD') AS vigente_hasta, t.activo`;

/** Texto "−2.00 a +2.00" para los mensajes. */
export const rango = (desde: number, hasta: number) => `${firmado(desde)} a ${firmado(hasta)}`;
const firmado = (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(2)}`;
export const numero = (t: string) => Number(t.replace(',', '.'));

/**
 * Materiales de cristal, sus tarifas por rangos y las clasificaciones (H7).
 * Permiso cotizador.administrar_tarifas para escribir. No toca el inventario (Q9).
 * Nada se borra: materiales, tarifas y clasificaciones se desactivan.
 */
@Injectable()
export class MaterialesService {
  constructor(private readonly baseDatos: BaseDatosService) {}

  private get m(): EntityManager {
    return this.baseDatos.manager();
  }

  // -------------------------------------------------------------------------
  // Clasificaciones
  // -------------------------------------------------------------------------

  listarClasificaciones(consulta: ConsultaClasificacionesDto): Promise<Pagina<Clasificacion>> {
    const condiciones: string[] = [];
    const parametros: unknown[] = [];
    const estado = condicionEstado('c.activo', consulta.estado);
    if (estado) condiciones.push(estado);
    if (consulta.tipo) {
      parametros.push(consulta.tipo);
      condiciones.push(`c.tipo = $${parametros.length}`);
    }
    if (consulta.busqueda) {
      parametros.push(patronContiene(consulta.busqueda));
      condiciones.push(`sin_tildes(c.nombre) LIKE sin_tildes($${parametros.length})`);
    }
    return paginar<Clasificacion>(this.m, consulta, {
      select: `c.id, c.tipo, c.nombre, c.activo,
               (SELECT count(*)::int FROM materiales_cristal mc WHERE mc.tipo_lente_id = c.id OR mc.tratamiento_id = c.id) AS cantidad_materiales`,
      desde: 'clasificaciones_cristal c',
      condiciones,
      parametros,
      columnasOrden: { nombre: 'c.nombre', tipo: 'c.tipo' },
      ordenPorDefecto: { columna: 'nombre', direccion: 'asc' },
      desempate: 'c.id',
    });
  }

  /** Clasificaciones activas, para los selectores. */
  async opciones(): Promise<Record<TipoClasificacion, { id: string; nombre: string }[]>> {
    const filas: { id: string; tipo: TipoClasificacion; nombre: string }[] = await this.m.query(
      'SELECT id, tipo, nombre FROM clasificaciones_cristal WHERE activo ORDER BY nombre',
    );
    return {
      tipo_lente: filas.filter((f) => f.tipo === 'tipo_lente').map(({ id, nombre }) => ({ id, nombre })),
      tratamiento: filas.filter((f) => f.tipo === 'tratamiento').map(({ id, nombre }) => ({ id, nombre })),
    };
  }

  async crearClasificacion(sesion: Sesion, datos: ClasificacionDto): Promise<Clasificacion> {
    const [{ id }]: { id: string }[] = await this.unicaClasificacion(() =>
      this.m.query('INSERT INTO clasificaciones_cristal (organizacion_id, tipo, nombre) VALUES ($1, $2, $3) RETURNING id', [
        sesion.organizacionId,
        datos.tipo,
        datos.nombre,
      ]),
    );
    await registrarAuditoria(this.m, sesion, 'crear', 'clasificacion_cristal', id, { tipo: datos.tipo, nombre: datos.nombre });
    return this.clasificacion(id);
  }

  async editarClasificacion(sesion: Sesion, id: string, datos: NombreClasificacionDto): Promise<Clasificacion> {
    const antes = await this.clasificacion(id, true);
    if (antes.nombre !== datos.nombre) {
      await this.unicaClasificacion(() =>
        this.m.query('UPDATE clasificaciones_cristal SET nombre = $2, actualizado_en = now() WHERE id = $1', [id, datos.nombre]),
      );
      await registrarAuditoria(this.m, sesion, 'editar', 'clasificacion_cristal', id, {
        tipo: antes.tipo,
        cambios: { nombre: { antes: antes.nombre, despues: datos.nombre } },
      });
    }
    return this.clasificacion(id);
  }

  async estadoClasificacion(sesion: Sesion, id: string, activo: boolean): Promise<Clasificacion> {
    const actual = await this.clasificacion(id, true);
    if (actual.activo !== activo) {
      await this.m.query('UPDATE clasificaciones_cristal SET activo = $2, actualizado_en = now() WHERE id = $1', [id, activo]);
      await registrarAuditoria(this.m, sesion, activo ? 'reactivar' : 'desactivar', 'clasificacion_cristal', id, { tipo: actual.tipo });
    }
    return this.clasificacion(id);
  }

  private async clasificacion(id: string, bloquear = false): Promise<Clasificacion> {
    const [fila]: Clasificacion[] = await this.m.query(
      `SELECT c.id, c.tipo, c.nombre, c.activo,
              (SELECT count(*)::int FROM materiales_cristal mc WHERE mc.tipo_lente_id = c.id OR mc.tratamiento_id = c.id) AS cantidad_materiales
         FROM clasificaciones_cristal c WHERE c.id = $1 ${bloquear ? 'FOR UPDATE OF c' : ''}`,
      [id],
    );
    if (!fila) throw new NotFoundException('Clasificación no encontrada');
    return fila;
  }

  private unicaClasificacion<T>(trabajo: () => Promise<T>) {
    return conUnicidad(trabajo, { uq_clasificaciones_cristal_nombre: { campo: 'nombre', mensaje: 'Esa clasificación ya existe' } });
  }

  // -------------------------------------------------------------------------
  // Materiales
  // -------------------------------------------------------------------------

  /**
   * Búsqueda en el servidor (Q2: 3.000–4.000 materiales). Si el texto es solo dígitos, busca por
   * el INICIO del código (índice text_pattern_ops) o por el nombre; si no, cada palabra en el nombre
   * sin tildes (índice trigram).
   */
  listar(consulta: ConsultaMaterialesDto, soloActivos = false): Promise<Pagina<MaterialListado>> {
    const condiciones: string[] = [];
    const parametros: unknown[] = [];
    const estado = condicionEstado('mc.activo', soloActivos ? 'activos' : consulta.estado);
    if (estado) condiciones.push(estado);
    const filtro = (valor: unknown, sql: (n: number) => string) => {
      if (valor === undefined || valor === null || valor === '') return;
      parametros.push(valor);
      condiciones.push(sql(parametros.length));
    };
    filtro(consulta.tipoLenteId, (n) => `mc.tipo_lente_id = $${n}`);
    filtro(consulta.tratamientoId, (n) => `mc.tratamiento_id = $${n}`);
    if (consulta.sinTarifas) condiciones.push(`NOT EXISTS (SELECT 1 FROM tarifas_cristal t WHERE t.material_id = mc.id AND ${VIGENTE_HOY('t')})`);
    const busqueda = (consulta.busqueda ?? '').trim();
    if (/^\d+$/.test(busqueda)) {
      parametros.push(`${busqueda}%`, patronContiene(busqueda));
      condiciones.push(`(mc.codigo LIKE $${parametros.length - 1} OR sin_tildes(mc.nombre) LIKE $${parametros.length})`);
    } else {
      for (const palabra of busqueda.split(/\s+/).filter(Boolean).slice(0, 5)) {
        parametros.push(patronContiene(palabra));
        condiciones.push(`sin_tildes(mc.nombre) LIKE sin_tildes($${parametros.length})`);
      }
    }
    return paginar<MaterialListado>(this.m, consulta, {
      select: `${SELECT_MATERIAL},
               (SELECT count(*)::int FROM tarifas_cristal t WHERE t.material_id = mc.id AND ${VIGENTE_HOY('t')}) AS tarifas_vigentes`,
      desde: DESDE_MATERIAL,
      condiciones,
      parametros,
      columnasOrden: { codigo: "lpad(mc.codigo, 10, '0')", nombre: 'mc.nombre' },
      ordenPorDefecto: { columna: 'codigo', direccion: 'asc' },
      desempate: 'mc.id',
    });
  }

  async ficha(id: string): Promise<FichaMaterial> {
    const material = await this.material(id);
    const tarifas: Tarifa[] = await this.m.query(
      `SELECT ${SELECT_TARIFA}, (${VIGENTE_HOY('t')}) AS vigente
         FROM tarifas_cristal t WHERE t.material_id = $1
        ORDER BY t.activo DESC, t.esfera_desde, t.cilindro_desde, t.vigente_desde`,
      [id],
    );
    return { ...material, tarifas };
  }

  async crear(sesion: Sesion, datos: MaterialDto): Promise<FichaMaterial> {
    await this.validarClasificaciones(datos);
    const [{ id }]: { id: string }[] = await this.unicoCodigo(() =>
      this.m.query(
        `INSERT INTO materiales_cristal (organizacion_id, codigo, nombre, tipo_lente_id, tratamiento_id, creado_por)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [sesion.organizacionId, datos.codigo, datos.nombre, datos.tipoLenteId ?? null, datos.tratamientoId ?? null, sesion.usuarioId],
      ),
    );
    await registrarAuditoria(this.m, sesion, 'crear', 'material_cristal', id, { codigo: datos.codigo, nombre: datos.nombre });
    return this.ficha(id);
  }

  async editar(sesion: Sesion, id: string, datos: MaterialDto): Promise<FichaMaterial> {
    const antes = await this.material(id, true);
    await this.validarClasificaciones(datos, antes);
    const despues = { codigo: datos.codigo, nombre: datos.nombre, tipo_lente_id: datos.tipoLenteId ?? null, tratamiento_id: datos.tratamientoId ?? null };
    const cambios = Object.fromEntries(
      (Object.keys(despues) as (keyof typeof despues)[])
        .filter((k) => antes[k] !== despues[k])
        .map((k) => [k, { antes: antes[k], despues: despues[k] }]),
    );
    if (Object.keys(cambios).length) {
      await this.unicoCodigo(() =>
        this.m.query(
          `UPDATE materiales_cristal SET codigo = $2, nombre = $3, tipo_lente_id = $4, tratamiento_id = $5, actualizado_en = now() WHERE id = $1`,
          [id, despues.codigo, despues.nombre, despues.tipo_lente_id, despues.tratamiento_id],
        ),
      );
      await registrarAuditoria(this.m, sesion, 'editar', 'material_cristal', id, { cambios });
    }
    return this.ficha(id);
  }

  async estado(sesion: Sesion, id: string, activo: boolean): Promise<FichaMaterial> {
    const actual = await this.material(id, true);
    if (actual.activo !== activo) {
      await this.m.query('UPDATE materiales_cristal SET activo = $2, actualizado_en = now() WHERE id = $1', [id, activo]);
      await registrarAuditoria(this.m, sesion, activo ? 'reactivar' : 'desactivar', 'material_cristal', id, { codigo: actual.codigo });
    }
    return this.ficha(id);
  }

  async material(id: string, bloquear = false): Promise<MaterialListado> {
    const [fila]: MaterialListado[] = await this.m.query(
      `SELECT ${SELECT_MATERIAL},
              (SELECT count(*)::int FROM tarifas_cristal t WHERE t.material_id = mc.id AND ${VIGENTE_HOY('t')}) AS tarifas_vigentes
         FROM ${DESDE_MATERIAL} WHERE mc.id = $1 ${bloquear ? 'FOR UPDATE OF mc' : ''}`,
      [id],
    );
    if (!fila) throw new NotFoundException('Material no encontrado');
    return fila;
  }

  /** Una clasificación nueva debe existir, ser del tipo correcto y estar activa (la que ya tenía se puede conservar). */
  private async validarClasificaciones(datos: MaterialDto, antes?: MaterialListado) {
    for (const [campo, tipo, id, previo] of [
      ['tipoLenteId', 'tipo_lente', datos.tipoLenteId, antes?.tipo_lente_id],
      ['tratamientoId', 'tratamiento', datos.tratamientoId, antes?.tratamiento_id],
    ] as const) {
      if (!id || id === previo) continue;
      const [c]: { tipo: TipoClasificacion; activo: boolean }[] = await this.m.query('SELECT tipo, activo FROM clasificaciones_cristal WHERE id = $1', [id]);
      if (!c || c.tipo !== tipo) throw errorDeCampo(campo, `${NOMBRE_CLASIFICACION[tipo]} no válido`);
      if (!c.activo) throw errorDeCampo(campo, `${NOMBRE_CLASIFICACION[tipo]} está desactivado`);
    }
  }

  private unicoCodigo<T>(trabajo: () => Promise<T>) {
    return conUnicidad(trabajo, { uq_materiales_cristal_codigo: { campo: 'codigo', mensaje: 'Ya existe un material con ese código' } });
  }

  // -------------------------------------------------------------------------
  // Tarifas
  // -------------------------------------------------------------------------

  async crearTarifa(sesion: Sesion, materialId: string, datos: TarifaDto): Promise<FichaMaterial> {
    await this.material(materialId, true);
    const t = this.valoresTarifa(datos);
    await this.sinSolape(materialId, t, null);
    const [{ id }]: { id: string }[] = await this.traducirSolape(() =>
      this.m.query(
        `INSERT INTO tarifas_cristal (organizacion_id, material_id, esfera_desde, esfera_hasta, cilindro_desde, cilindro_hasta, precio, vigente_desde, vigente_hasta)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
        [sesion.organizacionId, materialId, t.esferaDesde, t.esferaHasta, t.cilindroDesde, t.cilindroHasta, t.precio, t.vigenteDesde, t.vigenteHasta],
      ),
    );
    await registrarAuditoria(this.m, sesion, 'crear', 'tarifa_cristal', id, { material_id: materialId, ...t });
    return this.ficha(materialId);
  }

  async editarTarifa(sesion: Sesion, materialId: string, id: string, datos: TarifaDto): Promise<FichaMaterial> {
    const antes = await this.tarifa(materialId, id);
    const t = this.valoresTarifa(datos);
    if (antes.activo) await this.sinSolape(materialId, t, id);
    await this.traducirSolape(() =>
      this.m.query(
        `UPDATE tarifas_cristal SET esfera_desde = $2, esfera_hasta = $3, cilindro_desde = $4, cilindro_hasta = $5, precio = $6,
                vigente_desde = $7, vigente_hasta = $8, actualizado_en = now() WHERE id = $1`,
        [id, t.esferaDesde, t.esferaHasta, t.cilindroDesde, t.cilindroHasta, t.precio, t.vigenteDesde, t.vigenteHasta],
      ),
    );
    await registrarAuditoria(this.m, sesion, 'editar', 'tarifa_cristal', id, {
      material_id: materialId,
      antes: {
        esferaDesde: antes.esfera_desde,
        esferaHasta: antes.esfera_hasta,
        cilindroDesde: antes.cilindro_desde,
        cilindroHasta: antes.cilindro_hasta,
        precio: antes.precio,
        vigenteDesde: antes.vigente_desde,
        vigenteHasta: antes.vigente_hasta,
      },
      despues: t,
    });
    return this.ficha(materialId);
  }

  async estadoTarifa(sesion: Sesion, materialId: string, id: string, activo: boolean): Promise<FichaMaterial> {
    const actual = await this.tarifa(materialId, id);
    if (actual.activo !== activo) {
      if (activo) {
        await this.sinSolape(
          materialId,
          {
            esferaDesde: actual.esfera_desde,
            esferaHasta: actual.esfera_hasta,
            cilindroDesde: actual.cilindro_desde,
            cilindroHasta: actual.cilindro_hasta,
            precio: actual.precio,
            vigenteDesde: actual.vigente_desde,
            vigenteHasta: actual.vigente_hasta,
          },
          id,
        );
      }
      await this.traducirSolape(() =>
        this.m.query('UPDATE tarifas_cristal SET activo = $2, actualizado_en = now() WHERE id = $1', [id, activo]),
      );
      await registrarAuditoria(this.m, sesion, activo ? 'reactivar' : 'desactivar', 'tarifa_cristal', id, { material_id: materialId });
    }
    return this.ficha(materialId);
  }

  private async tarifa(materialId: string, id: string): Promise<Tarifa> {
    const [fila]: Tarifa[] = await this.m.query(
      `SELECT ${SELECT_TARIFA}, (${VIGENTE_HOY('t')}) AS vigente FROM tarifas_cristal t WHERE t.id = $1 AND t.material_id = $2 FOR UPDATE OF t`,
      [id, materialId],
    );
    if (!fila) throw new NotFoundException('Tarifa no encontrada');
    return fila;
  }

  private valoresTarifa(datos: TarifaDto) {
    const t = {
      esferaDesde: numero(datos.esferaDesde),
      esferaHasta: numero(datos.esferaHasta),
      cilindroDesde: numero(datos.cilindroDesde),
      cilindroHasta: numero(datos.cilindroHasta),
      precio: numero(datos.precio),
      vigenteDesde: datos.vigenteDesde ?? hoyEnZona(),
      vigenteHasta: datos.vigenteHasta ?? null,
    };
    if (t.esferaDesde > t.esferaHasta) throw errorDeCampo('esferaHasta', 'La esfera "hasta" no puede ser menor que "desde"');
    if (t.cilindroDesde > t.cilindroHasta) throw errorDeCampo('cilindroHasta', 'El cilindro "hasta" no puede ser menor que "desde"');
    if (t.vigenteHasta && t.vigenteHasta < t.vigenteDesde) throw errorDeCampo('vigenteHasta', 'La vigencia "hasta" no puede ser anterior a "desde"');
    for (const [campo, fecha] of [
      ['vigenteDesde', t.vigenteDesde],
      ['vigenteHasta', t.vigenteHasta],
    ] as const) {
      if (fecha && Number.isNaN(Date.parse(`${fecha}T00:00:00Z`))) throw errorDeCampo(campo, 'La fecha no es válida');
    }
    return t;
  }

  /** Comprueba antes de guardar, para decir CON QUÉ rango choca (la restricción de la base es la red de seguridad). */
  private async sinSolape(materialId: string, t: ReturnType<MaterialesService['valoresTarifa']>, excluir: string | null) {
    const [choque]: Tarifa[] = await this.m.query(
      `SELECT ${SELECT_TARIFA}, true AS vigente FROM tarifas_cristal t
        WHERE t.material_id = $1 AND t.activo AND ($8::uuid IS NULL OR t.id <> $8)
          AND numrange(t.esfera_desde, t.esfera_hasta, '[]') && numrange($2, $3, '[]')
          AND numrange(t.cilindro_desde, t.cilindro_hasta, '[]') && numrange($4, $5, '[]')
          AND daterange(t.vigente_desde, t.vigente_hasta, '[]') && daterange($6::date, $7::date, '[]')
        LIMIT 1`,
      [materialId, t.esferaDesde, t.esferaHasta, t.cilindroDesde, t.cilindroHasta, t.vigenteDesde, t.vigenteHasta, excluir],
    );
    if (choque) {
      throw conflictoDeCampo(
        'esferaDesde',
        `Se solapa con la tarifa de esfera ${rango(choque.esfera_desde, choque.esfera_hasta)} y cilindro ${rango(choque.cilindro_desde, choque.cilindro_hasta)}` +
          ` (Bs ${choque.precio.toFixed(2)}, vigente desde ${choque.vigente_desde}${choque.vigente_hasta ? ` hasta ${choque.vigente_hasta}` : ''}).` +
          ' Los rangos incluyen sus bordes: ajusta los límites o desactiva la otra tarifa.',
      );
    }
  }

  private async traducirSolape<T>(trabajo: () => Promise<T>): Promise<T> {
    try {
      return await trabajo();
    } catch (e) {
      if (errorPostgres(e).codigo === '23P01') throw conflictoDeCampo('esferaDesde', 'La tarifa se solapa con otra tarifa activa del mismo material');
      throw e;
    }
  }
}

/** Tarifa activa y vigente hoy (fecha de La Paz). Sin parámetros del cliente. */
export const VIGENTE_HOY = (t: string) =>
  `${t}.activo AND ${t}.vigente_desde <= DATE '${hoyEnZona()}' AND (${t}.vigente_hasta IS NULL OR ${t}.vigente_hasta >= DATE '${hoyEnZona()}')`;

const SELECT_MATERIAL = `mc.id, mc.codigo, mc.nombre, mc.tipo_lente_id, tl.nombre AS tipo_lente, mc.tratamiento_id, tr.nombre AS tratamiento, mc.activo`;
const DESDE_MATERIAL = `materiales_cristal mc
  LEFT JOIN clasificaciones_cristal tl ON tl.id = mc.tipo_lente_id
  LEFT JOIN clasificaciones_cristal tr ON tr.id = mc.tratamiento_id`;
