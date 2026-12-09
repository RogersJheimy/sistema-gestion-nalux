import { Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import type { EntityManager } from 'typeorm';
import { tipoDeImagen } from '../administracion/organizacion.service';
import type { Sesion } from '../auth/sesion';
import { carpetaArchivos } from '../clinica/adjuntos.service';
import { registrarAuditoria } from '../comun/auditoria';
import { errorDeCampo } from '../comun/errores';
import { BaseDatosService } from '../contexto/base-datos.service';

/** Tamaño máximo de una imagen de la web (Next.js la optimiza al servirla). */
export const IMAGEN_WEB_MAX_BYTES = 5 * 1024 * 1024;
/** Fotos por producto. */
export const IMAGENES_POR_PRODUCTO = 8;

const EXTENSIONES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } as const;

export interface ImagenWeb {
  id: string;
  productoId: string | null;
  textoAlternativo: string | null;
  posicion: number;
  tipo: string;
  tamano: number;
  creadoEn: string;
}

const COLUMNAS = `id, producto_id AS "productoId", texto_alternativo AS "textoAlternativo", posicion,
  tipo_mime AS tipo, tamano, creado_en AS "creadoEn"`;

/**
 * Imágenes de la web: institucionales (producto_id NULL: hero, nosotros, promociones) y fotos de
 * productos. Archivos en ARCHIVOS_DIR/<organizacion>/web/<uuid>.<ext>, con la ruta generada por el
 * servidor. Se quitan con activo = false (el archivo se conserva).
 */
@Injectable()
export class ImagenesWebService {
  constructor(private readonly baseDatos: BaseDatosService) {}

  private get m(): EntityManager {
    return this.baseDatos.manager();
  }

  async listarInstitucionales(): Promise<ImagenWeb[]> {
    return this.m.query(`SELECT ${COLUMNAS} FROM web_imagenes WHERE producto_id IS NULL AND activo ORDER BY creado_en DESC`);
  }

  async listarDeProducto(productoId: string): Promise<ImagenWeb[]> {
    return this.m.query(`SELECT ${COLUMNAS} FROM web_imagenes WHERE producto_id = $1 AND activo ORDER BY posicion, creado_en`, [productoId]);
  }

  async subir(
    sesion: Sesion,
    archivo: { buffer: Buffer } | undefined,
    productoId: string | null,
    textoAlternativo: string | null,
  ): Promise<ImagenWeb> {
    if (!archivo || archivo.buffer.length === 0) throw errorDeCampo('archivo', 'Elige una imagen');
    if (archivo.buffer.length > IMAGEN_WEB_MAX_BYTES) throw errorDeCampo('archivo', 'La imagen no puede pasar de 5 MB');
    const tipo = tipoDeImagen(archivo.buffer);
    if (!tipo) throw errorDeCampo('archivo', 'La imagen debe ser JPG, PNG o WebP');

    let posicion = 0;
    if (productoId) {
      const [p]: { id: string }[] = await this.m.query('SELECT id FROM productos WHERE id = $1', [productoId]);
      if (!p) throw new NotFoundException('Producto no encontrado');
      const [{ cantidad, ultima }]: { cantidad: number; ultima: number }[] = await this.m.query(
        'SELECT count(*)::int AS cantidad, coalesce(max(posicion), -1)::int AS ultima FROM web_imagenes WHERE producto_id = $1 AND activo',
        [productoId],
      );
      if (cantidad >= IMAGENES_POR_PRODUCTO) throw errorDeCampo('archivo', `Un producto puede tener hasta ${IMAGENES_POR_PRODUCTO} fotos`);
      posicion = ultima + 1;
    }

    const id = randomUUID();
    const ruta = `${sesion.organizacionId}/web/${id}.${EXTENSIONES[tipo]}`;
    await this.m.query(
      `INSERT INTO web_imagenes (id, organizacion_id, producto_id, ruta, tipo_mime, tamano, texto_alternativo, posicion, creado_por)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [id, sesion.organizacionId, productoId, ruta, tipo, archivo.buffer.length, textoAlternativo, posicion, sesion.usuarioId],
    );
    // Primero la fila; si falla la escritura del archivo, la transacción se revierte.
    const destino = rutaAbsoluta(ruta);
    await mkdir(dirname(destino), { recursive: true });
    await writeFile(destino, archivo.buffer);
    await registrarAuditoria(this.m, sesion, 'subir_imagen', 'web_imagen', id, { producto_id: productoId, tipo, bytes: archivo.buffer.length });
    const [imagen]: ImagenWeb[] = await this.m.query(`SELECT ${COLUMNAS} FROM web_imagenes WHERE id = $1`, [id]);
    return imagen;
  }

  async editar(sesion: Sesion, id: string, textoAlternativo: string | null): Promise<ImagenWeb> {
    const imagen = primeraFila<ImagenWeb>(
      await this.m.query(`UPDATE web_imagenes SET texto_alternativo = $2 WHERE id = $1 AND activo RETURNING ${COLUMNAS}`, [id, textoAlternativo]),
    );
    if (!imagen) throw new NotFoundException('Imagen no encontrada');
    await registrarAuditoria(this.m, sesion, 'editar_imagen', 'web_imagen', id);
    return imagen;
  }

  /** Quita una imagen. Si la usa el contenido o una promoción, deja de mostrarse allí. */
  async quitar(sesion: Sesion, id: string): Promise<void> {
    const filas = await this.m.query('UPDATE web_imagenes SET activo = false WHERE id = $1 AND activo RETURNING id', [id]);
    if (!primeraFila(filas)) throw new NotFoundException('Imagen no encontrada');
    await registrarAuditoria(this.m, sesion, 'quitar_imagen', 'web_imagen', id);
  }

  /** Sube o baja una foto de un producto en su galería (la primera es la portada). */
  async mover(sesion: Sesion, productoId: string, id: string, direccion: 'arriba' | 'abajo'): Promise<ImagenWeb[]> {
    const fotos = await this.listarDeProducto(productoId);
    const i = fotos.findIndex((f) => f.id === id);
    if (i < 0) throw new NotFoundException('Imagen no encontrada');
    const j = direccion === 'arriba' ? i - 1 : i + 1;
    if (j >= 0 && j < fotos.length) {
      [fotos[i], fotos[j]] = [fotos[j], fotos[i]];
      for (const [posicion, f] of fotos.entries()) {
        await this.m.query('UPDATE web_imagenes SET posicion = $2 WHERE id = $1', [f.id, posicion]);
      }
      await registrarAuditoria(this.m, sesion, 'ordenar_imagenes', 'producto', productoId);
    }
    return this.listarDeProducto(productoId);
  }

  /** Comprueba que un id sea una imagen institucional activa de la óptica (para el contenido y las promociones). */
  async exigirInstitucional(id: string | null, campo: string): Promise<void> {
    if (!id) return;
    const [i]: { id: string }[] = await this.m.query('SELECT id FROM web_imagenes WHERE id = $1 AND producto_id IS NULL AND activo', [id]);
    if (!i) throw errorDeCampo(campo, 'La imagen elegida no existe o fue quitada');
  }

  /**
   * Archivo de una imagen activa. `soloPublicada`: las fotos de productos solo si el producto
   * está publicado y activo (lo usa la web pública).
   */
  async leer(id: string, soloPublicada: boolean): Promise<{ contenido: Buffer; tipo: string }> {
    const [i]: { ruta: string; tipo: string }[] = await this.m.query(
      `SELECT w.ruta, w.tipo_mime AS tipo
         FROM web_imagenes w
         LEFT JOIN productos p ON p.organizacion_id = w.organizacion_id AND p.id = w.producto_id
        WHERE w.id = $1 AND w.activo
          AND ($2::boolean IS FALSE OR w.producto_id IS NULL OR (p.publicado_web AND p.activo))`,
      [id, soloPublicada],
    );
    if (!i) throw new NotFoundException('Imagen no encontrada');
    try {
      return { contenido: await readFile(rutaAbsoluta(i.ruta)), tipo: i.tipo };
    } catch {
      throw new NotFoundException('El archivo de la imagen no está en el servidor');
    }
  }
}

/** UPDATE … RETURNING con TypeORM devuelve [filas, cantidad]. */
export function primeraFila<T>(resultado: unknown): T | undefined {
  if (Array.isArray(resultado) && Array.isArray(resultado[0])) return resultado[0][0] as T | undefined;
  return (resultado as T[])[0];
}

function rutaAbsoluta(ruta: string): string {
  const base = carpetaArchivos();
  const absoluta = resolve(base, ruta);
  if (!absoluta.startsWith(base + sep)) throw new NotFoundException('Imagen no encontrada');
  return absoluta;
}
