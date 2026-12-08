import { Injectable, NotFoundException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { Sesion } from '../auth/sesion';
import { registrarAuditoria } from '../comun/auditoria';
import { conUnicidad } from '../comun/errores';
import { condicionEstado, type ConsultaConEstadoDto } from '../comun/estado.dto';
import { paginar, patronContiene, type Pagina } from '../comun/paginacion';
import { BaseDatosService } from '../contexto/base-datos.service';
import type { MedioPagoDto } from './ventas.dto';

export interface MedioPago {
  id: string;
  nombre: string;
  activo: boolean;
  cantidad_pagos: number;
}

const NOMBRE_REPETIDO = { uq_medios_pago_nombre: { campo: 'nombre', mensaje: 'Ya existe un medio de pago con ese nombre' } };

const SELECT_MEDIO = `mp.id, mp.nombre, mp.activo,
  (SELECT count(*)::int FROM pagos p WHERE p.medio_pago_id = mp.id AND p.tipo = 'pago') AS cantidad_pagos`;

/**
 * Catálogo de medios de pago (H8). La lista real está pendiente de la dueña: se crea aquí,
 * sin valores en la migración. Nada se borra: un medio que ya no se usa se desactiva.
 */
@Injectable()
export class MediosPagoService {
  constructor(private readonly baseDatos: BaseDatosService) {}

  private get m(): EntityManager {
    return this.baseDatos.manager();
  }

  listar(consulta: ConsultaConEstadoDto): Promise<Pagina<MedioPago>> {
    const condiciones: string[] = [];
    const parametros: unknown[] = [];
    const estado = condicionEstado('mp.activo', consulta.estado);
    if (estado) condiciones.push(estado);
    if (consulta.busqueda) {
      parametros.push(patronContiene(consulta.busqueda));
      condiciones.push(`sin_tildes(mp.nombre) LIKE sin_tildes(lower($${parametros.length}))`);
    }
    return paginar<MedioPago>(this.m, consulta, {
      select: SELECT_MEDIO,
      desde: 'medios_pago mp',
      condiciones,
      parametros,
      columnasOrden: { nombre: 'mp.nombre' },
      ordenPorDefecto: { columna: 'nombre', direccion: 'asc' },
      desempate: 'mp.id',
    });
  }

  private async uno(id: string): Promise<MedioPago> {
    const [fila]: MedioPago[] = await this.m.query(`SELECT ${SELECT_MEDIO} FROM medios_pago mp WHERE mp.id = $1`, [id]);
    if (!fila) throw new NotFoundException('Medio de pago no encontrado');
    return fila;
  }

  async crear(sesion: Sesion, datos: MedioPagoDto): Promise<MedioPago> {
    const [{ id }]: { id: string }[] = await conUnicidad(
      () => this.m.query('INSERT INTO medios_pago (organizacion_id, nombre) VALUES ($1, $2) RETURNING id', [sesion.organizacionId, datos.nombre]),
      NOMBRE_REPETIDO,
    );
    await registrarAuditoria(this.m, sesion, 'crear', 'medio_pago', id, { nombre: datos.nombre });
    return this.uno(id);
  }

  async editar(sesion: Sesion, id: string, datos: MedioPagoDto): Promise<MedioPago> {
    const antes = await this.uno(id);
    if (antes.nombre !== datos.nombre) {
      await conUnicidad(() => this.m.query('UPDATE medios_pago SET nombre = $2, actualizado_en = now() WHERE id = $1', [id, datos.nombre]), NOMBRE_REPETIDO);
      await registrarAuditoria(this.m, sesion, 'editar', 'medio_pago', id, { cambios: { nombre: { antes: antes.nombre, despues: datos.nombre } } });
    }
    return this.uno(id);
  }

  async estado(sesion: Sesion, id: string, activo: boolean): Promise<MedioPago> {
    const actual = await this.uno(id);
    if (actual.activo !== activo) {
      await this.m.query('UPDATE medios_pago SET activo = $2, actualizado_en = now() WHERE id = $1', [id, activo]);
      await registrarAuditoria(this.m, sesion, activo ? 'reactivar' : 'desactivar', 'medio_pago', id, { nombre: actual.nombre });
    }
    return this.uno(id);
  }
}
