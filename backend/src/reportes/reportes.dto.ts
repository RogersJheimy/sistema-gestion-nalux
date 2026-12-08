import { IsIn, IsOptional, IsUUID, Matches } from 'class-validator';
import { FORMATOS_EXPORTACION, type FormatoExportacion } from '../comun/exportacion';

const FORMATO_FECHA = /^\d{4}-\d{2}-\d{2}$/;

export const AGRUPACIONES = ['dia', 'mes', 'anio'] as const;
export type Agrupacion = (typeof AGRUPACIONES)[number];

export const REPORTES = ['ventas', 'usuarios', 'productos', 'pacientes', 'stock-valorizado'] as const;
export type NombreReporte = (typeof REPORTES)[number];

/**
 * Filtros combinables de los reportes (R1): sucursal o campaña (R2), usuario y rango de fechas
 * libre. Sin fechas: del primer día del mes actual a hoy (hora de La Paz).
 */
export class ConsultaReporteDto {
  @Matches(FORMATO_FECHA, { message: 'La fecha "desde" debe tener el formato AAAA-MM-DD' })
  @IsOptional()
  desde?: string;

  @Matches(FORMATO_FECHA, { message: 'La fecha "hasta" debe tener el formato AAAA-MM-DD' })
  @IsOptional()
  hasta?: string;

  @IsUUID('all', { message: 'La sucursal no es válida' })
  @IsOptional()
  sucursalId?: string;

  /** Vendedor (ventas, rendimiento, productos) o quien registró al paciente (pacientes). */
  @IsUUID('all', { message: 'El usuario no es válido' })
  @IsOptional()
  usuarioId?: string;

  @IsUUID('all', { message: 'La categoría no es válida' })
  @IsOptional()
  categoriaId?: string;

  @IsIn(AGRUPACIONES, { message: 'La agrupación debe ser "dia", "mes" o "anio"' })
  @IsOptional()
  agrupacion?: Agrupacion;
}

export class ExportarReporteDto extends ConsultaReporteDto {
  @IsIn(FORMATOS_EXPORTACION, { message: 'El formato debe ser "xlsx" o "pdf"' })
  formato: FormatoExportacion;
}
