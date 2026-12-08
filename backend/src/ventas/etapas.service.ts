import { Injectable, NotFoundException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { Sesion } from '../auth/sesion';
import { registrarAuditoria } from '../comun/auditoria';
import { conUnicidad } from '../comun/errores';
import { BaseDatosService } from '../contexto/base-datos.service';
import type { EtapaDto } from './ventas.dto';

export interface EtapaOrden {
  id: string;
  nombre: string;
  posicion: number;
  cierra_orden: boolean;
  activo: boolean;
  cantidad_ordenes: number;
}

const NOMBRE_REPETIDO = { uq_etapas_orden_nombre: { campo: 'nombre', mensaje: 'Ya existe una etapa con ese nombre' } };

const SELECT_ETAPA = `e.id, e.nombre, e.posicion, e.cierra_orden, e.activo,
  (SELECT count(*)::int FROM ordenes_trabajo o WHERE o.etapa_actual_id = e.id) AS cantidad_ordenes`;

/**
 * Catálogo de etapas de la orden de trabajo (H8, B2). Las etapas reales están pendientes de la
 * dueña: se crean aquí, sin valores en la migración. Es una lista ordenada sin reglas de
 * transición. Nada se borra: una etapa que ya no se usa se desactiva.
 */
@Injectable()
export class EtapasOrdenService {
  constructor(private readonly baseDatos: BaseDatosService) {}

  private get m(): EntityManager {
    return this.baseDatos.manager();
  }

  /** Todas, en su orden (el catálogo es corto: no se pagina). */
  listar(soloActivas = false): Promise<EtapaOrden[]> {
    return this.m.query(`SELECT ${SELECT_ETAPA} FROM etapas_orden e ${soloActivas ? 'WHERE e.activo' : ''} ORDER BY e.posicion, e.nombre, e.id`);
  }

  private async uno(id: string): Promise<EtapaOrden> {
    const [fila]: EtapaOrden[] = await this.m.query(`SELECT ${SELECT_ETAPA} FROM etapas_orden e WHERE e.id = $1`, [id]);
    if (!fila) throw new NotFoundException('Etapa no encontrada');
    return fila;
  }

  async crear(sesion: Sesion, datos: EtapaDto): Promise<EtapaOrden> {
    const [{ id }]: { id: string }[] = await conUnicidad(
      () =>
        this.m.query(
          `INSERT INTO etapas_orden (organizacion_id, nombre, cierra_orden, posicion)
           VALUES ($1, $2, $3, (SELECT coalesce(max(posicion), 0) + 1 FROM etapas_orden)) RETURNING id`,
          [sesion.organizacionId, datos.nombre, datos.cierraOrden ?? false],
        ),
      NOMBRE_REPETIDO,
    );
    await registrarAuditoria(this.m, sesion, 'crear', 'etapa_orden', id, { nombre: datos.nombre, cierra_orden: datos.cierraOrden ?? false });
    return this.uno(id);
  }

  async editar(sesion: Sesion, id: string, datos: EtapaDto): Promise<EtapaOrden> {
    const antes = await this.uno(id);
    const despues = { nombre: datos.nombre, cierra_orden: datos.cierraOrden ?? antes.cierra_orden };
    const cambios: Record<string, { antes: unknown; despues: unknown }> = {};
    if (antes.nombre !== despues.nombre) cambios.nombre = { antes: antes.nombre, despues: despues.nombre };
    if (antes.cierra_orden !== despues.cierra_orden) cambios.cierra_orden = { antes: antes.cierra_orden, despues: despues.cierra_orden };
    if (Object.keys(cambios).length) {
      await conUnicidad(
        () => this.m.query('UPDATE etapas_orden SET nombre = $2, cierra_orden = $3, actualizado_en = now() WHERE id = $1', [id, despues.nombre, despues.cierra_orden]),
        NOMBRE_REPETIDO,
      );
      await registrarAuditoria(this.m, sesion, 'editar', 'etapa_orden', id, { cambios });
    }
    return this.uno(id);
  }

  /** Desactivar no cambia las órdenes que ya están en esa etapa; solo deja de ofrecerse. */
  async estado(sesion: Sesion, id: string, activo: boolean): Promise<EtapaOrden> {
    const actual = await this.uno(id);
    if (actual.activo !== activo) {
      await this.m.query('UPDATE etapas_orden SET activo = $2, actualizado_en = now() WHERE id = $1', [id, activo]);
      await registrarAuditoria(this.m, sesion, activo ? 'reactivar' : 'desactivar', 'etapa_orden', id, { nombre: actual.nombre });
    }
    return this.uno(id);
  }

  /** Sube o baja una etapa un lugar (intercambia la posición con la vecina). Devuelve la lista. */
  async mover(sesion: Sesion, id: string, direccion: 'arriba' | 'abajo'): Promise<EtapaOrden[]> {
    await this.uno(id);
    // Se renumera 1..n en el orden actual y se intercambia con la vecina.
    const lista = await this.listar();
    const i = lista.findIndex((e) => e.id === id);
    const j = direccion === 'arriba' ? i - 1 : i + 1;
    if (j < 0 || j >= lista.length) return lista;
    [lista[i], lista[j]] = [lista[j], lista[i]];
    for (const [k, e] of lista.entries()) {
      if (e.posicion !== k + 1) await this.m.query('UPDATE etapas_orden SET posicion = $2, actualizado_en = now() WHERE id = $1', [e.id, k + 1]);
    }
    await registrarAuditoria(this.m, sesion, 'mover', 'etapa_orden', id, { nombre: lista[j].nombre, posicion: j + 1 });
    return this.listar();
  }
}
