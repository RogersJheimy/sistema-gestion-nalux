import { BadRequestException, ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { ValidationError } from 'class-validator';
import * as cookieParser from 'cookie-parser';
import { FiltroErroresBase } from './comun/filtro-errores-base';
import type { NextFunction, Request, Response } from 'express';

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

/**
 * Encabezados de seguridad de todas las respuestas de la API (JSON, imágenes y PDF).
 * Sin dependencias: lo mismo que haría helmet para una API. La política de contenido solo
 * impide que la API se incruste en marcos; el PDF de la receta se sigue abriendo en el navegador.
 * HSTS solo en producción (en local no hay HTTPS); Nginx también lo envía.
 */
export function encabezadosSeguridad(_peticion: Request, respuesta: Response, siguiente: NextFunction): void {
  respuesta.setHeader('X-Content-Type-Options', 'nosniff');
  respuesta.setHeader('X-Frame-Options', 'DENY');
  respuesta.setHeader('Content-Security-Policy', "frame-ancestors 'none'");
  respuesta.setHeader('Referrer-Policy', 'no-referrer');
  respuesta.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  respuesta.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  if (process.env.NODE_ENV === 'production') {
    respuesta.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  siguiente();
}

/** Configuración común de la app, usada por main.ts y por las pruebas e2e. */
export function configurarApp(app: NestExpressApplication): void {
  app.setGlobalPrefix('api');
  app.set('trust proxy', confianzaProxy());
  app.disable('x-powered-by');
  app.use(encabezadosSeguridad);
  // Límite del cuerpo JSON (el borrador completo de una consulta es el más grande). Los archivos
  // tienen sus propios límites en Multer (logo 512 KB, fotos y comprobantes 5 MB, cargas masivas).
  app.useBodyParser('json', { limit: '1mb' });
  // Sin analizador urlencoded: la API solo recibe JSON y multipart (revisión general B5).
  app.use(cookieParser());
  // Solo el origen del sistema puede llamar a la API con la cookie (en producción, el dominio).
  app.enableCors({ origin: process.env.WEB_ORIGIN ?? 'http://localhost:3000', credentials: true });
  app.useGlobalFilters(new FiltroErroresBase());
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
