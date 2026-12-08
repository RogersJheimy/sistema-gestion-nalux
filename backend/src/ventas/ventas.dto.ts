import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsBoolean,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { FORMATO_DIOPTRIAS as FORMATO_DIOPTRIAS_ORDEN, FORMATO_DIP as FORMATO_DIP_ORDEN } from '../clinica/formulario';
import { OjoCotizacionDto } from '../cotizador/cotizador.dto';
import { ConsultaPaginadaDto } from '../comun/paginacion';
import { limpiar } from '../comun/limpieza';

/** Montos en bolivianos: hasta 8 enteros y 2 decimales, con punto o coma. */
export const FORMATO_MONTO = /^\d{1,8}([.,]\d{1,2})?$/;
const FORMATO_FECHA = /^\d{4}-\d{2}-\d{2}$/;

const comoTexto = ({ value }: { value: unknown }) => {
  if (typeof value === 'number') return String(value);
  if (typeof value === 'string') return value.trim() === '' ? null : value.trim();
  return value;
};

export const TIPOS_LINEA = ['producto', 'cristal', 'servicio'] as const;
export type TipoLineaDto = (typeof TIPOS_LINEA)[number];

/**
 * Línea de una venta nueva. El PRECIO de productos y cristales lo decide el servidor
 * (precio de venta de la variante o tarifa vigente del material: decisión D1, opción A);
 * solo el servicio lleva precio escrito a mano.
 * - producto: varianteId + cantidad. Si su categoría no lleva stock, queda "por pedido" (I2).
 * - cristal: materialId + medida de uno o dos ojos (una línea por ojo) y, si viene de la
 *   historia del paciente, medidaId.
 * - servicio: descripción, cantidad y precio.
 */
export class LineaVentaDto {
  @IsIn(TIPOS_LINEA, { message: 'El tipo de línea no es válido' })
  tipo: TipoLineaDto;

  @IsUUID('all', { message: 'Elige el producto' })
  @ValidateIf((o: LineaVentaDto) => o.tipo === 'producto')
  varianteId?: string;

  @Max(999, { message: 'La cantidad no puede pasar de 999' })
  @Min(1, { message: 'La cantidad debe ser 1 o mayor' })
  @IsInt({ message: 'La cantidad debe ser un número entero' })
  @ValidateIf((o: LineaVentaDto) => o.tipo !== 'cristal')
  cantidad?: number;

  @IsUUID('all', { message: 'Elige el material' })
  @ValidateIf((o: LineaVentaDto) => o.tipo === 'cristal')
  materialId?: string;

  @ValidateNested()
  @Type(() => OjoCotizacionDto)
  @IsOptional()
  od?: OjoCotizacionDto;

  @ValidateNested()
  @Type(() => OjoCotizacionDto)
  @IsOptional()
  oi?: OjoCotizacionDto;

  @IsUUID('all', { message: 'La medida no es válida' })
  @IsOptional()
  medidaId?: string | null;

  @MaxLength(200, { message: 'La descripción no puede pasar de 200 caracteres' })
  @IsNotEmpty({ message: 'Describe el servicio' })
  @IsString({ message: 'La descripción debe ser texto' })
  @Transform(({ value }) => limpiar(value))
  @ValidateIf((o: LineaVentaDto) => o.tipo === 'servicio')
  descripcion?: string;

  @Matches(FORMATO_MONTO, { message: 'El precio debe ser un monto con hasta 2 decimales (ej. 50.00)' })
  @IsString({ message: 'El precio debe ser un monto con hasta 2 decimales (ej. 50.00)' })
  @Transform(comoTexto)
  @ValidateIf((o: LineaVentaDto) => o.tipo === 'servicio')
  precio?: string;
}

export class PagoDto {
  @IsUUID('all', { message: 'Elige el medio de pago' })
  medioPagoId: string;

  @Matches(FORMATO_MONTO, { message: 'El monto debe tener hasta 2 decimales (ej. 150.00)' })
  @IsString({ message: 'El monto debe tener hasta 2 decimales (ej. 150.00)' })
  @Transform(comoTexto)
  monto: string;
}

const textoOpcional = ({ value }: { value: unknown }) => {
  const t = limpiar(value);
  return t === '' ? null : t;
};

/** Datos del laboratorio que se pueden editar mientras la venta esté vigente. */
export class DatosLaboratorioDto {
  @MaxLength(150, { message: 'El laboratorio no puede pasar de 150 caracteres' })
  @IsString({ message: 'El laboratorio debe ser texto' })
  @Transform(textoOpcional)
  @IsOptional()
  laboratorio?: string | null;

  @MaxLength(200, { message: 'La montura no puede pasar de 200 caracteres' })
  @IsString({ message: 'La montura debe ser texto' })
  @Transform(textoOpcional)
  @IsOptional()
  montura?: string | null;

  @MaxLength(1000, { message: 'Las indicaciones no pueden pasar de 1000 caracteres' })
  @IsString({ message: 'Las indicaciones deben ser texto' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() || null : value))
  @IsOptional()
  indicaciones?: string | null;

  @Matches(FORMATO_FECHA, { message: 'La fecha prometida debe tener el formato AAAA-MM-DD' })
  @Transform(({ value }) => (value === '' ? null : value))
  @IsOptional()
  fechaPrometida?: string | null;
}

/**
 * Orden de trabajo al registrar una venta con cristales (B1). ADD y DIP solo se usan si los
 * cristales NO vienen de una medida del paciente (B4): con medida, se copia la medida completa.
 */
export class OrdenVentaDto extends DatosLaboratorioDto {
  @Matches(FORMATO_DIOPTRIAS_ORDEN, { message: 'La ADD OD debe ser un número con hasta 2 decimales (ej. +2.00)' })
  @Transform(comoTexto)
  @IsOptional()
  addOd?: string | null;

  @Matches(FORMATO_DIOPTRIAS_ORDEN, { message: 'La ADD OI debe ser un número con hasta 2 decimales (ej. +2.00)' })
  @Transform(comoTexto)
  @IsOptional()
  addOi?: string | null;

  @Matches(FORMATO_DIP_ORDEN, { message: 'La DIP OD debe ser un número con hasta 1 decimal (ej. 31.5)' })
  @Transform(comoTexto)
  @IsOptional()
  dipOd?: string | null;

  @Matches(FORMATO_DIP_ORDEN, { message: 'La DIP OI debe ser un número con hasta 1 decimal (ej. 31.5)' })
  @Transform(comoTexto)
  @IsOptional()
  dipOi?: string | null;

  @Matches(FORMATO_DIP_ORDEN, { message: 'La DIP total debe ser un número con hasta 1 decimal (ej. 62.5)' })
  @Transform(comoTexto)
  @IsOptional()
  dipTotal?: string | null;
}

export class VentaDto {
  @IsUUID('all', { message: 'El paciente no es válido' })
  @IsOptional()
  pacienteId?: string | null;

  @ValidateNested({ each: true })
  @Type(() => LineaVentaDto)
  @ArrayMaxSize(50, { message: 'Una venta no puede tener más de 50 líneas' })
  @ArrayMinSize(1, { message: 'Agrega al menos un producto, cristal o servicio' })
  @IsArray({ message: 'Las líneas deben ser una lista' })
  lineas: LineaVentaDto[];

  /** Anticipo (o pago completo) al registrar la venta; puede repartirse en varios medios. */
  @ValidateNested({ each: true })
  @Type(() => PagoDto)
  @ArrayMaxSize(5, { message: 'Como máximo 5 pagos a la vez' })
  @IsArray({ message: 'Los pagos deben ser una lista' })
  @IsOptional()
  pagos?: PagoDto[];

  /** Orden de trabajo (solo si la venta tiene cristales; se crea con la venta, B1). */
  @ValidateNested()
  @Type(() => OrdenVentaDto)
  @IsOptional()
  orden?: OrdenVentaDto;
}

export class AnularVentaDto {
  @MaxLength(300, { message: 'El motivo no puede pasar de 300 caracteres' })
  @MinLength(3, { message: 'Escribe el motivo de la anulación' })
  @IsString({ message: 'Escribe el motivo de la anulación' })
  @Transform(({ value }) => limpiar(value))
  motivo: string;
}

export const ESTADOS_VENTA_FILTRO = ['vigentes', 'anuladas', 'todas'] as const;
export const SALDO_FILTRO = ['con_saldo', 'pagadas'] as const;

export class ConsultaVentasDto extends ConsultaPaginadaDto {
  @IsUUID('all', { message: 'La sucursal no es válida' })
  @IsOptional()
  sucursalId?: string;

  @IsUUID('all', { message: 'El paciente no es válido' })
  @IsOptional()
  pacienteId?: string;

  @IsIn(ESTADOS_VENTA_FILTRO, { message: 'El estado debe ser "vigentes", "anuladas" o "todas"' })
  @IsOptional()
  estado?: (typeof ESTADOS_VENTA_FILTRO)[number];

  @IsIn(SALDO_FILTRO, { message: 'El filtro de saldo debe ser "con_saldo" o "pagadas"' })
  @IsOptional()
  saldo?: (typeof SALDO_FILTRO)[number];

  @Matches(FORMATO_FECHA, { message: 'La fecha "desde" debe tener el formato AAAA-MM-DD' })
  @IsOptional()
  desde?: string;

  @Matches(FORMATO_FECHA, { message: 'La fecha "hasta" debe tener el formato AAAA-MM-DD' })
  @IsOptional()
  hasta?: string;
}

export class ConsultaProductosVentaDto {
  @MaxLength(100, { message: 'La búsqueda es demasiado larga' })
  @IsString({ message: 'La búsqueda debe ser texto' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsOptional()
  busqueda?: string;
}

export class MedioPagoDto {
  @MaxLength(60, { message: 'El nombre no puede pasar de 60 caracteres' })
  @IsNotEmpty({ message: 'El nombre es obligatorio' })
  @IsString({ message: 'El nombre debe ser texto' })
  @Transform(({ value }) => limpiar(value))
  nombre: string;
}

// ---------------------------------------------------------------------------
// Órdenes de trabajo (H8, parte B)
// ---------------------------------------------------------------------------

export class CambiarEtapaDto {
  @IsUUID('all', { message: 'Elige la etapa' })
  etapaId: string;

  @MaxLength(300, { message: 'La nota no puede pasar de 300 caracteres' })
  @IsString({ message: 'La nota debe ser texto' })
  @Transform(textoOpcional)
  @IsOptional()
  nota?: string | null;
}

export const ESTADOS_ORDEN_FILTRO = ['pendientes', 'cerradas', 'anuladas', 'todas'] as const;

export class ConsultaOrdenesDto extends ConsultaPaginadaDto {
  @IsUUID('all', { message: 'La etapa no es válida' })
  @IsOptional()
  etapaId?: string;

  @IsUUID('all', { message: 'La sucursal no es válida' })
  @IsOptional()
  sucursalId?: string;

  @IsIn(ESTADOS_ORDEN_FILTRO, { message: 'El estado debe ser "pendientes", "cerradas", "anuladas" o "todas"' })
  @IsOptional()
  estado?: (typeof ESTADOS_ORDEN_FILTRO)[number];

  @Matches(FORMATO_FECHA, { message: 'La fecha "desde" debe tener el formato AAAA-MM-DD' })
  @IsOptional()
  desde?: string;

  @Matches(FORMATO_FECHA, { message: 'La fecha "hasta" debe tener el formato AAAA-MM-DD' })
  @IsOptional()
  hasta?: string;
}

export class EtapaDto {
  @MaxLength(60, { message: 'El nombre no puede pasar de 60 caracteres' })
  @IsNotEmpty({ message: 'El nombre es obligatorio' })
  @IsString({ message: 'El nombre debe ser texto' })
  @Transform(({ value }) => limpiar(value))
  nombre: string;

  @IsBoolean({ message: '"Cierra la orden" debe ser verdadero o falso' })
  @IsOptional()
  cierraOrden?: boolean;
}

export class MoverEtapaDto {
  @IsIn(['arriba', 'abajo'], { message: 'La dirección debe ser "arriba" o "abajo"' })
  direccion: 'arriba' | 'abajo';
}
