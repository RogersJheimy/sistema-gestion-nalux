import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { CLAVE_ALGUN_PERMISO, CLAVE_PERMISOS } from './decoradores';
import { PeticionConSesion } from './sesion';

export const MENSAJE_SIN_PERMISO = 'No tienes permiso para realizar esta acción';

/** Guardia global, después de SesionGuard: aplica @RequierePermiso(...) y @RequiereAlgunPermiso(...). */
@Injectable()
export class PermisosGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(contexto: ExecutionContext): boolean {
    const objetivos = [contexto.getHandler(), contexto.getClass()];
    const todos = this.reflector.getAllAndOverride<string[] | undefined>(CLAVE_PERMISOS, objetivos) ?? [];
    const alguno = this.reflector.getAllAndOverride<string[] | undefined>(CLAVE_ALGUN_PERMISO, objetivos) ?? [];
    if (todos.length === 0 && alguno.length === 0) return true;

    const sesion = contexto.switchToHttp().getRequest<PeticionConSesion>().sesion;
    if (!sesion) throw new ForbiddenException(MENSAJE_SIN_PERMISO);
    if (sesion.esAdministradorGeneral) return true;

    const cumpleTodos = todos.every((codigo) => sesion.permisos.includes(codigo));
    const cumpleAlguno = alguno.length === 0 || alguno.some((codigo) => sesion.permisos.includes(codigo));
    if (cumpleTodos && cumpleAlguno) return true;
    throw new ForbiddenException(MENSAJE_SIN_PERMISO);
  }
}
