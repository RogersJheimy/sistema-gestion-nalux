import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable, from, lastValueFrom } from 'rxjs';
import { BaseDatosService } from './base-datos.service';
import { PeticionConSesion } from '../auth/sesion';

/**
 * Para toda petición con sesión, el controlador y los servicios se ejecutan
 * dentro de UNA transacción con app.organizacion_actual = organización de la sesión.
 * Si el controlador lanza un error, la transacción se revierte.
 * Las rutas públicas (sin sesión) no reciben contexto: la base no les devuelve filas protegidas.
 */
@Injectable()
export class ContextoOrganizacionInterceptor implements NestInterceptor {
  constructor(private readonly baseDatos: BaseDatosService) {}

  intercept(contexto: ExecutionContext, siguiente: CallHandler): Observable<unknown> {
    const peticion = contexto.switchToHttp().getRequest<PeticionConSesion>();
    const sesion = peticion.sesion;
    if (!sesion) return siguiente.handle();
    return from(this.baseDatos.enOrganizacion(sesion.organizacionId, () => lastValueFrom(siguiente.handle(), { defaultValue: undefined })));
  }
}
