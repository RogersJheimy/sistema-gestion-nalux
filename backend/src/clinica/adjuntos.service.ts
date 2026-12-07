import { Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import type { EntityManager } from 'typeorm';
import { tipoDeImagen } from '../administracion/organizacion.service';
import type { Sesion } from '../auth/sesion';
import { registrarAuditoria } from '../comun/auditoria';
import { errorDeCampo, errorPostgres } from '../comun/errores';
import { BaseDatosService } from '../contexto/base-datos.service';
import { ConsultasService } from './consultas.service';

/** Tamaño máximo de una foto (esquema de lámpara, fondo de ojo, receta externa). */
export const ADJUNTO_MAX_BYTES = 5 * 1024 * 1024;

const EXTENSIONES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } as const;

/**
 * Carpeta de archivos (C11): fuera de git y fuera de la carpeta pública del frontend.
 * Solo la API la sirve, después de comprobar permiso y óptica. Debe incluirse en los respaldos (H11).
 */
export function carpetaArchivos(): string {
  return resolve(process.env.ARCHIVOS_DIR?.trim() || resolve(process.cwd(), '..', 'almacen'));
}

/**
 * Fotos de una consulta. La ruta guardada es relativa (`organizacion/consulta/uuid.ext`)
 * y la genera el servidor: nunca sale del nombre que envía el cliente.
 * - Se pueden subir en borrador y también en una consulta cerrada (registro posterior).
 * - Solo se quitan (activo = false) mientras la consulta es borrador; el archivo se conserva.
 */
@Injectable()
export class AdjuntosService {
  constructor(
    private readonly baseDatos: BaseDatosService,
    private readonly consultas: ConsultasService,
  ) {}

  private get m(): EntityManager {
    return this.baseDatos.manager();
  }

  async subir(
    sesion: Sesion,
    consultaId: string,
    archivo: { buffer: Buffer; originalname?: string } | undefined,
    descripcion: string | null | undefined,
  ) {
    const [c]: { id: string }[] = await this.m.query('SELECT id FROM consultas WHERE id = $1', [consultaId]);
    if (!c) throw new NotFoundException('Consulta no encontrada');
    if (!archivo || archivo.buffer.length === 0) throw errorDeCampo('archivo', 'Elige una foto');
    if (archivo.buffer.length > ADJUNTO_MAX_BYTES) throw errorDeCampo('archivo', 'La foto no puede pasar de 5 MB');
    const tipoMime = tipoDeImagen(archivo.buffer);
    if (!tipoMime) throw errorDeCampo('archivo', 'La foto debe ser una imagen JPG, PNG o WebP');

    const id = randomUUID();
    const ruta = `${sesion.organizacionId}/${consultaId}/${id}.${EXTENSIONES[tipoMime]}`;
    const nombre = (archivo.originalname ?? 'foto').replace(/[\\/\u0000-\u001f]/g, '_').slice(0, 200) || 'foto';
    await this.m.query(
      `INSERT INTO consulta_adjuntos (id, organizacion_id, consulta_id, nombre_original, tipo, tamano, ruta, descripcion, subido_por)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [id, sesion.organizacionId, consultaId, nombre, tipoMime, archivo.buffer.length, ruta, descripcion ?? null, sesion.usuarioId],
    );
    // Primero la fila (si falla, no queda archivo huérfano); si falla la escritura, la transacción se revierte.
    const destino = this.rutaAbsoluta(ruta);
    await mkdir(dirname(destino), { recursive: true });
    await writeFile(destino, archivo.buffer);
    await registrarAuditoria(this.m, sesion, 'subir_adjunto', 'consulta', consultaId, { adjunto_id: id, tipo: tipoMime, bytes: archivo.buffer.length });
    return this.consultas.ficha(sesion, consultaId, false);
  }

  /** Devuelve la foto (auditado como ver_adjunto). 404 si no es de la óptica o está quitada. */
  async leer(sesion: Sesion, consultaId: string, adjuntoId: string): Promise<{ contenido: Buffer; tipo: string; nombre: string }> {
    const [a]: { ruta: string; tipo: string; nombre_original: string }[] = await this.m.query(
      'SELECT ruta, tipo, nombre_original FROM consulta_adjuntos WHERE id = $1 AND consulta_id = $2 AND activo',
      [adjuntoId, consultaId],
    );
    if (!a) throw new NotFoundException('Foto no encontrada');
    let contenido: Buffer;
    try {
      contenido = await readFile(this.rutaAbsoluta(a.ruta));
    } catch {
      throw new NotFoundException('El archivo de la foto no está en el servidor');
    }
    await registrarAuditoria(this.m, sesion, 'ver_adjunto', 'consulta', consultaId, { adjunto_id: adjuntoId });
    return { contenido, tipo: a.tipo, nombre: a.nombre_original };
  }

  /** Quita una foto de un borrador (solo quien lo abrió o la administradora general). */
  async quitar(sesion: Sesion, consultaId: string, adjuntoId: string) {
    await this.consultas.borradorPropio(sesion, consultaId);
    const [a]: { id: string }[] = await this.m.query(
      'SELECT id FROM consulta_adjuntos WHERE id = $1 AND consulta_id = $2 AND activo',
      [adjuntoId, consultaId],
    );
    if (!a) throw new NotFoundException('Foto no encontrada');
    try {
      await this.m.query('UPDATE consulta_adjuntos SET activo = false, actualizado_en = now() WHERE id = $1', [adjuntoId]);
    } catch (e) {
      if (errorPostgres(e).codigo === 'NX002') throw this.consultas.cerrada();
      throw e;
    }
    await registrarAuditoria(this.m, sesion, 'quitar_adjunto', 'consulta', consultaId, { adjunto_id: adjuntoId });
    return this.consultas.ficha(sesion, consultaId, false);
  }

  /** Ruta dentro de la carpeta de archivos; nunca fuera de ella. */
  private rutaAbsoluta(ruta: string): string {
    const base = carpetaArchivos();
    const absoluta = resolve(base, ruta);
    if (!absoluta.startsWith(base + sep)) throw new NotFoundException('Foto no encontrada');
    return absoluta;
  }
}
