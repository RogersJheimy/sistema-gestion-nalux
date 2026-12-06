import { Body, Controller, Get, HttpCode, Patch, Post, Req, Res } from '@nestjs/common';
import type { CookieOptions, Request, Response } from 'express';
import { AuthService, DatosConexion } from './auth.service';
import { Publico } from './decoradores';
import { IngresarDto } from './ingresar.dto';
import { PreferenciasDto } from './preferencias.dto';
import { COOKIE_SESION, DURACION_SESION_SEGUNDOS, PeticionConSesion } from './sesion';

function opcionesCookie(): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
  };
}

/** IP real del cliente (Express la resuelve según TRUST_PROXY) y navegador. */
function conexionDe(peticion: Request): DatosConexion {
  return { ip: peticion.ip ?? null, agenteUsuario: peticion.get('user-agent') ?? null };
}

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  /** POST /api/auth/ingresar  { identificador, contrasena } → cookie httpOnly con la sesión. */
  @Publico()
  @Post('ingresar')
  @HttpCode(200)
  async ingresar(@Body() cuerpo: IngresarDto, @Req() peticion: Request, @Res({ passthrough: true }) respuesta: Response) {
    const token = await this.auth.ingresar(cuerpo.identificador, cuerpo.contrasena, conexionDe(peticion));
    respuesta.cookie(COOKIE_SESION, token, { ...opcionesCookie(), maxAge: DURACION_SESION_SEGUNDOS * 1000 });
    return { ok: true };
  }

  /** POST /api/auth/salir → cierra la sesión en la base y borra la cookie. Público para poder borrar una cookie vencida. */
  @Publico()
  @Post('salir')
  @HttpCode(200)
  async salir(@Req() peticion: Request, @Res({ passthrough: true }) respuesta: Response) {
    await this.auth.salir(peticion.cookies?.[COOKIE_SESION], conexionDe(peticion));
    respuesta.clearCookie(COOKIE_SESION, opcionesCookie());
    return { ok: true };
  }
}

/** GET /api/sesion → usuario, óptica, sucursales, permisos y vencimiento de la sesión actual. Solo exige sesión. */
@Controller('sesion')
export class SesionController {
  constructor(private readonly auth: AuthService) {}

  @Get()
  sesion(@Req() peticion: PeticionConSesion) {
    return this.auth.datosSesion(peticion.sesion!);
  }

  /** PATCH /api/sesion/preferencias  { tema?, menuReducido? } → preferencias guardadas. Solo las del propio usuario. */
  @Patch('preferencias')
  preferencias(@Req() peticion: PeticionConSesion, @Body() cuerpo: PreferenciasDto) {
    return this.auth.guardarPreferencias(peticion.sesion!, cuerpo);
  }
}
