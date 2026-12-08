import { Transform } from 'class-transformer';
import { IsIn, IsNotEmpty, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength } from 'class-validator';
import { FORMATOS_EXPORTACION, type FormatoExportacion } from '../comun/exportacion';
import { limpiar, limpiarOpcional } from '../comun/limpieza';
import { ConsultaPaginadaDto } from '../comun/paginacion';
import { FORMATO_MONTO } from '../ventas/ventas.dto';

const FORMATO_FECHA = /^\d{4}-\d{2}-\d{2}$/;

export const ALCANCES_CAJA = ['propia', 'sucursal'] as const;
export type AlcanceCaja = (typeof ALCANCES_CAJA)[number];

/** Filtros de "Mi caja" (alcance propia) y "Caja de la sucursal" (alcance sucursal). */
export class ConsultaCajaDto extends ConsultaPaginadaDto {
  @IsIn(ALCANCES_CAJA, { message: 'El alcance debe ser "propia" o "sucursal"' })
  @IsOptional()
  alcance?: AlcanceCaja;

  @Matches(FORMATO_FECHA, { message: 'La fecha "desde" debe tener el formato AAAA-MM-DD' })
  @IsOptional()
  desde?: string;

  @Matches(FORMATO_FECHA, { message: 'La fecha "hasta" debe tener el formato AAAA-MM-DD' })
  @IsOptional()
  hasta?: string;

  @IsUUID('all', { message: 'La sucursal no es válida' })
  @IsOptional()
  sucursalId?: string;

  @IsUUID('all', { message: 'El usuario no es válido' })
  @IsOptional()
  usuarioId?: string;

  @IsUUID('all', { message: 'El medio de pago no es válido' })
  @IsOptional()
  medioPagoId?: string;

  @IsIn(['ingreso', 'egreso'], { message: 'El tipo debe ser "ingreso" o "egreso"' })
  @IsOptional()
  tipo?: 'ingreso' | 'egreso';
}

export class ExportarCajaDto extends ConsultaCajaDto {
  @IsIn(FORMATOS_EXPORTACION, { message: 'El formato debe ser "xlsx" o "pdf"' })
  formato: FormatoExportacion;
}

/** Egreso manual (multipart: los campos llegan como texto; el comprobante es el archivo opcional). */
export class EgresoDto {
  @IsUUID('all', { message: 'Elige el tipo de egreso' })
  tipoEgresoId: string;

  @IsUUID('all', { message: 'Elige el medio de pago' })
  medioPagoId: string;

  @Matches(FORMATO_MONTO, { message: 'El monto debe ser un número con hasta 2 decimales' })
  @IsString({ message: 'El monto debe ser un número con hasta 2 decimales' })
  @Transform(({ value }) => (typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : value))
  monto: string;

  @MaxLength(300, { message: 'La descripción no puede pasar de 300 caracteres' })
  @IsNotEmpty({ message: 'Describe el egreso' })
  @IsString({ message: 'Describe el egreso' })
  @Transform(({ value }) => limpiar(value))
  descripcion: string;

  @MaxLength(60, { message: 'El número de comprobante no puede pasar de 60 caracteres' })
  @IsString({ message: 'El número de comprobante debe ser texto' })
  @Transform(({ value }) => limpiarOpcional(value))
  @IsOptional()
  comprobanteNumero?: string | null;
}

export class AnularEgresoDto {
  @MaxLength(300, { message: 'El motivo no puede pasar de 300 caracteres' })
  @MinLength(3, { message: 'Escribe el motivo de la anulación' })
  @IsString({ message: 'Escribe el motivo de la anulación' })
  @Transform(({ value }) => limpiar(value))
  motivo: string;
}

export class TipoEgresoDto {
  @MaxLength(60, { message: 'El nombre no puede pasar de 60 caracteres' })
  @IsNotEmpty({ message: 'El nombre es obligatorio' })
  @IsString({ message: 'El nombre debe ser texto' })
  @Transform(({ value }) => limpiar(value))
  nombre: string;
}
