import { SetMetadata } from '@nestjs/common';

export const CLAVE_PUBLICO = 'nalux:publico';
export const CLAVE_PERMISOS = 'nalux:permisos';

/** La ruta no exige sesión (salud, ingresar). */
export const Publico = () => SetMetadata(CLAVE_PUBLICO, true);

/**
 * La ruta exige TODOS los permisos indicados (códigos de la tabla permisos).
 * El administrador general pasa siempre.
 */
export const RequierePermiso = (...codigos: string[]) => SetMetadata(CLAVE_PERMISOS, codigos);
