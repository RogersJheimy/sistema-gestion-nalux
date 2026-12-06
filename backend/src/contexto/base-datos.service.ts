import { Injectable } from '@nestjs/common';
import { AsyncLocalStorage } from 'node:async_hooks';
import { DataSource, EntityManager } from 'typeorm';

/** Datos de la petición en curso que deben llegar a los servicios. */
export interface ContextoPeticion {
  organizacionId: string;
  manager: EntityManager;
}

const almacen = new AsyncLocalStorage<ContextoPeticion>();

/**
 * Acceso a la base de datos SIEMPRE dentro del contexto de una organización.
 *
 * `enOrganizacion` abre una transacción, ejecuta
 *   SELECT set_config('app.organizacion_actual', <uuid>, true)
 * (equivalente parametrizado de SET LOCAL: dura solo esa transacción) y corre
 * el trabajo con ese EntityManager. Row Level Security usa ese valor, así que
 * cualquier consulta hecha con `manager()` solo ve filas de esa óptica.
 *
 * La organización la pasa el código del servidor a partir de la sesión,
 * nunca de datos enviados por el cliente.
 */
@Injectable()
export class BaseDatosService {
  constructor(private readonly dataSource: DataSource) {}

  async enOrganizacion<T>(organizacionId: string, trabajo: (manager: EntityManager) => Promise<T>): Promise<T> {
    return this.dataSource.transaction(async (manager) => {
      await manager.query(`SELECT set_config('app.organizacion_actual', $1, true)`, [organizacionId]);
      return almacen.run({ organizacionId, manager }, () => trabajo(manager));
    });
  }

  /** EntityManager de la transacción de la petición actual. Falla si no hay contexto. */
  manager(): EntityManager {
    const contexto = almacen.getStore();
    if (!contexto) {
      throw new Error('No hay contexto de organización: la consulta debe ejecutarse dentro de una petición con sesión.');
    }
    return contexto.manager;
  }

  contextoActual(): ContextoPeticion | undefined {
    return almacen.getStore();
  }
}
