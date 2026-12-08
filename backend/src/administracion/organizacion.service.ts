import { Injectable, NotFoundException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { Sesion } from '../auth/sesion';
import { registrarAuditoria } from '../comun/auditoria';
import { errorDeCampo } from '../comun/errores';
import { BaseDatosService } from '../contexto/base-datos.service';
import { OrganizacionDto } from './administracion.dto';

/** Tamaño máximo del logo (igual que la restricción ck_organizaciones_logo_tamano de V005). */
export const LOGO_MAX_BYTES = 512 * 1024;

export type TipoLogo = 'image/png' | 'image/jpeg' | 'image/webp';

export interface Contacto {
  telefono: string | null;
  whatsapp: string | null;
  correo: string | null;
  direccion: string | null;
  sitioWeb: string | null;
}

export interface ConfiguracionClinica {
  /** Presión intraocular: desactivada por defecto (C12). */
  presionIntraocular: boolean;
}

/** Lee la configuración clínica del jsonb de la óptica (valores por defecto si falta). */
export function configuracionClinica(configuracion: Record<string, unknown> | null | undefined): ConfiguracionClinica {
  const clinica = (configuracion?.clinica ?? {}) as Record<string, unknown>;
  return { presionIntraocular: clinica.presion_intraocular === true };
}

/** Reglas del total de la cotización. La real está pendiente de la dueña: solo "suma_ojos" existe, y NO está activa por defecto. */
export const REGLAS_TOTAL = ['suma_ojos'] as const;
export type ReglaTotal = (typeof REGLAS_TOTAL)[number];

export interface ConfiguracionCotizador {
  /** null = sin regla: el cotizador muestra solo el precio de cada ojo. */
  reglaTotal: ReglaTotal | null;
}

export function configuracionCotizador(configuracion: Record<string, unknown> | null | undefined): ConfiguracionCotizador {
  const cotizador = (configuracion?.cotizador ?? {}) as Record<string, unknown>;
  const regla = cotizador.regla_total;
  return { reglaTotal: (REGLAS_TOTAL as readonly unknown[]).includes(regla) ? (regla as ReglaTotal) : null };
}

/** Configuración de ventas (H8): prefijos opcionales del número de venta ("V-" → "V-000123") y de la orden de trabajo. */
export interface ConfiguracionVentas {
  prefijoNumero: string | null;
  prefijoOrden: string | null;
}

export function configuracionVentas(configuracion: Record<string, unknown> | null | undefined): ConfiguracionVentas {
  const ventas = (configuracion?.ventas ?? {}) as Record<string, unknown>;
  const texto = (x: unknown) => (typeof x === 'string' && x !== '' ? x : null);
  return { prefijoNumero: texto(ventas.prefijo_numero), prefijoOrden: texto(ventas.prefijo_orden) };
}

/**
 * Configuración de reportes (H10, E2): categoría cuyas unidades vendidas se muestran como
 * "monturas vendidas" (R4). null por defecto: sin tarjeta de monturas.
 */
export interface ConfiguracionReportes {
  categoriaMonturasId: string | null;
}

export function configuracionReportes(configuracion: Record<string, unknown> | null | undefined): ConfiguracionReportes {
  const reportes = (configuracion?.reportes ?? {}) as Record<string, unknown>;
  const id = reportes.categoria_monturas_id;
  return { categoriaMonturasId: typeof id === 'string' && id !== '' ? id : null };
}

export interface DatosOrganizacion {
  id: string;
  nombre: string;
  slug: string;
  sufijoUsuarios: string | null;
  /** Prefijo de los códigos internos del inventario (H5). */
  prefijoCodigos: string | null;
  contacto: Contacto;
  /** Configuración clínica (H6): secciones opcionales de la consulta. */
  clinica: ConfiguracionClinica;
  cotizador: ConfiguracionCotizador;
  ventas: ConfiguracionVentas;
  reportes: ConfiguracionReportes;
  logo: { tipo: TipoLogo; actualizadoEn: string } | null;
}

/**
 * Tipo real de la imagen según sus primeros bytes (no se confía en el nombre ni en el tipo que
 * declara el navegador). SVG no se acepta: puede llevar scripts.
 */
export function tipoDeImagen(contenido: Buffer): TipoLogo | null {
  if (contenido.length >= 8 && contenido.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (contenido.length >= 3 && contenido[0] === 0xff && contenido[1] === 0xd8 && contenido[2] === 0xff) return 'image/jpeg';
  if (contenido.length >= 12 && contenido.toString('ascii', 0, 4) === 'RIFF' && contenido.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

const texto = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);

/**
 * Configuración de la óptica de la sesión (permiso configuracion.administrar).
 * nalux_app no tiene UPDATE sobre organizaciones: los cambios pasan por las funciones
 * SECURITY DEFINER de V005, que solo tocan la fila de app_organizacion_actual()
 * (nombre, configuración y logo; nunca slug, activo ni otra óptica).
 * La lectura también está limitada por RLS a la propia óptica.
 */
@Injectable()
export class OrganizacionService {
  constructor(private readonly baseDatos: BaseDatosService) {}

  private get m(): EntityManager {
    return this.baseDatos.manager();
  }

  async datos(): Promise<DatosOrganizacion> {
    const [fila]: { id: string; nombre: string; slug: string; configuracion: Record<string, unknown>; logo_tipo: TipoLogo | null; logo_actualizado_en: Date | null }[] =
      await this.m.query(
        `SELECT id, nombre, slug, configuracion, logo_tipo, logo_actualizado_en
           FROM organizaciones WHERE id = app_organizacion_actual()`,
      );
    if (!fila) throw new NotFoundException('Óptica no encontrada');
    const contacto = (fila.configuracion.contacto ?? {}) as Record<string, unknown>;
    return {
      id: fila.id,
      nombre: fila.nombre,
      slug: fila.slug,
      sufijoUsuarios: texto(fila.configuracion.sufijo_usuarios),
      prefijoCodigos: texto(fila.configuracion.prefijo_codigos),
      contacto: {
        telefono: texto(contacto.telefono),
        whatsapp: texto(contacto.whatsapp),
        correo: texto(contacto.correo),
        direccion: texto(contacto.direccion),
        sitioWeb: texto(contacto.sitio_web),
      },
      clinica: configuracionClinica(fila.configuracion),
      cotizador: configuracionCotizador(fila.configuracion),
      ventas: configuracionVentas(fila.configuracion),
      reportes: configuracionReportes(fila.configuracion),
      logo: fila.logo_tipo && fila.logo_actualizado_en ? { tipo: fila.logo_tipo, actualizadoEn: new Date(fila.logo_actualizado_en).toISOString() } : null,
    };
  }

  async editar(sesion: Sesion, datos: OrganizacionDto): Promise<DatosOrganizacion> {
    const antes = await this.datos();
    const contacto = {
      telefono: datos.contacto.telefono ?? null,
      whatsapp: datos.contacto.whatsapp ?? null,
      correo: datos.contacto.correo ?? null,
      direccion: datos.contacto.direccion ?? null,
      sitio_web: datos.contacto.sitioWeb ?? null,
    };
    const configuracion: Record<string, unknown> = { sufijo_usuarios: datos.sufijoUsuarios ?? null, contacto };
    // El prefijo solo cambia si se envía (clientes anteriores a H5 no lo conocen).
    if (datos.prefijoCodigos !== undefined) configuracion.prefijo_codigos = datos.prefijoCodigos;
    // Igual con la configuración clínica (H6).
    if (datos.clinica !== undefined) configuracion.clinica = { presion_intraocular: datos.clinica.presionIntraocular };
    // Y con la regla del total del cotizador (H7).
    if (datos.cotizador !== undefined) configuracion.cotizador = { regla_total: datos.cotizador.reglaTotal ?? null };
    // Y con el prefijo del número de venta (H8).
    if (datos.ventas !== undefined) {
      // Si no viene el prefijo de la orden, se conserva el actual.
      configuracion.ventas = {
        prefijo_numero: datos.ventas.prefijoNumero ?? null,
        prefijo_orden: datos.ventas.prefijoOrden !== undefined ? (datos.ventas.prefijoOrden ?? null) : antes.ventas.prefijoOrden,
      };
    }
    // Y con la categoría de monturas de los reportes (H10): debe ser una categoría de la óptica.
    if (datos.reportes !== undefined) {
      const id = datos.reportes.categoriaMonturasId ?? null;
      if (id) {
        const [categoria] = await this.m.query('SELECT 1 FROM categorias WHERE id = $1', [id]);
        if (!categoria) throw errorDeCampo('reportes.categoriaMonturasId', 'Elige una categoría del inventario');
      }
      configuracion.reportes = { categoria_monturas_id: id };
    }
    await this.m.query('SELECT actualizar_organizacion_actual($1, $2::jsonb)', [datos.nombre, JSON.stringify(configuracion)]);

    const despues = await this.datos();
    const cambios: Record<string, { antes: unknown; despues: unknown }> = {};
    if (antes.nombre !== despues.nombre) cambios.nombre = { antes: antes.nombre, despues: despues.nombre };
    if (antes.sufijoUsuarios !== despues.sufijoUsuarios) cambios.sufijo_usuarios = { antes: antes.sufijoUsuarios, despues: despues.sufijoUsuarios };
    if (antes.prefijoCodigos !== despues.prefijoCodigos) cambios.prefijo_codigos = { antes: antes.prefijoCodigos, despues: despues.prefijoCodigos };
    if (antes.clinica.presionIntraocular !== despues.clinica.presionIntraocular) {
      cambios['clinica.presion_intraocular'] = { antes: antes.clinica.presionIntraocular, despues: despues.clinica.presionIntraocular };
    }
    if (antes.cotizador.reglaTotal !== despues.cotizador.reglaTotal) {
      cambios['cotizador.regla_total'] = { antes: antes.cotizador.reglaTotal, despues: despues.cotizador.reglaTotal };
    }
    if (antes.ventas.prefijoNumero !== despues.ventas.prefijoNumero) {
      cambios['ventas.prefijo_numero'] = { antes: antes.ventas.prefijoNumero, despues: despues.ventas.prefijoNumero };
    }
    if (antes.ventas.prefijoOrden !== despues.ventas.prefijoOrden) {
      cambios['ventas.prefijo_orden'] = { antes: antes.ventas.prefijoOrden, despues: despues.ventas.prefijoOrden };
    }
    if (antes.reportes.categoriaMonturasId !== despues.reportes.categoriaMonturasId) {
      cambios['reportes.categoria_monturas_id'] = { antes: antes.reportes.categoriaMonturasId, despues: despues.reportes.categoriaMonturasId };
    }
    for (const clave of Object.keys(antes.contacto) as (keyof Contacto)[]) {
      if (antes.contacto[clave] !== despues.contacto[clave]) cambios[`contacto.${clave}`] = { antes: antes.contacto[clave], despues: despues.contacto[clave] };
    }
    if (Object.keys(cambios).length) await registrarAuditoria(this.m, sesion, 'editar', 'organizacion', sesion.organizacionId, { cambios });
    return despues;
  }

  /** Categorías activas, para elegir la de monturas en Configuración (H10). */
  categorias(): Promise<{ id: string; nombre: string }[]> {
    return this.m.query('SELECT id, nombre FROM categorias WHERE activo ORDER BY nombre');
  }

  async guardarLogo(sesion: Sesion, contenido: Buffer | undefined): Promise<DatosOrganizacion> {
    if (!contenido || contenido.length === 0) throw errorDeCampo('logo', 'Elige una imagen para el logo');
    if (contenido.length > LOGO_MAX_BYTES) throw errorDeCampo('logo', 'El logo no puede pasar de 512 KB');
    const tipo = tipoDeImagen(contenido);
    if (!tipo) throw errorDeCampo('logo', 'El logo debe ser una imagen PNG, JPG o WebP');
    await this.m.query('SELECT guardar_logo_organizacion_actual($1, $2)', [contenido, tipo]);
    await registrarAuditoria(this.m, sesion, 'cambiar_logo', 'organizacion', sesion.organizacionId, { tipo, bytes: contenido.length });
    return this.datos();
  }

  async quitarLogo(sesion: Sesion): Promise<DatosOrganizacion> {
    const actual = await this.datos();
    if (actual.logo) {
      await this.m.query('SELECT guardar_logo_organizacion_actual(NULL, NULL)');
      await registrarAuditoria(this.m, sesion, 'quitar_logo', 'organizacion', sesion.organizacionId);
    }
    return this.datos();
  }

  /** Logo de la óptica de la sesión, o null si no tiene. */
  async logo(): Promise<{ contenido: Buffer; tipo: TipoLogo } | null> {
    const [fila]: { logo: Buffer | null; logo_tipo: TipoLogo | null }[] = await this.m.query(
      'SELECT logo, logo_tipo FROM organizaciones WHERE id = app_organizacion_actual()',
    );
    return fila?.logo && fila.logo_tipo ? { contenido: fila.logo, tipo: fila.logo_tipo } : null;
  }
}
