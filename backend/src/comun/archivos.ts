import { ArgumentsHost, Catch, type ExceptionFilter, PayloadTooLargeException, type Type } from '@nestjs/common';
import type { Response } from 'express';

/**
 * Multer rechaza un archivo demasiado grande con un 413 en inglés. Este filtro responde 400 con el
 * mismo formato que la validación: `{ message, errores: [{ campo, mensajes }] }`, en español.
 *   @UseFilters(filtroArchivoGrande('El archivo no puede pasar de 5 MB'))
 */
export function filtroArchivoGrande(mensaje: string, campo = 'archivo'): Type<ExceptionFilter> {
  @Catch(PayloadTooLargeException)
  class ArchivoDemasiadoGrandeFilter implements ExceptionFilter {
    catch(_: PayloadTooLargeException, host: ArgumentsHost) {
      host
        .switchToHttp()
        .getResponse<Response>()
        .status(400)
        .json({ statusCode: 400, error: 'Datos no válidos', message: mensaje, errores: [{ campo, mensajes: [mensaje] }] });
    }
  }
  return ArchivoDemasiadoGrandeFilter;
}
