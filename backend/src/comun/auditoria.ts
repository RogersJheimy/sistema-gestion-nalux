import type { EntityManager } from 'typeorm';
import type { Sesion } from '../auth/sesion';

/**
 * Registra una acción en la tabla auditoria (solo se inserta; nadie la edita).
 * Corre con el EntityManager de la petición: misma transacción que el cambio auditado,
 * así que si el cambio se revierte, su registro de auditoría también.
 */
export async function registrarAuditoria(
  m: EntityManager,
  sesion: Sesion,
  accion: string,
  entidad: string,
  entidadId: string | null,
  detalle: Record<string, unknown> = {},
): Promise<void> {
  await m.query(
    `INSERT INTO auditoria (organizacion_id, usuario_id, accion, entidad, entidad_id, detalle)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [sesion.organizacionId, sesion.usuarioId, accion, entidad, entidadId, detalle],
  );
}
