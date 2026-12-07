import { Injectable, NotFoundException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { Sesion } from '../auth/sesion';
import { registrarAuditoria } from '../comun/auditoria';
import { conUnicidad, errorDeCampo } from '../comun/errores';
import { condicionEstado } from '../comun/estado.dto';
import { Pagina, paginar, patronContiene } from '../comun/paginacion';
import { BaseDatosService } from '../contexto/base-datos.service';
import { hoyEnZona } from '../pacientes/pacientes.service';
import { ConsultaSucursalesDto, SucursalDto, TipoSucursal } from './administracion.dto';

export interface SucursalListado {
  id: string;
  nombre: string;
  tipo: TipoSucursal;
  direccion: string | null;
  telefono: string | null;
  fecha_inicio: string | null;
  fecha_fin: string | null;
  activo: boolean;
  /** Activa y sin fecha de fin pasada (hora de la óptica): se puede elegir como sucursal activa (D16). */
  vigente: boolean;
  cantidad_usuarios: number;
}

const UNICIDAD = { uq_sucursales_org_nombre: { campo: 'nombre', mensaje: 'Ya existe una sucursal o campaña con ese nombre' } };

/** Columnas en el formato de la API (camelCase en el DTO → columna). */
const CAMPOS: Record<keyof SucursalDto, string> = {
  nombre: 'nombre',
  tipo: 'tipo',
  direccion: 'direccion',
  telefono: 'telefono',
  fechaInicio: 'fecha_inicio',
  fechaFin: 'fecha_fin',
};

/**
 * Columnas del listado y la ficha. `hoy` (AAAA-MM-DD en ZONA_HORARIA) lo genera el servidor, nunca el cliente;
 * va como literal porque paginar() también ejecuta el conteo, que no usa esta columna.
 */
const select = (hoy: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(hoy)) throw new Error('Fecha de hoy inválida');
  return `s.id, s.nombre, s.tipo, s.direccion, s.telefono,
  to_char(s.fecha_inicio, 'YYYY-MM-DD') AS fecha_inicio, to_char(s.fecha_fin, 'YYYY-MM-DD') AS fecha_fin, s.activo,
  (s.activo AND (s.fecha_fin IS NULL OR s.fecha_fin >= DATE '${hoy}')) AS vigente,
  (SELECT count(*)::int FROM usuario_sucursales us JOIN usuarios u ON u.organizacion_id = us.organizacion_id AND u.id = us.usuario_id
    WHERE us.sucursal_id = s.id AND u.activo) AS cantidad_usuarios`;
};

/** true si el texto AAAA-MM-DD es una fecha real (no 2026-02-31). */
export function fechaReal(texto: string): boolean {
  const [a, m, d] = texto.split('-').map(Number);
  const f = new Date(Date.UTC(a, m - 1, d));
  return f.getUTCFullYear() === a && f.getUTCMonth() === m - 1 && f.getUTCDate() === d && a >= 2000 && a <= 2100;
}

/**
 * Sucursales y campañas (D5: una campaña es una sucursal con tipo 'campana' y fechas opcionales).
 * Leer: sucursales.administrar o usuarios.administrar (el formulario de usuarios las asigna).
 * Escribir: sucursales.administrar. No se borran: se desactivan.
 */
@Injectable()
export class SucursalesService {
  constructor(private readonly baseDatos: BaseDatosService) {}

  private get m(): EntityManager {
    return this.baseDatos.manager();
  }

  listar(consulta: ConsultaSucursalesDto): Promise<Pagina<SucursalListado>> {
    const parametros: unknown[] = [];
    const condiciones: string[] = [];
    if (consulta.busqueda) {
      parametros.push(patronContiene(consulta.busqueda));
      condiciones.push(`sin_tildes(s.nombre || ' ' || coalesce(s.direccion, '')) LIKE sin_tildes($${parametros.length})`);
    }
    if (consulta.tipo) {
      parametros.push(consulta.tipo);
      condiciones.push(`s.tipo = $${parametros.length}::tipo_sucursal`);
    }
    const estado = condicionEstado('s.activo', consulta.estado);
    if (estado) condiciones.push(estado);
    return paginar<SucursalListado>(this.m, consulta, {
      select: select(hoyEnZona()),
      desde: 'sucursales s',
      condiciones,
      parametros,
      columnasOrden: { nombre: 's.nombre', tipo: 's.tipo', fecha_inicio: 's.fecha_inicio', fecha_fin: 's.fecha_fin' },
      ordenPorDefecto: { columna: 'tipo', direccion: 'asc' },
      desempate: 's.nombre, s.id',
    });
  }

  async ficha(id: string): Promise<SucursalListado> {
    const [fila]: SucursalListado[] = await this.m.query(`SELECT ${select(hoyEnZona())} FROM sucursales s WHERE s.id = $1`, [id]);
    if (!fila) throw new NotFoundException('Sucursal no encontrada');
    return fila;
  }

  async crear(sesion: Sesion, datos: SucursalDto): Promise<SucursalListado> {
    const valores = this.normalizar(datos);
    const columnas = Object.keys(valores);
    const [{ id }]: { id: string }[] = await conUnicidad(
      () =>
        this.m.query(
          `INSERT INTO sucursales (organizacion_id, creado_por, ${columnas.join(', ')})
           VALUES ($1, $2, ${columnas.map((c, i) => `$${i + 3}${this.conversion(c)}`).join(', ')})
           RETURNING id`,
          [sesion.organizacionId, sesion.usuarioId, ...Object.values(valores)],
        ),
      UNICIDAD,
    );
    await registrarAuditoria(this.m, sesion, 'crear', 'sucursal', id, { datos: valores });
    return this.ficha(id);
  }

  async editar(sesion: Sesion, id: string, datos: SucursalDto): Promise<SucursalListado> {
    const [actual]: Record<string, string | null>[] = await this.m.query(
      `SELECT nombre, tipo::text AS tipo, direccion, telefono,
              to_char(fecha_inicio, 'YYYY-MM-DD') AS fecha_inicio, to_char(fecha_fin, 'YYYY-MM-DD') AS fecha_fin
         FROM sucursales WHERE id = $1 FOR UPDATE`,
      [id],
    );
    if (!actual) throw new NotFoundException('Sucursal no encontrada');
    const valores = this.normalizar(datos);
    const cambios: Record<string, { antes: string | null; despues: string | null }> = {};
    for (const [columna, valor] of Object.entries(valores)) {
      if ((actual[columna] ?? null) !== valor) cambios[columna] = { antes: actual[columna] ?? null, despues: valor };
    }
    if (Object.keys(cambios).length) {
      const columnas = Object.keys(cambios);
      await conUnicidad(
        () =>
          this.m.query(
            `UPDATE sucursales SET ${columnas.map((c, i) => `${c} = $${i + 2}${this.conversion(c)}`).join(', ')}, actualizado_en = now() WHERE id = $1`,
            [id, ...columnas.map((c) => cambios[c].despues)],
          ),
        UNICIDAD,
      );
      await registrarAuditoria(this.m, sesion, 'editar', 'sucursal', id, { cambios });
    }
    return this.ficha(id);
  }

  async cambiarEstado(sesion: Sesion, id: string, activo: boolean): Promise<SucursalListado> {
    const [actual]: { activo: boolean }[] = await this.m.query('SELECT activo FROM sucursales WHERE id = $1 FOR UPDATE', [id]);
    if (!actual) throw new NotFoundException('Sucursal no encontrada');
    if (actual.activo !== activo) {
      await this.m.query('UPDATE sucursales SET activo = $2, actualizado_en = now() WHERE id = $1', [id, activo]);
      await registrarAuditoria(this.m, sesion, activo ? 'reactivar' : 'desactivar', 'sucursal', id);
    }
    return this.ficha(id);
  }

  /** Valida fechas y deja las de una sucursal vacías (las fechas son solo de campañas). */
  private normalizar(datos: SucursalDto): Record<string, string | null> {
    const esCampana = datos.tipo === 'campana';
    const inicio = esCampana ? (datos.fechaInicio ?? null) : null;
    const fin = esCampana ? (datos.fechaFin ?? null) : null;
    if (inicio && !fechaReal(inicio)) throw errorDeCampo('fechaInicio', 'La fecha de inicio no es una fecha válida');
    if (fin && !fechaReal(fin)) throw errorDeCampo('fechaFin', 'La fecha de fin no es una fecha válida');
    if (inicio && fin && fin < inicio) throw errorDeCampo('fechaFin', 'La fecha de fin no puede ser anterior a la de inicio');
    const valores: Record<string, string | null> = {};
    for (const [clave, columna] of Object.entries(CAMPOS)) valores[columna] = (datos[clave as keyof SucursalDto] as string | null | undefined) ?? null;
    valores.fecha_inicio = inicio;
    valores.fecha_fin = fin;
    return valores;
  }

  private conversion(columna: string): string {
    if (columna === 'tipo') return '::tipo_sucursal';
    if (columna === 'fecha_inicio' || columna === 'fecha_fin') return '::date';
    return '';
  }
}
