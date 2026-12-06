import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { BaseDatosService } from '../contexto/base-datos.service';
import { CLAVE_PUBLICO } from './decoradores';
import { COOKIE_SESION, PeticionConSesion, TokenSesion } from './sesion';

/**
 * Guardia global: toda ruta exige sesión salvo las marcadas con @Publico().
 * 1. Valida el JWT de la cookie httpOnly (firma y vencimiento).
 * 2. Dentro del contexto de SU organización, comprueba que la sesión (sid) sigue abierta
 *    y sin vencer en la tabla sesiones, que el usuario y la óptica
 *    siguen activos y lee sus permisos actuales (quitar una casilla tiene efecto inmediato).
 * La organización sale solo del token firmado; encabezados, URL y cuerpo se ignoran.
 */
@Injectable()
export class SesionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly baseDatos: BaseDatosService,
  ) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const esPublico = this.reflector.getAllAndOverride<boolean>(CLAVE_PUBLICO, [contexto.getHandler(), contexto.getClass()]);
    if (esPublico) return true;

    const peticion = contexto.switchToHttp().getRequest<PeticionConSesion>();
    const token: unknown = peticion.cookies?.[COOKIE_SESION];
    if (typeof token !== 'string' || token === '') throw new UnauthorizedException('Sesión requerida');

    let datos: TokenSesion;
    try {
      datos = await this.jwt.verifyAsync<TokenSesion>(token);
    } catch {
      throw new UnauthorizedException('Sesión vencida o no válida');
    }

    if (!datos.sid || !datos.sub || !datos.org) throw new UnauthorizedException('Sesión vencida o no válida');

    const usuario = await this.baseDatos.enOrganizacion(datos.org, async (m) => {
      const filas: { es_administrador_general: boolean; expira_en: Date }[] = await m.query(
        `SELECT u.es_administrador_general, s.expira_en
           FROM sesiones s
           JOIN usuarios u ON u.organizacion_id = s.organizacion_id AND u.id = s.usuario_id
           JOIN organizaciones o ON o.id = u.organizacion_id
          WHERE s.id = $1 AND s.usuario_id = $2
            AND s.cerrada_en IS NULL AND s.expira_en > now()
            AND u.activo AND o.activo`,
        [datos.sid, datos.sub],
      );
      if (filas.length === 0) return null;
      const permisos: { permiso_codigo: string }[] = await m.query(
        `SELECT permiso_codigo FROM usuario_permisos WHERE usuario_id = $1 ORDER BY permiso_codigo`,
        [datos.sub],
      );
      return {
        esAdministradorGeneral: filas[0].es_administrador_general,
        expiraEn: new Date(filas[0].expira_en),
        permisos: permisos.map((p) => p.permiso_codigo),
      };
    });
    if (!usuario) throw new UnauthorizedException('Sesión vencida o no válida');

    peticion.sesion = { sesionId: datos.sid, usuarioId: datos.sub, organizacionId: datos.org, ...usuario };
    return true;
  }
}
