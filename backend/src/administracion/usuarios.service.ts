import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { hash } from '@node-rs/argon2';
import type { EntityManager } from 'typeorm';
import type { Sesion } from '../auth/sesion';
import { registrarAuditoria } from '../comun/auditoria';
import { conUnicidad, errorDeCampo, prohibido } from '../comun/errores';
import { condicionEstado } from '../comun/estado.dto';
import { Pagina, paginar, patronContiene } from '../comun/paginacion';
import { BaseDatosService } from '../contexto/base-datos.service';
import { ConsultaUsuariosDto, CrearUsuarioDto, UsuarioDto } from './administracion.dto';
import { PermisosService } from './permisos.service';

/** Permiso que nadie puede quitarse a sí mismo (perdería el acceso a esta pantalla). */
export const PERMISO_ADMINISTRAR_USUARIOS = 'usuarios.administrar';

export interface SucursalResumen {
  id: string;
  nombre: string;
  tipo?: 'sucursal' | 'campana';
  activo?: boolean;
}

export interface UsuarioListado {
  id: string;
  nombre_completo: string;
  correo: string;
  nombre_usuario: string | null;
  es_administrador_general: boolean;
  activo: boolean;
  ultimo_ingreso_en: string | null;
  rol_plantilla_id: string | null;
  plantilla: string | null;
  sucursales: SucursalResumen[];
  cantidad_permisos: number;
}

export interface UsuarioFicha extends UsuarioListado {
  permisos: string[];
  creado_en: string;
  creado_por: string | null;
}

const UNICIDAD = {
  usuarios_correo_key: { campo: 'correo', mensaje: 'Ese correo ya está registrado en el sistema' },
  uq_usuarios_nombre_usuario: { campo: 'nombreUsuario', mensaje: 'Ese nombre de usuario ya está en uso' },
};

const SELECT_LISTADO = `u.id, u.nombre_completo, u.correo::text AS correo, u.nombre_usuario::text AS nombre_usuario,
  u.es_administrador_general, u.activo, u.ultimo_ingreso_en, u.rol_plantilla_id, r.nombre AS plantilla,
  (SELECT coalesce(json_agg(json_build_object('id', s.id, 'nombre', s.nombre, 'tipo', s.tipo, 'activo', s.activo) ORDER BY s.nombre), '[]'::json)
     FROM usuario_sucursales us
     JOIN sucursales s ON s.organizacion_id = us.organizacion_id AND s.id = us.sucursal_id
    WHERE us.usuario_id = u.id) AS sucursales,
  (SELECT count(*)::int FROM usuario_permisos up WHERE up.usuario_id = u.id) AS cantidad_permisos`;

const DESDE = `usuarios u
  LEFT JOIN roles_plantilla r ON r.organizacion_id = u.organizacion_id AND r.id = u.rol_plantilla_id`;

/** Diferencia entre dos listas: qué se agrega y qué se quita. */
function diferencia(antes: string[], despues: string[]) {
  const a = new Set(antes);
  const d = new Set(despues);
  return { agregados: despues.filter((x) => !a.has(x)), quitados: antes.filter((x) => !d.has(x)) };
}

/**
 * Usuarios de la óptica de la sesión (permiso usuarios.administrar).
 * Reglas (H4, decisiones de Roger del 06/12/2026):
 * - Los permisos se guardan por usuario (casillas); la plantilla solo premarca (D6).
 * - Nadie se quita a sí mismo usuarios.administrar ni la administración general, ni se desactiva.
 * - Siempre queda al menos un administrador general activo.
 * - Sin escalada (D1): quien no es administrador general no otorga permisos que él no tiene
 *   ni crea, nombra o modifica administradores generales.
 * - Desactivar o restablecer la contraseña cierra las sesiones abiertas del usuario.
 * - Nunca se borra un usuario: se desactiva.
 */
@Injectable()
export class UsuariosService {
  constructor(
    private readonly baseDatos: BaseDatosService,
    private readonly permisos: PermisosService,
  ) {}

  private get m(): EntityManager {
    return this.baseDatos.manager();
  }

  listar(consulta: ConsultaUsuariosDto): Promise<Pagina<UsuarioListado>> {
    const parametros: unknown[] = [];
    const condiciones: string[] = [];
    const palabras = (consulta.busqueda ?? '').split(/\s+/).filter(Boolean).slice(0, 6);
    for (const palabra of palabras) {
      parametros.push(patronContiene(palabra));
      condiciones.push(
        `sin_tildes(u.nombre_completo || ' ' || u.correo::text || ' ' || coalesce(u.nombre_usuario::text, '')) LIKE sin_tildes($${parametros.length})`,
      );
    }
    if (consulta.plantillaId) {
      parametros.push(consulta.plantillaId);
      condiciones.push(`u.rol_plantilla_id = $${parametros.length}`);
    }
    if (consulta.sucursalId) {
      parametros.push(consulta.sucursalId);
      condiciones.push(`EXISTS (SELECT 1 FROM usuario_sucursales us WHERE us.usuario_id = u.id AND us.sucursal_id = $${parametros.length})`);
    }
    const estado = condicionEstado('u.activo', consulta.estado);
    if (estado) condiciones.push(estado);

    return paginar<UsuarioListado>(this.m, consulta, {
      select: SELECT_LISTADO,
      desde: DESDE,
      condiciones,
      parametros,
      columnasOrden: {
        nombre_completo: 'u.nombre_completo',
        correo: 'u.correo',
        nombre_usuario: 'u.nombre_usuario',
        plantilla: 'r.nombre',
        ultimo_ingreso_en: 'u.ultimo_ingreso_en',
      },
      ordenPorDefecto: { columna: 'nombre_completo', direccion: 'asc' },
      desempate: 'u.id',
    });
  }

  async ficha(id: string): Promise<UsuarioFicha> {
    const [fila]: UsuarioFicha[] = await this.m.query(
      `SELECT ${SELECT_LISTADO}, u.creado_en, c.nombre_completo AS creado_por,
              ARRAY(SELECT up.permiso_codigo::text FROM usuario_permisos up WHERE up.usuario_id = u.id ORDER BY 1) AS permisos
         FROM ${DESDE}
         LEFT JOIN usuarios c ON c.organizacion_id = u.organizacion_id AND c.id = u.creado_por
        WHERE u.id = $1`,
      [id],
    );
    if (!fila) throw new NotFoundException('Usuario no encontrado');
    return fila;
  }

  async crear(sesion: Sesion, datos: CrearUsuarioDto): Promise<UsuarioFicha> {
    const permisos = datos.esAdministradorGeneral ? [] : datos.permisos;
    if (!sesion.esAdministradorGeneral) {
      if (datos.esAdministradorGeneral) throw prohibido('Solo un administrador general puede crear administradores generales');
      this.verificarPuedeOtorgar(sesion, permisos);
    }
    await this.permisos.validarCodigos(permisos);
    await this.validarSucursales(datos.sucursales, datos.sucursales, datos.esAdministradorGeneral);
    await this.validarPlantilla(datos.rolPlantillaId ?? null, true);
    await this.validarNombreUsuario(datos.nombreUsuario ?? null);

    const hashContrasena = await hash(datos.contrasena);
    const [{ id }]: { id: string }[] = await conUnicidad(
      () =>
        this.m.query(
          `INSERT INTO usuarios (organizacion_id, nombre_completo, correo, nombre_usuario, hash_contrasena,
                                 es_administrador_general, rol_plantilla_id, creado_por)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           RETURNING id`,
          [
            sesion.organizacionId,
            datos.nombreCompleto,
            datos.correo,
            datos.nombreUsuario ?? null,
            hashContrasena,
            datos.esAdministradorGeneral,
            datos.rolPlantillaId ?? null,
            sesion.usuarioId,
          ],
        ),
      UNICIDAD,
    );
    await this.insertarPermisos(sesion, id, permisos);
    await this.insertarSucursales(sesion, id, datos.sucursales);
    await registrarAuditoria(this.m, sesion, 'crear', 'usuario', id, {
      datos: {
        nombre_completo: datos.nombreCompleto,
        correo: datos.correo,
        nombre_usuario: datos.nombreUsuario ?? null,
        es_administrador_general: datos.esAdministradorGeneral,
        rol_plantilla_id: datos.rolPlantillaId ?? null,
      },
      permisos,
      sucursales: datos.sucursales,
    });
    return this.ficha(id);
  }

  async editar(sesion: Sesion, id: string, datos: UsuarioDto): Promise<UsuarioFicha> {
    const actual = await this.bloquear(id);
    this.verificarPuedeTocar(sesion, actual);
    const permisos = datos.esAdministradorGeneral ? [] : datos.permisos;
    const esUnoMismo = id === sesion.usuarioId;

    if (esUnoMismo && actual.es_administrador_general && !datos.esAdministradorGeneral) {
      throw errorDeCampo('esAdministradorGeneral', 'No puedes quitarte a ti mismo la administración general');
    }
    if (esUnoMismo && !datos.esAdministradorGeneral && !permisos.includes(PERMISO_ADMINISTRAR_USUARIOS)) {
      throw errorDeCampo('permisos', 'No puedes quitarte a ti mismo el permiso de administrar usuarios');
    }
    if (!sesion.esAdministradorGeneral && datos.esAdministradorGeneral && !actual.es_administrador_general) {
      throw prohibido('Solo un administrador general puede nombrar administradores generales');
    }
    if (actual.es_administrador_general && !datos.esAdministradorGeneral && actual.activo) {
      await this.verificarQuedaOtroAdministrador(id);
    }

    const permisosAntes = await this.permisosDe(id);
    const cambioPermisos = diferencia(permisosAntes, permisos);
    if (!sesion.esAdministradorGeneral) this.verificarPuedeOtorgar(sesion, cambioPermisos.agregados);
    await this.permisos.validarCodigos(cambioPermisos.agregados);

    const sucursalesAntes = await this.sucursalesDe(id);
    const cambioSucursales = diferencia(sucursalesAntes, datos.sucursales);
    await this.validarSucursales(datos.sucursales, cambioSucursales.agregados, datos.esAdministradorGeneral);

    const plantillaNueva = datos.rolPlantillaId ?? null;
    await this.validarPlantilla(plantillaNueva, plantillaNueva !== actual.rol_plantilla_id);
    if ((datos.nombreUsuario ?? null) !== actual.nombre_usuario) await this.validarNombreUsuario(datos.nombreUsuario ?? null);

    const nuevos: Record<string, unknown> = {
      nombre_completo: datos.nombreCompleto,
      correo: datos.correo,
      nombre_usuario: datos.nombreUsuario ?? null,
      es_administrador_general: datos.esAdministradorGeneral,
      rol_plantilla_id: plantillaNueva,
    };
    const cambios: Record<string, { antes: unknown; despues: unknown }> = {};
    for (const [columna, valor] of Object.entries(nuevos)) {
      const antes = actual[columna as keyof FilaUsuario];
      if (antes !== valor) cambios[columna] = { antes, despues: valor };
    }

    if (Object.keys(cambios).length) {
      const columnas = Object.keys(cambios);
      await conUnicidad(
        () =>
          this.m.query(
            `UPDATE usuarios SET ${columnas.map((c, i) => `${c} = $${i + 2}`).join(', ')}, actualizado_en = now() WHERE id = $1`,
            [id, ...columnas.map((c) => cambios[c].despues)],
          ),
        UNICIDAD,
      );
    }
    if (cambioPermisos.quitados.length) {
      await this.m.query('DELETE FROM usuario_permisos WHERE usuario_id = $1 AND permiso_codigo = ANY($2::text[])', [id, cambioPermisos.quitados]);
    }
    await this.insertarPermisos(sesion, id, cambioPermisos.agregados);
    if (cambioSucursales.quitados.length) {
      await this.m.query('DELETE FROM usuario_sucursales WHERE usuario_id = $1 AND sucursal_id = ANY($2::uuid[])', [id, cambioSucursales.quitados]);
    }
    await this.insertarSucursales(sesion, id, cambioSucursales.agregados);

    const huboCambiosDeAcceso =
      cambioPermisos.agregados.length + cambioPermisos.quitados.length + cambioSucursales.agregados.length + cambioSucursales.quitados.length > 0;
    if (Object.keys(cambios).length || huboCambiosDeAcceso) {
      await registrarAuditoria(this.m, sesion, 'editar', 'usuario', id, {
        cambios,
        permisos: cambioPermisos,
        sucursales: { agregadas: cambioSucursales.agregados, quitadas: cambioSucursales.quitados },
      });
    }
    return this.ficha(id);
  }

  /** Desactivar o reactivar. Desactivar cierra sus sesiones abiertas. */
  async cambiarEstado(sesion: Sesion, id: string, activo: boolean): Promise<UsuarioFicha> {
    const actual = await this.bloquear(id);
    this.verificarPuedeTocar(sesion, actual);
    if (!activo && id === sesion.usuarioId) throw new BadRequestException('No puedes desactivar tu propio usuario');
    if (actual.activo === activo) return this.ficha(id);
    if (!activo && actual.es_administrador_general) await this.verificarQuedaOtroAdministrador(id);

    await this.m.query('UPDATE usuarios SET activo = $2, actualizado_en = now() WHERE id = $1', [id, activo]);
    const sesionesCerradas = activo ? 0 : await this.cerrarSesiones(id, null);
    await registrarAuditoria(this.m, sesion, activo ? 'reactivar' : 'desactivar', 'usuario', id, activo ? {} : { sesiones_cerradas: sesionesCerradas });
    return this.ficha(id);
  }

  /**
   * Restablece la contraseña y cierra las sesiones abiertas del usuario (si es uno mismo,
   * todas menos la actual). La contraseña nunca se guarda ni se audita: solo su hash argon2id.
   */
  async restablecerContrasena(sesion: Sesion, id: string, contrasena: string): Promise<{ ok: true; sesionesCerradas: number }> {
    const actual = await this.bloquear(id);
    this.verificarPuedeTocar(sesion, actual);
    await this.verificarPuedeSuplantar(sesion, id);
    const hashContrasena = await hash(contrasena);
    await this.m.query('UPDATE usuarios SET hash_contrasena = $2, actualizado_en = now() WHERE id = $1', [id, hashContrasena]);
    const sesionesCerradas = await this.cerrarSesiones(id, id === sesion.usuarioId ? sesion.sesionId : null);
    await registrarAuditoria(this.m, sesion, 'restablecer_contrasena', 'usuario', id, { sesiones_cerradas: sesionesCerradas });
    return { ok: true, sesionesCerradas };
  }

  // -------------------------------------------------------------------------

  private async bloquear(id: string): Promise<FilaUsuario> {
    const [fila]: FilaUsuario[] = await this.m.query(
      `SELECT id, nombre_completo, correo::text AS correo, nombre_usuario::text AS nombre_usuario,
              es_administrador_general, rol_plantilla_id, activo
         FROM usuarios WHERE id = $1 FOR UPDATE`,
      [id],
    );
    if (!fila) throw new NotFoundException('Usuario no encontrado');
    return fila;
  }

  /** Un administrador general solo lo modifica otro administrador general (D1). */
  private verificarPuedeTocar(sesion: Sesion, actual: FilaUsuario) {
    if (!sesion.esAdministradorGeneral && actual.es_administrador_general) {
      throw prohibido('Solo un administrador general puede modificar a un administrador general');
    }
  }

  /**
   * Sin escalada (D1): quien conoce la contraseña puede ingresar como esa persona. Por eso
   * quien no es administrador general solo restablece la contraseña de usuarios cuyos
   * permisos tiene él también.
   */
  private async verificarPuedeSuplantar(sesion: Sesion, id: string) {
    if (sesion.esAdministradorGeneral || id === sesion.usuarioId) return;
    const ajenos = (await this.permisosDe(id)).filter((c) => !sesion.permisos.includes(c));
    if (ajenos.length) throw prohibido('No puedes restablecer la contraseña de alguien que tiene permisos que tú no tienes');
  }

  /** Sin escalada (D1): no se otorga un permiso que uno mismo no tiene. */
  private verificarPuedeOtorgar(sesion: Sesion, codigos: string[]) {
    const ajenos = codigos.filter((c) => !sesion.permisos.includes(c));
    if (ajenos.length) throw prohibido(`No puedes otorgar permisos que tú no tienes: ${ajenos.join(', ')}`);
  }

  private async verificarQuedaOtroAdministrador(id: string) {
    const [{ n }]: { n: number }[] = await this.m.query(
      'SELECT count(*)::int AS n FROM usuarios WHERE es_administrador_general AND activo AND id <> $1',
      [id],
    );
    if (n === 0) throw new BadRequestException('Debe quedar al menos un administrador general activo');
  }

  /**
   * Un usuario que no es administrador general necesita al menos una sucursal.
   * Las que se AGREGAN deben existir en la óptica (RLS deja fuera las de otra) y estar activas.
   */
  private async validarSucursales(todas: string[], agregadas: string[], esAdministradorGeneral: boolean) {
    if (!esAdministradorGeneral && todas.length === 0) {
      throw errorDeCampo('sucursales', 'Asigna al menos una sucursal o campaña');
    }
    if (agregadas.length === 0) return;
    const filas: { id: string; activo: boolean }[] = await this.m.query(
      'SELECT id, activo FROM sucursales WHERE id = ANY($1::uuid[])',
      [agregadas],
    );
    if (filas.length !== agregadas.length) throw errorDeCampo('sucursales', 'Una de las sucursales no existe');
    if (filas.some((f) => !f.activo)) throw errorDeCampo('sucursales', 'No se puede asignar una sucursal desactivada');
  }

  private async validarPlantilla(id: string | null, exigirActiva: boolean) {
    if (!id) return;
    const [fila]: { activo: boolean }[] = await this.m.query('SELECT activo FROM roles_plantilla WHERE id = $1', [id]);
    if (!fila) throw errorDeCampo('rolPlantillaId', 'La plantilla no existe');
    if (exigirActiva && !fila.activo) throw errorDeCampo('rolPlantillaId', 'La plantilla está desactivada');
  }

  /** Convención nombre.optica (D4): si la óptica definió un sufijo, el nombre de usuario debe terminar en ".sufijo". */
  private async validarNombreUsuario(nombreUsuario: string | null) {
    if (!nombreUsuario) return;
    const [{ sufijo }]: { sufijo: string | null }[] = await this.m.query(
      `SELECT configuracion->>'sufijo_usuarios' AS sufijo FROM organizaciones WHERE id = app_organizacion_actual()`,
    );
    if (sufijo && !(nombreUsuario.endsWith(`.${sufijo}`) && nombreUsuario.length > sufijo.length + 1)) {
      throw errorDeCampo('nombreUsuario', `Usa la forma nombre.${sufijo} (por ejemplo, maria.${sufijo})`);
    }
  }

  private async permisosDe(id: string): Promise<string[]> {
    const filas: { permiso_codigo: string }[] = await this.m.query(
      'SELECT permiso_codigo FROM usuario_permisos WHERE usuario_id = $1 ORDER BY 1',
      [id],
    );
    return filas.map((f) => f.permiso_codigo);
  }

  private async sucursalesDe(id: string): Promise<string[]> {
    const filas: { sucursal_id: string }[] = await this.m.query('SELECT sucursal_id FROM usuario_sucursales WHERE usuario_id = $1', [id]);
    return filas.map((f) => f.sucursal_id);
  }

  private async insertarPermisos(sesion: Sesion, usuarioId: string, codigos: string[]) {
    if (!codigos.length) return;
    await this.m.query(
      `INSERT INTO usuario_permisos (organizacion_id, usuario_id, permiso_codigo)
       SELECT $1, $2, unnest($3::text[])`,
      [sesion.organizacionId, usuarioId, codigos],
    );
  }

  private async insertarSucursales(sesion: Sesion, usuarioId: string, ids: string[]) {
    if (!ids.length) return;
    await this.m.query(
      `INSERT INTO usuario_sucursales (organizacion_id, usuario_id, sucursal_id)
       SELECT $1, $2, unnest($3::uuid[])`,
      [sesion.organizacionId, usuarioId, ids],
    );
  }

  /** Cierra las sesiones abiertas del usuario (menos `exceptoSesion`). Devuelve cuántas cerró. */
  private async cerrarSesiones(usuarioId: string, exceptoSesion: string | null): Promise<number> {
    const [filas]: [unknown[], number] = await this.m.query(
      `UPDATE sesiones SET cerrada_en = now()
        WHERE usuario_id = $1 AND cerrada_en IS NULL AND expira_en > now()
          AND ($2::uuid IS NULL OR id <> $2)
        RETURNING id`,
      [usuarioId, exceptoSesion],
    );
    return filas.length;
  }
}

interface FilaUsuario {
  id: string;
  nombre_completo: string;
  correo: string;
  nombre_usuario: string | null;
  es_administrador_general: boolean;
  rol_plantilla_id: string | null;
  activo: boolean;
}
