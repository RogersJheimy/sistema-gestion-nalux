import { BadRequestException, CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { BaseDatosService } from '../contexto/base-datos.service';
import { CLAVE_REQUIERE_SUCURSAL } from './decoradores';
import { PeticionConSesion } from './sesion';
import { sucursalesDisponibles } from './sucursales';

export const ENCABEZADO_SUCURSAL = 'x-sucursal-id';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Guardia global, después de SesionGuard y PermisosGuard: valida la sucursal activa.
 *
 * El frontend envía la sucursal elegida en el encabezado X-Sucursal-Id en cada petición.
 * Si viene, debe ser una sucursal activa y vigente del usuario (o de su óptica, si es
 * administrador general); si no, 403. La sucursal válida queda en peticion.sesion.sucursalId.
 * Si no viene, solo falla en las rutas con @RequiereSucursal().
 * La ORGANIZACIÓN nunca sale de aquí: sigue saliendo de la sesión.
 */
@Injectable()
export class SucursalGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly baseDatos: BaseDatosService,
  ) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const peticion = contexto.switchToHttp().getRequest<PeticionConSesion>();
    const sesion = peticion.sesion;
    if (!sesion) return true; // ruta pública

    const requiere = this.reflector.getAllAndOverride<boolean>(CLAVE_REQUIERE_SUCURSAL, [contexto.getHandler(), contexto.getClass()]);
    const valor = peticion.get(ENCABEZADO_SUCURSAL)?.trim();
    if (!valor) {
      if (requiere) throw new BadRequestException('Elige una sucursal para continuar');
      return true;
    }
    if (!UUID.test(valor)) throw new BadRequestException('La sucursal indicada no es válida');

    const encontradas = await this.baseDatos.enOrganizacion(sesion.organizacionId, (m) =>
      sucursalesDisponibles(m, sesion.usuarioId, sesion.esAdministradorGeneral, valor),
    );
    if (encontradas.length === 0) throw new ForbiddenException('No tienes acceso a esa sucursal');
    sesion.sucursalId = valor;
    return true;
  }
}
