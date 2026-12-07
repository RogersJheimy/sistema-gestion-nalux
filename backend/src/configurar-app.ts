import { BadRequestException, ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { ValidationError } from 'class-validator';
import * as cookieParser from 'cookie-parser';

/**
 * TRUST_PROXY: qué proxies pueden informar la IP real del cliente (X-Forwarded-For).
 * Por defecto "loopback": en local las peticiones llegan reenviadas por Next.js desde
 * la misma máquina. Sin esto, todas las peticiones parecerían venir de 127.0.0.1 y el
 * límite de intentos por IP bloquearía a todos a la vez. Valores: "false", un número
 * de saltos, o una lista de direcciones/subredes ("loopback, 10.0.0.0/8").
 */
function confianzaProxy(): boolean | number | string {
  const valor = process.env.TRUST_PROXY?.trim();
  if (!valor) return 'loopback';
  if (valor === 'false') return false;
  if (/^\d+$/.test(valor)) return Number(valor);
  return valor;
}

/** Mensajes de validación en español: { message: 'texto', errores: [{ campo, mensajes }] }. */
function errorDeValidacion(errores: ValidationError[]): BadRequestException {
  // Los objetos anidados (p. ej. las variantes de un producto) traen sus errores en `children`:
  // se aplanan con la ruta completa ("variantes.0.precioVenta") para mostrarlos junto a su campo.
  const aplanar = (lista: ValidationError[], prefijo = ''): { campo: string; mensajes: string[] }[] =>
    lista.flatMap((e) => {
      const campo = prefijo + e.property;
      const propios = Object.entries(e.constraints ?? {}).map(([regla, texto]) =>
        regla === 'whitelistValidation' ? `El campo "${e.property}" no está permitido` : texto,
      );
      const hijos = aplanar(e.children ?? [], `${campo}.`);
      return propios.length > 0 || hijos.length === 0 ? [{ campo, mensajes: propios }, ...hijos] : hijos;
    });
  const lista = aplanar(errores);
  const mensaje = lista.flatMap((e) => e.mensajes).join('. ') || 'Datos no válidos';
  return new BadRequestException({ statusCode: 400, error: 'Datos no válidos', message: mensaje, errores: lista });
}

/** Configuración común de la app, usada por main.ts y por las pruebas e2e. */
export function configurarApp(app: NestExpressApplication): void {
  app.setGlobalPrefix('api');
  app.set('trust proxy', confianzaProxy());
  app.use(cookieParser());
  app.enableCors({ origin: process.env.WEB_ORIGIN ?? 'http://localhost:3000', credentials: true });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      stopAtFirstError: true,
      exceptionFactory: errorDeValidacion,
    }),
  );
}
