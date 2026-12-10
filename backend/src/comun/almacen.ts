import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';

/**
 * Carpeta de archivos (ARCHIVOS_DIR): fotos clínicas, comprobantes de caja e imágenes de la web.
 * Un solo lugar para las rutas y la escritura (revisión general M7 y B1). Las rutas relativas
 * las genera siempre el backend (`<organizacion>/<carpeta>/<uuid>.<ext>`); nunca vienen del
 * cliente. Al publicar, esta carpeta entra en los respaldos junto con la base.
 */
export function carpetaArchivos(): string {
  return resolve(process.env.ARCHIVOS_DIR?.trim() || resolve(process.cwd(), '..', 'almacen'));
}

/** Ruta absoluta dentro de la carpeta de archivos, o null si la ruta saldría de ella. */
export function rutaEnAlmacen(ruta: string): string | null {
  const base = carpetaArchivos();
  const absoluta = resolve(base, ruta);
  return absoluta.startsWith(base + sep) ? absoluta : null;
}

/** Contenido de un archivo guardado, o null si la ruta no es válida o el archivo no está. */
export async function leerDelAlmacen(ruta: string): Promise<Buffer | null> {
  const absoluta = rutaEnAlmacen(ruta);
  if (!absoluta) return null;
  try {
    return await readFile(absoluta);
  } catch {
    return null;
  }
}

/**
 * Escribe el archivo y ejecuta `despues` (auditoría, lecturas). Si `despues` falla, el archivo se
 * borra antes de propagar el error: la transacción revierte la fila y no queda un archivo
 * huérfano. Se llama después de insertar la fila, para que un error de la base no deje archivo.
 */
export async function guardarEnAlmacen<T>(ruta: string, contenido: Buffer, despues: () => Promise<T>): Promise<T> {
  const absoluta = rutaEnAlmacen(ruta);
  if (!absoluta) throw new Error(`Ruta de archivo fuera de ARCHIVOS_DIR: ${ruta}`);
  await mkdir(dirname(absoluta), { recursive: true });
  await writeFile(absoluta, contenido);
  try {
    return await despues();
  } catch (e) {
    await unlink(absoluta).catch(() => undefined);
    throw e;
  }
}
