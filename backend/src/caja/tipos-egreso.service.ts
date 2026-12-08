import { Injectable, NotFoundException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { Sesion } from '../auth/sesion';
import { registrarAuditoria } from '../comun/auditoria';
import { conUnicidad } from '../comun/errores';
import { condicionEstado, type ConsultaConEstadoDto } from '../comun/estado.dto';
import { paginar, patronContiene, type Pagina } from '../comun/paginacion';
import { BaseDatosService } from '../contexto/base-datos.service';
import type { TipoEgresoDto } from './caja.dto';

export interface TipoEgreso {
  id: string;
  nombre: string;
  activo: boolean;
  cantidad_egresos: number;
}

const NOMBRE_REPETIDO = { uq_tipos_egreso_nombre: { campo: 'nombre', mensaje: 'Ya existe un tipo de egreso con ese nombre' } };

const SELECT_TIPO = `te.id, te.nombre, te.activo,
  (SELECT count(*)::int FROM movimientos_caja mc WHERE mc.tipo_egreso_id = te.id AND mc.anulado_en IS NULL) AS cantidad_egresos`;

/**
 * Catálogo de tipos de egreso de caja (H9). La lista real está pendiente de la dueña: se crea aquí,
 * sin valores en la migración. Nada se borra: un tipo que ya no se usa se desactiva.
 */
@Injectable()
export class TiposEgresoService {
  constructor(private readonly baseDatos: BaseDatosService) {}

  private get m(): EntityManager {
    return this.baseDatos.manager();
  }

  listar(consulta: ConsultaConEstadoDto): Promise<Pagina<TipoEgreso>> {
    const condiciones: string[] = [];
    const parametros: unknown[] = [];
    const estado = condicionEstado('te.activo', consulta.estado);
    if (estado) condiciones.push(estado);
    if (consulta.busqueda) {
      parametros.push(patronContiene(consulta.busqueda));
      condiciones.push(`sin_tildes(te.nombre) LIKE sin_tildes(lower($${parametros.length}))`);
    }
    return paginar<TipoEgreso>(this.m, consulta, {
      select: SELECT_TIPO,
      desde: 'tipos_egreso te',
      condiciones,
      parametros,
      columnasOrden: { nombre: 'te.nombre' },
      ordenPorDefecto: { columna: 'nombre', direccion: 'asc' },
      desempate: 'te.id',
    });
  }

  private async uno(id: string): Promise<TipoEgreso> {
    const [fila]: TipoEgreso[] = await this.m.query(`SELECT ${SELECT_TIPO} FROM tipos_egreso te WHERE te.id = $1`, [id]);
    if (!fila) throw new NotFoundException('Tipo de egreso no encontrado');
    return fila;
  }

  async crear(sesion: Sesion, datos: TipoEgresoDto): Promise<TipoEgreso> {
    const [{ id }]: { id: string }[] = await conUnicidad(
      () => this.m.query('INSERT INTO tipos_egreso (organizacion_id, nombre) VALUES ($1, $2) RETURNING id', [sesion.organizacionId, datos.nombre]),
      NOMBRE_REPETIDO,
    );
    await registrarAuditoria(this.m, sesion, 'crear', 'tipo_egreso', id, { nombre: datos.nombre });
    return this.uno(id);
  }

  async editar(sesion: Sesion, id: string, datos: TipoEgresoDto): Promise<TipoEgreso> {
    const antes = await this.uno(id);
    if (antes.nombre !== datos.nombre) {
      await conUnicidad(() => this.m.query('UPDATE tipos_egreso SET nombre = $2, actualizado_en = now() WHERE id = $1', [id, datos.nombre]), NOMBRE_REPETIDO);
      await registrarAuditoria(this.m, sesion, 'editar', 'tipo_egreso', id, { cambios: { nombre: { antes: antes.nombre, despues: datos.nombre } } });
    }
    return this.uno(id);
  }

  async estado(sesion: Sesion, id: string, activo: boolean): Promise<TipoEgreso> {
    const actual = await this.uno(id);
    if (actual.activo !== activo) {
      await this.m.query('UPDATE tipos_egreso SET activo = $2, actualizado_en = now() WHERE id = $1', [id, activo]);
      await registrarAuditoria(this.m, sesion, activo ? 'reactivar' : 'desactivar', 'tipo_egreso', id, { nombre: actual.nombre });
    }
    return this.uno(id);
  }
}
