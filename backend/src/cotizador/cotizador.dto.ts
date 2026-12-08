import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsNotEmpty, IsOptional, IsString, IsUUID, Matches, MaxLength, ValidateNested } from 'class-validator';
import { FORMATO_DIOPTRIAS, FORMATO_EJE } from '../clinica/formulario';
import { ConsultaConEstadoDto } from '../comun/estado.dto';
import { limpiar, limpiarOpcional } from '../comun/limpieza';

export const TIPOS_CLASIFICACION = ['tipo_lente', 'tratamiento'] as const;
export type TipoClasificacion = (typeof TIPOS_CLASIFICACION)[number];
export const NOMBRE_CLASIFICACION: Record<TipoClasificacion, string> = { tipo_lente: 'Tipo de lente', tratamiento: 'Tratamiento' };

/** Código del material: solo dígitos (Q7). Se guarda como texto para conservar ceros a la izquierda. */
export const FORMATO_CODIGO_MATERIAL = /^[0-9]{1,10}$/;
/** Límites de rango: signo opcional, hasta 2 decimales (mismo formato que la refracción). */
export const FORMATO_LIMITE = FORMATO_DIOPTRIAS;
export const FORMATO_PRECIO = /^\d{1,8}([.,]\d{1,2})?$/;
export const FORMATO_FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** Número o texto → texto recortado; vacío = null. */
const comoTexto = ({ value }: { value: unknown }) => {
  if (typeof value === 'number') return String(value);
  if (typeof value !== 'string') return value;
  const t = value.trim();
  return t === '' ? null : t;
};
const booleano = (v: unknown) => (v === 'true' ? true : v === 'false' ? false : v);

// ---------------------------------------------------------------------------
// Clasificaciones (catálogo editable)
// ---------------------------------------------------------------------------

export class ClasificacionDto {
  @IsIn(TIPOS_CLASIFICACION, { message: 'El tipo de clasificación no es válido' })
  tipo: TipoClasificacion;

  @MaxLength(80, { message: 'El nombre no puede pasar de 80 caracteres' })
  @IsNotEmpty({ message: 'El nombre es obligatorio' })
  @IsString({ message: 'El nombre debe ser texto' })
  @Transform(({ value }) => limpiar(value))
  nombre: string;
}

export class NombreClasificacionDto {
  @MaxLength(80, { message: 'El nombre no puede pasar de 80 caracteres' })
  @IsNotEmpty({ message: 'El nombre es obligatorio' })
  @IsString({ message: 'El nombre debe ser texto' })
  @Transform(({ value }) => limpiar(value))
  nombre: string;
}

export class ConsultaClasificacionesDto extends ConsultaConEstadoDto {
  @IsIn(TIPOS_CLASIFICACION, { message: 'El tipo de clasificación no es válido' })
  @IsOptional()
  tipo?: TipoClasificacion;
}

// ---------------------------------------------------------------------------
// Materiales y tarifas
// ---------------------------------------------------------------------------

export class MaterialDto {
  @Matches(FORMATO_CODIGO_MATERIAL, { message: 'El código debe tener de 1 a 10 dígitos (solo números)' })
  @IsString({ message: 'El código debe tener de 1 a 10 dígitos (solo números)' })
  @Transform(comoTexto)
  codigo: string;

  @MaxLength(150, { message: 'El nombre no puede pasar de 150 caracteres' })
  @IsNotEmpty({ message: 'El nombre es obligatorio' })
  @IsString({ message: 'El nombre debe ser texto' })
  @Transform(({ value }) => limpiar(value))
  nombre: string;

  @IsUUID('all', { message: 'El tipo de lente no es válido' })
  @Transform(({ value }) => limpiarOpcional(value))
  @IsOptional()
  tipoLenteId?: string | null;

  @IsUUID('all', { message: 'El tratamiento no es válido' })
  @Transform(({ value }) => limpiarOpcional(value))
  @IsOptional()
  tratamientoId?: string | null;
}

export class ConsultaMaterialesDto extends ConsultaConEstadoDto {
  @IsUUID('all', { message: 'El tipo de lente no es válido' })
  @IsOptional()
  tipoLenteId?: string;

  @IsUUID('all', { message: 'El tratamiento no es válido' })
  @IsOptional()
  tratamientoId?: string;

  /** Solo materiales sin ninguna tarifa vigente (para completar la tabla de precios). */
  @IsBoolean({ message: 'sinTarifas debe ser verdadero o falso' })
  @Transform(({ value }) => booleano(value))
  @IsOptional()
  sinTarifas?: boolean;
}

const MENSAJE_LIMITE = 'debe ser un número con signo opcional y hasta 2 decimales (ej. -2.25)';

export class TarifaDto {
  @Matches(FORMATO_LIMITE, { message: `La esfera desde ${MENSAJE_LIMITE}` })
  @IsString({ message: `La esfera desde ${MENSAJE_LIMITE}` })
  @Transform(comoTexto)
  esferaDesde: string;

  @Matches(FORMATO_LIMITE, { message: `La esfera hasta ${MENSAJE_LIMITE}` })
  @IsString({ message: `La esfera hasta ${MENSAJE_LIMITE}` })
  @Transform(comoTexto)
  esferaHasta: string;

  @Matches(FORMATO_LIMITE, { message: `El cilindro desde ${MENSAJE_LIMITE}` })
  @IsString({ message: `El cilindro desde ${MENSAJE_LIMITE}` })
  @Transform(comoTexto)
  cilindroDesde: string;

  @Matches(FORMATO_LIMITE, { message: `El cilindro hasta ${MENSAJE_LIMITE}` })
  @IsString({ message: `El cilindro hasta ${MENSAJE_LIMITE}` })
  @Transform(comoTexto)
  cilindroHasta: string;

  @Matches(FORMATO_PRECIO, { message: 'El precio debe ser un número de 0 o más con hasta 2 decimales' })
  @IsString({ message: 'El precio debe ser un número de 0 o más con hasta 2 decimales' })
  @Transform(comoTexto)
  precio: string;

  @Matches(FORMATO_FECHA, { message: 'La fecha "vigente desde" debe tener el formato AAAA-MM-DD' })
  @Transform(comoTexto)
  @IsOptional()
  vigenteDesde?: string | null;

  @Matches(FORMATO_FECHA, { message: 'La fecha "vigente hasta" debe tener el formato AAAA-MM-DD' })
  @Transform(comoTexto)
  @IsOptional()
  vigenteHasta?: string | null;
}

// ---------------------------------------------------------------------------
// Cotización
// ---------------------------------------------------------------------------

export class OjoCotizacionDto {
  @Matches(FORMATO_DIOPTRIAS, { message: 'La esfera debe ser un número con signo opcional y hasta 2 decimales (ej. -1.25)' })
  @Transform(comoTexto)
  @IsOptional()
  esfera?: string | null;

  @Matches(FORMATO_DIOPTRIAS, { message: 'El cilindro debe ser un número con signo opcional y hasta 2 decimales (ej. -0.75)' })
  @Transform(comoTexto)
  @IsOptional()
  cilindro?: string | null;

  @Matches(FORMATO_EJE, { message: 'El eje debe ser un número entero de hasta 3 cifras' })
  @Transform(comoTexto)
  @IsOptional()
  eje?: string | null;
}

export class CotizarDto {
  @IsUUID('all', { message: 'Elige el material' })
  materialId: string;

  @ValidateNested()
  @Type(() => OjoCotizacionDto)
  @IsOptional()
  od?: OjoCotizacionDto;

  @ValidateNested()
  @Type(() => OjoCotizacionDto)
  @IsOptional()
  oi?: OjoCotizacionDto;
}

export class CargaCotizadorDto {
  /** "Crear las clasificaciones que falten" (llega como texto en multipart). */
  @IsBoolean({ message: 'crearClasificaciones debe ser verdadero o falso' })
  @Transform(({ value }) => booleano(value))
  @IsOptional()
  crearClasificaciones?: boolean;
}
