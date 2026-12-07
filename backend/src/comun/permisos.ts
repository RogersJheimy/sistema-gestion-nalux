import type { Sesion } from '../auth/sesion';

/**
 * ¿La sesión tiene el permiso? El administrador general los tiene todos.
 * Para decidir QUÉ datos se devuelven (p. ej. costos con inventario.ver_costos);
 * el acceso a cada endpoint lo deciden @RequierePermiso / @RequiereAlgunPermiso.
 */
export function tienePermiso(sesion: Sesion, codigo: string): boolean {
  return sesion.esAdministradorGeneral || sesion.permisos.includes(codigo);
}

export const PERMISO_VER_COSTOS = 'inventario.ver_costos';
