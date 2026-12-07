import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';

/**
 * Errores con la misma forma que la validación global (configurar-app.ts):
 * { statusCode, error, message, errores: [{ campo, mensajes }] }, para que el formulario
 * del frontend marque el campo (ErrorApi.porCampo()).
 */

export function errorDeCampo(campo: string, mensaje: string): BadRequestException {
  return new BadRequestException({ statusCode: 400, error: 'Datos no válidos', message: mensaje, errores: [{ campo, mensajes: [mensaje] }] });
}

export function conflictoDeCampo(campo: string, mensaje: string): ConflictException {
  return new ConflictException({ statusCode: 409, error: 'Conflicto', message: mensaje, errores: [{ campo, mensajes: [mensaje] }] });
}

export function prohibido(mensaje: string): ForbiddenException {
  return new ForbiddenException({ statusCode: 403, error: 'Prohibido', message: mensaje });
}

/** Código y restricción de un error de PostgreSQL (TypeORM lo envuelve en QueryFailedError). */
export function errorPostgres(e: unknown): { codigo?: string; restriccion?: string } {
  const error = e as { driverError?: { code?: string; constraint?: string }; code?: string; constraint?: string };
  return { codigo: error.driverError?.code ?? error.code, restriccion: error.driverError?.constraint ?? error.constraint };
}

/**
 * Ejecuta el trabajo y traduce las violaciones de unicidad (23505) de las restricciones
 * indicadas a un 409 con el campo y el mensaje correspondientes.
 *
 * Importante: el error deja la transacción de la petición abortada, así que el 409 debe ser
 * lo último que se haga (no se puede seguir consultando en la misma petición).
 */
export async function conUnicidad<T>(
  trabajo: () => Promise<T>,
  restricciones: Record<string, { campo: string; mensaje: string }>,
): Promise<T> {
  try {
    return await trabajo();
  } catch (e) {
    const { codigo, restriccion } = errorPostgres(e);
    const caso = codigo === '23505' && restriccion ? restricciones[restriccion] : undefined;
    if (caso) throw conflictoDeCampo(caso.campo, caso.mensaje);
    throw e;
  }
}
