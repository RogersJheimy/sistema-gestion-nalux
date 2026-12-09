import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import { hoyEnZona } from '../pacientes/pacientes.service';
import { BaseDatosService } from '../contexto/base-datos.service';
import { ImagenesWebService } from './imagenes-web.service';
import { contenidoVacio } from './web.service';
import type { ConsultaCatalogoPublicoDto } from './web.dto';

export const PRODUCTOS_POR_PAGINA = 24;

const PRODUCTO_PUBLICADO = `p.publicado_web AND p.activo AND c.activo`;

const DESDE_PRODUCTOS = `productos p
  JOIN categorias c ON c.organizacion_id = p.organizacion_id AND c.id = p.categoria_id
  LEFT JOIN catalogo_valores tm ON tm.organizacion_id = p.organizacion_id AND tm.id = p.tipo_montura_id AND tm.activo
  LEFT JOIN catalogo_valores mat ON mat.organizacion_id = p.organizacion_id AND mat.id = p.material_id AND mat.activo
  LEFT JOIN catalogo_valores mk ON mk.organizacion_id = p.organizacion_id AND mk.id = p.marca_id AND mk.activo`;

/**
 * Solo columnas públicas: nunca costos, stock, códigos internos, proveedores ni datos de quien
 * registró. El precio de venta sale solo si la óptica marcó "mostrar precio".
 */
const COLUMNAS_PRODUCTO = `p.id, coalesce(p.nombre_web, p.descripcion) AS nombre, c.nombre AS categoria,
  tm.nombre AS tipo, mat.nombre AS material, mk.nombre AS marca,
  CASE WHEN p.mostrar_precio_web THEN (SELECT min(v.precio_venta) FROM variantes v WHERE v.producto_id = p.id AND v.activo) END AS "precioDesde",
  CASE WHEN p.mostrar_precio_web THEN (SELECT max(v.precio_venta) FROM variantes v WHERE v.producto_id = p.id AND v.activo) END AS "precioHasta",
  (SELECT w.id FROM web_imagenes w WHERE w.producto_id = p.id AND w.activo ORDER BY w.posicion, w.creado_en LIMIT 1) AS "imagenId",
  coalesce((SELECT array_agg(DISTINCT cv.nombre ORDER BY cv.nombre) FROM variantes v
             JOIN catalogo_valores cv ON cv.organizacion_id = v.organizacion_id AND cv.id = v.color_id AND cv.activo
            WHERE v.producto_id = p.id AND v.activo), '{}') AS colores`;

export interface ProductoPublico {
  id: string;
  nombre: string;
  categoria: string;
  tipo: string | null;
  material: string | null;
  marca: string | null;
  precioDesde: number | null;
  precioHasta: number | null;
  imagenId: string | null;
  colores: string[];
}

interface Opcion {
  id: string;
  nombre: string;
}

/**
 * Web pública (sin sesión). La óptica la fija el servidor con WEB_ORGANIZACION (slug), nunca
 * el visitante; después todo corre con app.organizacion_actual de esa óptica y RLS.
 */
@Injectable()
export class WebPublicoService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly baseDatos: BaseDatosService,
    private readonly imagenes: ImagenesWebService,
  ) {}

  private async enWeb<T>(trabajo: (m: EntityManager) => Promise<T>): Promise<T> {
    const slug = process.env.WEB_ORGANIZACION?.trim();
    if (!slug) throw new NotFoundException('La web no está configurada');
    const [{ id }]: { id: string | null }[] = await this.dataSource.query('SELECT organizacion_web($1) AS id', [slug]);
    if (!id) throw new NotFoundException('La web no está configurada');
    return this.baseDatos.enOrganizacion(id, trabajo);
  }

  /** Contenido institucional, promociones vigentes y filtros del catálogo. */
  sitio() {
    return this.enWeb(async (m) => {
      const [org]: { nombre: string; contacto: Record<string, unknown> | null }[] = await m.query(
        `SELECT nombre, configuracion -> 'contacto' AS contacto FROM organizaciones WHERE id = app_organizacion_actual()`,
      );
      const [fila]: { contenido: Record<string, any> }[] = await m.query('SELECT contenido FROM web_contenido');
      const contenido: Record<string, any> = { ...contenidoVacio(), ...(fila?.contenido ?? {}) };

      // Imágenes quitadas después de elegirlas: dejan de mostrarse.
      const activas = new Set(((await m.query('SELECT id FROM web_imagenes WHERE producto_id IS NULL AND activo')) as Opcion[]).map((i) => i.id));
      for (const seccion of ['heroe', 'nosotros', 'catalogo']) {
        if (contenido[seccion]?.imagenId && !activas.has(contenido[seccion].imagenId)) contenido[seccion] = { ...contenido[seccion], imagenId: null };
      }
      // Sin WhatsApp propio de la web, el de Configuración de la óptica.
      if (!contenido.contacto?.whatsapp && typeof org?.contacto?.whatsapp === 'string') {
        const digitos = org.contacto.whatsapp.replace(/\D/g, '');
        if (digitos.length >= 8 && digitos.length <= 15) contenido.contacto = { ...contenido.contacto, whatsapp: digitos };
      }

      const hoy = hoyEnZona();
      const promociones = await m.query(
        `SELECT id, titulo, descripcion, condiciones,
                to_char(vigente_desde, 'YYYY-MM-DD') AS "vigenteDesde", to_char(vigente_hasta, 'YYYY-MM-DD') AS "vigenteHasta",
                CASE WHEN imagen_id IN (SELECT id FROM web_imagenes WHERE activo) THEN imagen_id END AS "imagenId",
                mostrar_cuenta_regresiva AS "mostrarCuentaRegresiva"
           FROM promociones
          WHERE activo AND vigente_desde <= $1::date AND vigente_hasta >= $1::date
          ORDER BY vigente_hasta, titulo`,
        [hoy],
      );
      return { nombre: org?.nombre ?? '', hoy, contenido, promociones, filtros: await this.filtros(m) };
    });
  }

  /** Catálogo publicado con filtros (ids de los catálogos de la óptica) y páginas de 24. */
  productos(consulta: ConsultaCatalogoPublicoDto) {
    return this.enWeb(async (m) => {
      const condiciones = [PRODUCTO_PUBLICADO];
      const parametros: unknown[] = [];
      const agregar = (sql: (n: number) => string, valor?: string) => {
        if (!valor) return;
        parametros.push(valor);
        condiciones.push(sql(parametros.length));
      };
      agregar((n) => `p.categoria_id = $${n}`, consulta.categoria);
      agregar((n) => `p.tipo_montura_id = $${n}`, consulta.tipo);
      agregar((n) => `p.material_id = $${n}`, consulta.material);
      agregar((n) => `EXISTS (SELECT 1 FROM variantes v WHERE v.producto_id = p.id AND v.activo AND v.color_id = $${n})`, consulta.color);

      const where = condiciones.join(' AND ');
      const [{ total }]: { total: number }[] = await m.query(`SELECT count(*)::int AS total FROM ${DESDE_PRODUCTOS} WHERE ${where}`, parametros);
      const paginas = Math.max(1, Math.ceil(total / PRODUCTOS_POR_PAGINA));
      const pagina = Math.min(Math.max(1, Number(consulta.pagina ?? 1)), paginas);
      const n = parametros.length;
      const datos: ProductoPublico[] = (
        await m.query(
          `SELECT ${COLUMNAS_PRODUCTO} FROM ${DESDE_PRODUCTOS} WHERE ${where}
            ORDER BY p.creado_en DESC, p.id LIMIT $${n + 1} OFFSET $${n + 2}`,
          [...parametros, PRODUCTOS_POR_PAGINA, (pagina - 1) * PRODUCTOS_POR_PAGINA],
        )
      ).map(aNumeros);
      return { datos, total, pagina, paginas };
    });
  }

  /** Detalle de un producto publicado con su galería. 404 si no está publicado o es de otra óptica. */
  producto(id: string) {
    return this.enWeb(async (m) => {
      const [p] = await m.query(
        `SELECT ${COLUMNAS_PRODUCTO}, p.descripcion_web AS descripcion FROM ${DESDE_PRODUCTOS} WHERE p.id = $1 AND ${PRODUCTO_PUBLICADO}`,
        [id],
      );
      if (!p) throw new NotFoundException('Producto no encontrado');
      const fotos: { id: string; textoAlternativo: string | null }[] = await m.query(
        `SELECT id, texto_alternativo AS "textoAlternativo" FROM web_imagenes WHERE producto_id = $1 AND activo ORDER BY posicion, creado_en`,
        [id],
      );
      return { ...aNumeros(p), descripcion: p.descripcion as string | null, fotos };
    });
  }

  /** Ids publicados (para el mapa del sitio). */
  idsPublicados() {
    return this.enWeb(async (m) => {
      const filas: { id: string; actualizado: string }[] = await m.query(
        `SELECT p.id, p.actualizado_en AS actualizado FROM ${DESDE_PRODUCTOS} WHERE ${PRODUCTO_PUBLICADO} ORDER BY p.creado_en DESC LIMIT 5000`,
      );
      return filas;
    });
  }

  imagen(id: string) {
    return this.enWeb(() => this.imagenes.leer(id, true));
  }

  /** Solo las opciones que tienen al menos un producto publicado. */
  private async filtros(m: EntityManager) {
    const consulta = (columna: string, tabla = 'catalogo_valores') =>
      m.query(
        `SELECT DISTINCT x.id, x.nombre FROM ${DESDE_PRODUCTOS}
           JOIN ${tabla} x ON x.organizacion_id = p.organizacion_id AND x.id = ${columna} AND x.activo
          WHERE ${PRODUCTO_PUBLICADO} ORDER BY x.nombre`,
      ) as Promise<Opcion[]>;
    const colores: Opcion[] = await m.query(
      `SELECT DISTINCT cv.id, cv.nombre FROM ${DESDE_PRODUCTOS}
         JOIN variantes v ON v.organizacion_id = p.organizacion_id AND v.producto_id = p.id AND v.activo
         JOIN catalogo_valores cv ON cv.organizacion_id = v.organizacion_id AND cv.id = v.color_id AND cv.activo
        WHERE ${PRODUCTO_PUBLICADO} ORDER BY cv.nombre`,
    );
    return {
      categorias: await consulta('p.categoria_id', 'categorias'),
      tipos: await consulta('p.tipo_montura_id'),
      materiales: await consulta('p.material_id'),
      colores,
    };
  }
}

function aNumeros<T extends { precioDesde: unknown; precioHasta: unknown }>(p: T): T {
  return {
    ...p,
    precioDesde: p.precioDesde === null ? null : Number(p.precioDesde),
    precioHasta: p.precioHasta === null ? null : Number(p.precioHasta),
  };
}
