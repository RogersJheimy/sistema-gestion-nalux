import { SetMetadata } from '@nestjs/common';

export const CLAVE_PUBLICO = 'nalux:publico';
export const CLAVE_PERMISOS = 'nalux:permisos';
export const CLAVE_ALGUN_PERMISO = 'nalux:algun-permiso';
export const CLAVE_REQUIERE_SUCURSAL = 'nalux:requiere-sucursal';

/** La ruta no exige sesión (salud, ingresar). */
export const Publico = () => SetMetadata(CLAVE_PUBLICO, true);

/**
 * La ruta exige TODOS los permisos indicados (códigos de la tabla permisos).
 * El administrador general pasa siempre.
 */
export const RequierePermiso = (...codigos: string[]) => SetMetadata(CLAVE_PERMISOS, codigos);

/**
 * La ruta exige AL MENOS UNO de los permisos indicados (ej. caja propia o caja de la sucursal).
 * Se puede combinar con @RequierePermiso: se exigen ambas condiciones.
 */
export const RequiereAlgunPermiso = (...codigos: string[]) => SetMetadata(CLAVE_ALGUN_PERMISO, codigos);

/**
 * La ruta exige una sucursal activa (encabezado X-Sucursal-Id) válida para el usuario.
 * La validación la hace SucursalGuard; el servicio la lee en peticion.sesion.sucursalId.
 */
export const RequiereSucursal = () => SetMetadata(CLAVE_REQUIERE_SUCURSAL, true);
