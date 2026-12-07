import { IsBoolean, IsIn, IsOptional } from 'class-validator';
import { ConsultaPaginadaDto } from './paginacion';

/** Cuerpo de PATCH /…/:id/estado → desactivar o reactivar (nunca se borra). */
export class EstadoDto {
  @IsBoolean({ message: 'activo debe ser verdadero o falso' })
  activo: boolean;
}

export const ESTADOS_FILTRO = ['activos', 'inactivos', 'todos'] as const;
export type EstadoFiltro = (typeof ESTADOS_FILTRO)[number];

/** Listado paginado con filtro de estado (activos por defecto). */
export class ConsultaConEstadoDto extends ConsultaPaginadaDto {
  @IsIn(ESTADOS_FILTRO, { message: 'El estado debe ser "activos", "inactivos" o "todos"' })
  @IsOptional()
  estado?: EstadoFiltro;
}

/** Condición SQL del filtro de estado sobre la columna indicada (sin parámetros del cliente). */
export function condicionEstado(columna: string, estado: EstadoFiltro | undefined): string | null {
  const e = estado ?? 'activos';
  if (e === 'activos') return columna;
  if (e === 'inactivos') return `NOT ${columna}`;
  return null;
}
