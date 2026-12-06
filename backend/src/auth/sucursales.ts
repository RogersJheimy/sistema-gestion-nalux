/**
 * Sucursales que un usuario puede elegir como "sucursal activa".
 *
 * - Activas (activo = true).
 * - Vigentes: sin fecha_fin o con fecha_fin desde hoy en adelante. Una campaña pasada sigue en la
 *   base y en los reportes, pero ya no se elige para trabajar (Roger, 06/12/2026, pendiente de
 *   validar con la dueña).
 * - El administrador general: todas las de su óptica. Los demás: las de usuario_sucursales.
 *
 * "Hoy" es la fecha en la zona horaria de la óptica (ZONA_HORARIA, por defecto America/La_Paz).
 * Las consultas corren dentro del contexto de organización: RLS deja fuera las de otras ópticas.
 */
import type { EntityManager } from 'typeorm';

export interface SucursalDisponible {
  id: string;
  nombre: string;
  tipo: 'sucursal' | 'campana';
}

export function zonaHoraria(): string {
  return process.env.ZONA_HORARIA?.trim() || 'America/La_Paz';
}

const VIGENTE = `s.activo AND (s.fecha_fin IS NULL OR s.fecha_fin >= (now() AT TIME ZONE $1)::date)`;

export async function sucursalesDisponibles(
  m: EntityManager,
  usuarioId: string,
  esAdministradorGeneral: boolean,
  soloId?: string,
): Promise<SucursalDisponible[]> {
  const params: unknown[] = [zonaHoraria()];
  let filtroId = '';
  if (soloId) {
    params.push(soloId);
    filtroId = ` AND s.id = $${params.length}`;
  }
  if (esAdministradorGeneral) {
    return m.query(`SELECT s.id, s.nombre, s.tipo FROM sucursales s WHERE ${VIGENTE}${filtroId} ORDER BY s.tipo, s.nombre`, params);
  }
  params.push(usuarioId);
  return m.query(
    `SELECT s.id, s.nombre, s.tipo
       FROM usuario_sucursales us
       JOIN sucursales s ON s.organizacion_id = us.organizacion_id AND s.id = us.sucursal_id
      WHERE us.usuario_id = $${params.length} AND ${VIGENTE}${filtroId}
      ORDER BY s.tipo, s.nombre`,
    params,
  );
}
