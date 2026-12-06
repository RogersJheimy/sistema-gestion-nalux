import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { CLAVE_PERMISOS } from './decoradores';
import { PeticionConSesion } from './sesion';

/** Guardia global, después de SesionGuard: aplica @RequierePermiso(...). */
@Injectable()
export class PermisosGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(contexto: ExecutionContext): boolean {
    const requeridos = this.reflector.getAllAndOverride<string[] | undefined>(CLAVE_PERMISOS, [
      contexto.getHandler(),
      contexto.getClass(),
    ]);
    if (!requeridos || requeridos.length === 0) return true;

    const sesion = contexto.switchToHttp().getRequest<PeticionConSesion>().sesion;
    if (!sesion) throw new ForbiddenException('Sin permiso');
    if (sesion.esAdministradorGeneral) return true;
    if (requeridos.every((codigo) => sesion.permisos.includes(codigo))) return true;
    throw new ForbiddenException('Sin permiso');
  }
}
