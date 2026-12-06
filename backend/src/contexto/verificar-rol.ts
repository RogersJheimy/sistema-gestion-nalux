import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { DataSource } from 'typeorm';

/**
 * Al arrancar, comprueba que la API NO se conecta con un rol que se salte
 * Row Level Security (superusuario, BYPASSRLS o dueño de las tablas).
 * Si fuera así, la separación entre ópticas dependería solo del código, así que la API no arranca.
 */
@Injectable()
export class VerificarRolBaseDatos implements OnApplicationBootstrap {
  constructor(private readonly dataSource: DataSource) {}

  async onApplicationBootstrap(): Promise<void> {
    const [rol] = await this.dataSource.query(
      `SELECT current_user AS nombre, r.rolsuper AS superusuario, r.rolbypassrls AS salta_rls,
              EXISTS (SELECT 1 FROM pg_class c WHERE c.relname = 'pacientes' AND c.relowner = r.oid) AS es_dueno
         FROM pg_roles r WHERE r.rolname = current_user`,
    );
    if (rol.superusuario || rol.salta_rls || rol.es_dueno) {
      throw new Error(
        `La API se conecta como "${rol.nombre}", que se salta Row Level Security. ` +
          'Usa el rol de aplicación (DB_APP_USER=nalux_app) en backend/.env.',
      );
    }
  }
}
