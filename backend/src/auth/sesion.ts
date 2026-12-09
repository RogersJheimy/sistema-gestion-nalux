import type { Request } from 'express';

/**
 * Nombre de la cookie de sesión. En producción lleva el prefijo __Host-: el navegador solo la
 * acepta con Secure, Path=/ y sin Domain, así que no la puede fijar ni leer otro subdominio.
 */
export const COOKIE_SESION = process.env.NODE_ENV === 'production' ? '__Host-nalux_sesion' : 'nalux_sesion';
/** Duración de la sesión: 8 horas (confirmado por Roger el 06/12/2026). */
export const DURACION_SESION_SEGUNDOS = 8 * 60 * 60;

/** Contenido del JWT: solo identificadores, nada sensible. */
export interface TokenSesion {
  sub: string; // usuario_id
  org: string; // organizacion_id
  sid: string; // sesiones.id: la sesión debe seguir abierta en la base
}

/** Sesión ya validada contra la base en esta petición. */
export interface Sesion {
  sesionId: string;
  usuarioId: string;
  organizacionId: string;
  esAdministradorGeneral: boolean;
  permisos: string[];
  expiraEn: Date;
  /** Sucursal activa validada por SucursalGuard (encabezado X-Sucursal-Id); undefined si no se envió. */
  sucursalId?: string;
}

export type PeticionConSesion = Request & { sesion?: Sesion };
