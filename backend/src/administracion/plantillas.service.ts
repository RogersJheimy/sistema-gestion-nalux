import { Injectable, NotFoundException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { Sesion } from '../auth/sesion';
import { registrarAuditoria } from '../comun/auditoria';
import { conUnicidad } from '../comun/errores';
import { ConsultaConEstadoDto, condicionEstado } from '../comun/estado.dto';
import { Pagina, paginar, patronContiene } from '../comun/paginacion';
import { BaseDatosService } from '../contexto/base-datos.service';
import { PlantillaDto } from './administracion.dto';
import { PermisosService } from './permisos.service';

export interface PlantillaListado {
  id: string;
  nombre: string;
  descripcion: string | null;
  activo: boolean;
  permisos: string[];
  cantidad_usuarios: number;
}

const UNICIDAD = { uq_roles_org_nombre: { campo: 'nombre', mensaje: 'Ya existe una plantilla con ese nombre' } };

const SELECT = `r.id, r.nombre, r.descripcion, r.activo,
  ARRAY(SELECT rp.permiso_codigo::text FROM rol_plantilla_permisos rp WHERE rp.rol_plantilla_id = r.id ORDER BY 1) AS permisos,
  (SELECT count(*)::int FROM usuarios u WHERE u.rol_plantilla_id = r.id AND u.activo) AS cantidad_usuarios`;

/**
 * Plantillas de rol (permiso usuarios.administrar): solo PREMARCAN casillas al crear un usuario.
 * Cambiar una plantilla NO cambia a los usuarios ya creados (D6): sus permisos están en usuario_permisos.
 * Las plantillas no se borran (las referencia usuarios.rol_plantilla_id): se desactivan.
 */
@Injectable()
export class PlantillasService {
  constructor(
    private readonly baseDatos: BaseDatosService,
    private readonly permisos: PermisosService,
  ) {}

  private get m(): EntityManager {
    return this.baseDatos.manager();
  }

  listar(consulta: ConsultaConEstadoDto): Promise<Pagina<PlantillaListado>> {
    const parametros: unknown[] = [];
    const condiciones: string[] = [];
    if (consulta.busqueda) {
      parametros.push(patronContiene(consulta.busqueda));
      condiciones.push(`sin_tildes(r.nombre || ' ' || coalesce(r.descripcion, '')) LIKE sin_tildes($${parametros.length})`);
    }
    const estado = condicionEstado('r.activo', consulta.estado);
    if (estado) condiciones.push(estado);
    return paginar<PlantillaListado>(this.m, consulta, {
      select: SELECT,
      desde: 'roles_plantilla r',
      condiciones,
      parametros,
      columnasOrden: { nombre: 'r.nombre' },
      ordenPorDefecto: { columna: 'nombre', direccion: 'asc' },
      desempate: 'r.id',
    });
  }

  async ficha(id: string): Promise<PlantillaListado> {
    const [fila]: PlantillaListado[] = await this.m.query(`SELECT ${SELECT} FROM roles_plantilla r WHERE r.id = $1`, [id]);
    if (!fila) throw new NotFoundException('Plantilla no encontrada');
    return fila;
  }

  async crear(sesion: Sesion, datos: PlantillaDto): Promise<PlantillaListado> {
    await this.permisos.validarCodigos(datos.permisos);
    const [{ id }]: { id: string }[] = await conUnicidad(
      () =>
        this.m.query(
          `INSERT INTO roles_plantilla (organizacion_id, nombre, descripcion, creado_por) VALUES ($1, $2, $3, $4) RETURNING id`,
          [sesion.organizacionId, datos.nombre, datos.descripcion ?? null, sesion.usuarioId],
        ),
      UNICIDAD,
    );
    await this.insertarPermisos(sesion, id, datos.permisos);
    await registrarAuditoria(this.m, sesion, 'crear', 'rol_plantilla', id, {
      datos: { nombre: datos.nombre, descripcion: datos.descripcion ?? null },
      permisos: datos.permisos,
    });
    return this.ficha(id);
  }

  async editar(sesion: Sesion, id: string, datos: PlantillaDto): Promise<PlantillaListado> {
    const actual = await this.ficha(id);
    await this.m.query('SELECT 1 FROM roles_plantilla WHERE id = $1 FOR UPDATE', [id]);
    await this.permisos.validarCodigos(datos.permisos);

    const cambios: Record<string, { antes: unknown; despues: unknown }> = {};
    if (actual.nombre !== datos.nombre) cambios.nombre = { antes: actual.nombre, despues: datos.nombre };
    if (actual.descripcion !== (datos.descripcion ?? null)) cambios.descripcion = { antes: actual.descripcion, despues: datos.descripcion ?? null };
    const agregados = datos.permisos.filter((p) => !actual.permisos.includes(p));
    const quitados = actual.permisos.filter((p) => !datos.permisos.includes(p));

    if (Object.keys(cambios).length) {
      await conUnicidad(
        () =>
          this.m.query('UPDATE roles_plantilla SET nombre = $2, descripcion = $3, actualizado_en = now() WHERE id = $1', [
            id,
            datos.nombre,
            datos.descripcion ?? null,
          ]),
        UNICIDAD,
      );
    }
    if (quitados.length) {
      await this.m.query('DELETE FROM rol_plantilla_permisos WHERE rol_plantilla_id = $1 AND permiso_codigo = ANY($2::text[])', [id, quitados]);
    }
    await this.insertarPermisos(sesion, id, agregados);
    if (Object.keys(cambios).length || agregados.length || quitados.length) {
      if (!Object.keys(cambios).length) await this.m.query('UPDATE roles_plantilla SET actualizado_en = now() WHERE id = $1', [id]);
      await registrarAuditoria(this.m, sesion, 'editar', 'rol_plantilla', id, { cambios, permisos: { agregados, quitados } });
    }
    return this.ficha(id);
  }

  async cambiarEstado(sesion: Sesion, id: string, activo: boolean): Promise<PlantillaListado> {
    const [actual]: { activo: boolean }[] = await this.m.query('SELECT activo FROM roles_plantilla WHERE id = $1 FOR UPDATE', [id]);
    if (!actual) throw new NotFoundException('Plantilla no encontrada');
    if (actual.activo !== activo) {
      await this.m.query('UPDATE roles_plantilla SET activo = $2, actualizado_en = now() WHERE id = $1', [id, activo]);
      await registrarAuditoria(this.m, sesion, activo ? 'reactivar' : 'desactivar', 'rol_plantilla', id);
    }
    return this.ficha(id);
  }

  private async insertarPermisos(sesion: Sesion, id: string, codigos: string[]) {
    if (!codigos.length) return;
    await this.m.query(
      `INSERT INTO rol_plantilla_permisos (organizacion_id, rol_plantilla_id, permiso_codigo) SELECT $1, $2, unnest($3::text[])`,
      [sesion.organizacionId, id, codigos],
    );
  }
}
