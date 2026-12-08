import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { limpiarOpcional } from '../comun/limpieza';
import { ConsultaPaginadaDto } from '../comun/paginacion';
import { FORMATO_DIOPTRIAS, FORMATO_DIP, FORMATO_EJE } from './formulario';

/** Texto clínico: se recorta; vacío = null. Conserva los saltos de línea. */
const textoClinico = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const t = value.trim();
  return t === '' ? null : t;
};

/** Un número de la refracción llega como texto (conserva "+0.50") o número; vacío = null. */
const numeroComoTexto = ({ value }: { value: unknown }) => {
  if (typeof value === 'number') return String(value);
  if (typeof value !== 'string') return value;
  const t = value.trim();
  return t === '' ? null : t;
};

export class CrearConsultaDto {
  @IsUUID('all', { message: 'El paciente no es válido' })
  pacienteId: string;

  @MaxLength(2000, { message: 'El motivo no puede pasar de 2000 caracteres' })
  @IsNotEmpty({ message: 'El motivo de consulta es obligatorio' })
  @IsString({ message: 'El motivo debe ser texto' })
  @Transform(textoClinico)
  motivo: string;
}

export class AntecedentesDto {
  @MaxLength(4000, { message: 'Los antecedentes oculares no pueden pasar de 4000 caracteres' })
  @IsString({ message: 'Los antecedentes deben ser texto' })
  @Transform(textoClinico)
  @IsOptional()
  oculares?: string | null;

  @MaxLength(4000, { message: 'Los antecedentes sistémicos no pueden pasar de 4000 caracteres' })
  @IsString({ message: 'Los antecedentes deben ser texto' })
  @Transform(textoClinico)
  @IsOptional()
  sistemicos?: string | null;

  @MaxLength(4000, { message: 'Los antecedentes farmacológicos no pueden pasar de 4000 caracteres' })
  @IsString({ message: 'Los antecedentes deben ser texto' })
  @Transform(textoClinico)
  @IsOptional()
  farmacologicos?: string | null;

  @MaxLength(4000, { message: 'Los antecedentes familiares no pueden pasar de 4000 caracteres' })
  @IsString({ message: 'Los antecedentes deben ser texto' })
  @Transform(textoClinico)
  @IsOptional()
  familiares?: string | null;
}

/** Un valor de evaluación. El servicio comprueba sección, campo, ojo y formato contra formulario.ts. */
export class ValorDto {
  @Matches(/^[a-z_]{1,40}$/, { message: 'La sección no es válida' })
  @IsString({ message: 'La sección no es válida' })
  seccion: string;

  @Matches(/^[a-z0-9_]{1,40}$/, { message: 'El campo no es válido' })
  @IsString({ message: 'El campo no es válido' })
  campo: string;

  @IsIn(['od', 'oi', 'ao'], { message: 'El ojo debe ser od, oi o ao' })
  @IsOptional()
  ojo?: 'od' | 'oi' | 'ao' | null;

  @MaxLength(4000, { message: 'El valor no puede pasar de 4000 caracteres' })
  @IsString({ message: 'El valor debe ser texto' })
  @Transform(textoClinico)
  @IsOptional()
  valor?: string | null;
}

const MENSAJE_DIOPTRIAS = 'debe ser un número con signo opcional y hasta 2 decimales (ej. -1.25)';
const MENSAJE_EJE = 'debe ser un número entero de hasta 3 cifras';
const MENSAJE_DIP = 'debe ser un número con hasta 1 decimal (ej. 62.5)';

/** Esfera, cilindro y eje por ojo; DIP y ADD solo en la refracción final. Solo formato (C13). */
export class RefraccionDto {
  @Matches(FORMATO_DIOPTRIAS, { message: `La esfera OD ${MENSAJE_DIOPTRIAS}` })
  @Transform(numeroComoTexto)
  @IsOptional()
  esferaOd?: string | null;

  @Matches(FORMATO_DIOPTRIAS, { message: `El cilindro OD ${MENSAJE_DIOPTRIAS}` })
  @Transform(numeroComoTexto)
  @IsOptional()
  cilindroOd?: string | null;

  @Matches(FORMATO_EJE, { message: `El eje OD ${MENSAJE_EJE}` })
  @Transform(numeroComoTexto)
  @IsOptional()
  ejeOd?: string | null;

  @Matches(FORMATO_DIOPTRIAS, { message: `La esfera OI ${MENSAJE_DIOPTRIAS}` })
  @Transform(numeroComoTexto)
  @IsOptional()
  esferaOi?: string | null;

  @Matches(FORMATO_DIOPTRIAS, { message: `El cilindro OI ${MENSAJE_DIOPTRIAS}` })
  @Transform(numeroComoTexto)
  @IsOptional()
  cilindroOi?: string | null;

  @Matches(FORMATO_EJE, { message: `El eje OI ${MENSAJE_EJE}` })
  @Transform(numeroComoTexto)
  @IsOptional()
  ejeOi?: string | null;

  @Matches(FORMATO_DIP, { message: `La DIP OD ${MENSAJE_DIP}` })
  @Transform(numeroComoTexto)
  @IsOptional()
  dipOd?: string | null;

  @Matches(FORMATO_DIP, { message: `La DIP OI ${MENSAJE_DIP}` })
  @Transform(numeroComoTexto)
  @IsOptional()
  dipOi?: string | null;

  @Matches(FORMATO_DIP, { message: `La DIP total ${MENSAJE_DIP}` })
  @Transform(numeroComoTexto)
  @IsOptional()
  dipTotal?: string | null;

  @Matches(FORMATO_DIOPTRIAS, { message: `La ADD OD ${MENSAJE_DIOPTRIAS}` })
  @Transform(numeroComoTexto)
  @IsOptional()
  addOd?: string | null;

  @Matches(FORMATO_DIOPTRIAS, { message: `La ADD OI ${MENSAJE_DIOPTRIAS}` })
  @Transform(numeroComoTexto)
  @IsOptional()
  addOi?: string | null;
}

/** Receta externa de un paciente (H7, P3): misma refracción final, con fecha de la receta y quién la emitió. */
export class RecetaExternaDto extends RefraccionDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'La fecha de la receta debe tener el formato AAAA-MM-DD' })
  @IsString({ message: 'La fecha de la receta es obligatoria' })
  fechaReceta: string;

  @MaxLength(150, { message: 'Quién la emitió no puede pasar de 150 caracteres' })
  @IsString({ message: 'Quién la emitió debe ser texto' })
  @Transform(({ value }) => limpiarOpcional(value))
  @IsOptional()
  emitidaPor?: string | null;

  @MaxLength(2000, { message: 'Las notas no pueden pasar de 2000 caracteres' })
  @IsString({ message: 'Las notas deben ser texto' })
  @Transform(({ value }) => limpiarOpcional(value))
  @IsOptional()
  notas?: string | null;
}

export class RefraccionesDto {
  @ValidateNested()
  @Type(() => RefraccionDto)
  @IsOptional()
  anterior?: RefraccionDto;

  @ValidateNested()
  @Type(() => RefraccionDto)
  @IsOptional()
  autorrefractometria?: RefraccionDto;

  @ValidateNested()
  @Type(() => RefraccionDto)
  @IsOptional()
  final?: RefraccionDto;
}

/**
 * PATCH de un borrador: se envía TODO lo que tiene el formulario. Lo que no viene
 * (un valor, una refracción) queda vacío.
 */
export class EditarConsultaDto {
  @MaxLength(2000, { message: 'El motivo no puede pasar de 2000 caracteres' })
  @IsNotEmpty({ message: 'El motivo de consulta es obligatorio' })
  @IsString({ message: 'El motivo debe ser texto' })
  @Transform(textoClinico)
  motivo: string;

  @ValidateNested()
  @Type(() => AntecedentesDto)
  @IsOptional()
  antecedentes?: AntecedentesDto;

  @ValidateNested({ each: true })
  @Type(() => ValorDto)
  @ArrayMaxSize(300, { message: 'Demasiados valores' })
  @IsArray({ message: 'Los valores deben ser una lista' })
  @IsOptional()
  valores?: ValorDto[];

  @ValidateNested()
  @Type(() => RefraccionesDto)
  @IsOptional()
  refracciones?: RefraccionesDto;

  @MaxLength(4000, { message: 'El diagnóstico no puede pasar de 4000 caracteres' })
  @IsString({ message: 'El diagnóstico debe ser texto' })
  @Transform(textoClinico)
  @IsOptional()
  diagnostico?: string | null;

  @MaxLength(4000, { message: 'El tratamiento no puede pasar de 4000 caracteres' })
  @IsString({ message: 'El tratamiento debe ser texto' })
  @Transform(textoClinico)
  @IsOptional()
  tratamiento?: string | null;

  @MaxLength(2000, { message: 'El control no puede pasar de 2000 caracteres' })
  @IsString({ message: 'El control debe ser texto' })
  @Transform(textoClinico)
  @IsOptional()
  control?: string | null;
}

export class NotaDto {
  @MaxLength(4000, { message: 'La nota no puede pasar de 4000 caracteres' })
  @IsNotEmpty({ message: 'Escribe la nota' })
  @IsString({ message: 'La nota debe ser texto' })
  @Transform(textoClinico)
  texto: string;
}

export class AdjuntoDto {
  @MaxLength(200, { message: 'La descripción no puede pasar de 200 caracteres' })
  @IsString({ message: 'La descripción debe ser texto' })
  @Transform(({ value }) => limpiarOpcional(value))
  @IsOptional()
  descripcion?: string | null;
}

export class ConsultaConsultasDto extends ConsultaPaginadaDto {
  @IsIn(['borrador', 'cerrada'], { message: 'El estado debe ser "borrador" o "cerrada"' })
  @IsOptional()
  estado?: 'borrador' | 'cerrada';

  @IsUUID('all', { message: 'El profesional no es válido' })
  @IsOptional()
  profesionalId?: string;

  @IsUUID('all', { message: 'La sucursal no es válida' })
  @IsOptional()
  sucursalId?: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'La fecha "desde" debe tener el formato AAAA-MM-DD' })
  @IsOptional()
  desde?: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'La fecha "hasta" debe tener el formato AAAA-MM-DD' })
  @IsOptional()
  hasta?: string;
}
