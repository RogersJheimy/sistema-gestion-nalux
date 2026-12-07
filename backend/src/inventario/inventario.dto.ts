import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { ConsultaConEstadoDto } from '../comun/estado.dto';
import { FORMATOS_EXPORTACION, type FormatoExportacion } from '../comun/exportacion';
import { limpiar, limpiarOpcional } from '../comun/limpieza';
import { ConsultaPaginadaDto } from '../comun/paginacion';

/*
 * DTO del módulo Inventario (H5). Los decoradores se evalúan de abajo hacia arriba
 * (CLAUDE.md): el de tipo va al final. Campos no declarados → 400.
 */

export const CATALOGOS = ['tipo_montura', 'material', 'color', 'talla', 'marca'] as const;
export type Catalogo = (typeof CATALOGOS)[number];
export const NOMBRE_CATALOGO: Record<Catalogo, string> = {
  tipo_montura: 'Tipo de montura',
  material: 'Material',
  color: 'Color',
  talla: 'Talla',
  marca: 'Marca',
};

/** Códigos internos y de modelo: se guardan recortados y en mayúsculas. */
export const FORMATO_CODIGO = /^[A-Z0-9][A-Z0-9._/-]{0,39}$/;
export const MENSAJE_CODIGO = 'de 1 a 40 caracteres: letras, números, punto, guion, guion bajo o barra (sin espacios)';
/** Código de barras del fabricante (EAN, UPC, Code128…). */
export const FORMATO_CODIGO_BARRAS = /^[A-Z0-9][A-Z0-9 ._/-]{0,59}$/;
export const PRECIO_MAXIMO = 9_999_999_999.99;
export const CANTIDAD_MAXIMA = 100_000;

const mayusculas = (v: unknown) => {
  const t = limpiarOpcional(v);
  return typeof t === 'string' ? t.toUpperCase() : t;
};
const booleano = (v: unknown) => (v === 'true' ? true : v === 'false' ? false : v);

// ---------------------------------------------------------------------------
// Catálogos
// ---------------------------------------------------------------------------

export class CategoriaDto {
  @MaxLength(80, { message: 'El nombre no puede pasar de 80 caracteres' })
  @IsNotEmpty({ message: 'El nombre es obligatorio' })
  @IsString({ message: 'El nombre debe ser texto' })
  @Transform(({ value }) => limpiar(value))
  nombre: string;

  /** false = "por pedido" (lentes de contacto, I2): sus productos no llevan stock. */
  @IsBoolean({ message: 'Indica si la categoría lleva stock (verdadero o falso)' })
  controlaStock: boolean;
}

export class ValorCatalogoDto {
  @IsIn(CATALOGOS, { message: 'El catálogo no es válido' })
  catalogo: Catalogo;

  @MaxLength(80, { message: 'El nombre no puede pasar de 80 caracteres' })
  @IsNotEmpty({ message: 'El nombre es obligatorio' })
  @IsString({ message: 'El nombre debe ser texto' })
  @Transform(({ value }) => limpiar(value))
  nombre: string;
}

/** Al editar un valor solo cambia el nombre (el catálogo no se mueve). */
export class NombreDto {
  @MaxLength(80, { message: 'El nombre no puede pasar de 80 caracteres' })
  @IsNotEmpty({ message: 'El nombre es obligatorio' })
  @IsString({ message: 'El nombre debe ser texto' })
  @Transform(({ value }) => limpiar(value))
  nombre: string;
}

export class ProveedorDto {
  @MaxLength(120, { message: 'El nombre no puede pasar de 120 caracteres' })
  @IsNotEmpty({ message: 'El nombre es obligatorio' })
  @IsString({ message: 'El nombre debe ser texto' })
  @Transform(({ value }) => limpiar(value))
  nombre: string;

  @MaxLength(120, { message: 'El contacto no puede pasar de 120 caracteres' })
  @IsString({ message: 'El contacto debe ser texto' })
  @Transform(({ value }) => limpiarOpcional(value))
  @IsOptional()
  contacto?: string | null;

  @Matches(/^(?=.*\d)[0-9+\- ]+$/, { message: 'El teléfono solo puede tener números, espacios, "+" y "-"' })
  @MaxLength(30, { message: 'El teléfono no puede pasar de 30 caracteres' })
  @IsString({ message: 'El teléfono debe ser texto' })
  @Transform(({ value }) => limpiarOpcional(value))
  @IsOptional()
  telefono?: string | null;

  @MaxLength(500, { message: 'Las notas no pueden pasar de 500 caracteres' })
  @IsString({ message: 'Las notas deben ser texto' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() || null : value))
  @IsOptional()
  notas?: string | null;
}

export class ConsultaValoresDto extends ConsultaConEstadoDto {
  @IsIn(CATALOGOS, { message: 'El catálogo no es válido' })
  catalogo: Catalogo;
}

// ---------------------------------------------------------------------------
// Productos y variantes
// ---------------------------------------------------------------------------

export class VarianteDto {
  /** Solo al editar: variante existente. Sin id = variante nueva. */
  @IsUUID('all', { message: 'La variante no es válida' })
  @IsOptional()
  id?: string;

  @IsUUID('all', { message: 'El color no es válido' })
  @IsOptional()
  colorId?: string | null;

  @IsUUID('all', { message: 'La talla no es válida' })
  @IsOptional()
  tallaId?: string | null;

  /** Vacío = lo genera el sistema con el prefijo de la óptica (D4). */
  @Matches(FORMATO_CODIGO, { message: `El código interno debe tener ${MENSAJE_CODIGO}` })
  @IsString({ message: 'El código interno debe ser texto' })
  @Transform(({ value }) => mayusculas(value))
  @IsOptional()
  codigoInterno?: string | null;

  @Matches(FORMATO_CODIGO_BARRAS, { message: 'El código de barras solo puede tener letras, números, espacios, punto, guion o barra (hasta 60)' })
  @IsString({ message: 'El código de barras debe ser texto' })
  @Transform(({ value }) => mayusculas(value))
  @IsOptional()
  codigoBarras?: string | null;

  /** Solo con inventario.ver_costos. Sin ese permiso, enviarlo → 403 (y se conserva el guardado). */
  @Max(PRECIO_MAXIMO, { message: 'El precio de compra es demasiado alto' })
  @Min(0, { message: 'El precio de compra no puede ser negativo' })
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'El precio de compra debe ser un número con hasta 2 decimales' })
  @IsOptional()
  precioCompra?: number | null;

  @Max(PRECIO_MAXIMO, { message: 'El precio de venta es demasiado alto' })
  @Min(0, { message: 'El precio de venta no puede ser negativo' })
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'El precio de venta debe ser un número con hasta 2 decimales' })
  @IsOptional()
  precioVenta?: number | null;

  @Max(CANTIDAD_MAXIMA, { message: 'El stock mínimo es demasiado alto' })
  @Min(0, { message: 'El stock mínimo no puede ser negativo' })
  @IsInt({ message: 'El stock mínimo debe ser un número entero' })
  @IsOptional()
  stockMinimo?: number | null;

  /** Solo en variantes nuevas: entra como movimiento de entrada en la sucursal activa. */
  @Max(CANTIDAD_MAXIMA, { message: 'El stock inicial es demasiado alto' })
  @Min(0, { message: 'El stock inicial no puede ser negativo' })
  @IsInt({ message: 'El stock inicial debe ser un número entero' })
  @IsOptional()
  stockInicial?: number | null;

  /** Al editar: false = desactivar la variante (no se borra). */
  @IsBoolean({ message: 'activo debe ser verdadero o falso' })
  @IsOptional()
  activo?: boolean;
}

export class ProductoDto {
  @Matches(FORMATO_CODIGO, { message: `El código del modelo debe tener ${MENSAJE_CODIGO}` })
  @IsNotEmpty({ message: 'El código del modelo es obligatorio' })
  @IsString({ message: 'El código del modelo debe ser texto' })
  @Transform(({ value }) => mayusculas(value))
  codigoModelo: string;

  @MaxLength(200, { message: 'La descripción no puede pasar de 200 caracteres' })
  @IsNotEmpty({ message: 'La descripción es obligatoria' })
  @IsString({ message: 'La descripción debe ser texto' })
  @Transform(({ value }) => limpiar(value))
  descripcion: string;

  @IsUUID('all', { message: 'Elige una categoría' })
  categoriaId: string;

  @IsUUID('all', { message: 'El tipo de montura no es válido' })
  @IsOptional()
  tipoMonturaId?: string | null;

  @IsUUID('all', { message: 'El material no es válido' })
  @IsOptional()
  materialId?: string | null;

  @IsUUID('all', { message: 'La marca no es válida' })
  @IsOptional()
  marcaId?: string | null;

  @IsUUID('all', { message: 'El proveedor no es válido' })
  @IsOptional()
  proveedorId?: string | null;

  @ValidateNested({ each: true })
  @Type(() => VarianteDto)
  @ArrayMaxSize(200, { message: 'Un producto puede tener hasta 200 variantes' })
  @ArrayMinSize(1, { message: 'Agrega al menos una variante' })
  @IsArray({ message: 'Las variantes deben ser una lista' })
  variantes: VarianteDto[];
}

export class ConsultaInventarioDto extends ConsultaConEstadoDto {
  @IsUUID('all', { message: 'La categoría no es válida' })
  @IsOptional()
  categoriaId?: string;

  @IsUUID('all', { message: 'El tipo de montura no es válido' })
  @IsOptional()
  tipoMonturaId?: string;

  @IsUUID('all', { message: 'El material no es válido' })
  @IsOptional()
  materialId?: string;

  @IsUUID('all', { message: 'El color no es válido' })
  @IsOptional()
  colorId?: string;

  @IsUUID('all', { message: 'La marca no es válida' })
  @IsOptional()
  marcaId?: string;

  /** Stock de esa sucursal (sin ella: el total de la óptica). */
  @IsUUID('all', { message: 'La sucursal no es válida' })
  @IsOptional()
  sucursalId?: string;

  /** true = solo variantes con stock mínimo definido y stock igual o menor. */
  @IsBoolean({ message: 'stockBajo debe ser "true" o "false"' })
  @Transform(({ value }) => booleano(value))
  @IsOptional()
  stockBajo?: boolean;
}

export class ExportarInventarioDto extends ConsultaInventarioDto {
  @IsIn(FORMATOS_EXPORTACION, { message: 'El formato debe ser "xlsx" o "pdf"' })
  formato: FormatoExportacion;
}

// ---------------------------------------------------------------------------
// Movimientos
// ---------------------------------------------------------------------------

export const TIPOS_MOVIMIENTO_NUEVO = ['entrada', 'salida', 'ajuste', 'traspaso'] as const;
export type TipoMovimientoNuevo = (typeof TIPOS_MOVIMIENTO_NUEVO)[number];
export const TIPOS_MOVIMIENTO = ['entrada', 'salida', 'ajuste', 'traspaso_salida', 'traspaso_entrada'] as const;

export class MovimientoDto {
  @IsIn(TIPOS_MOVIMIENTO_NUEVO, { message: 'El tipo debe ser entrada, salida, ajuste o traspaso' })
  tipo: TipoMovimientoNuevo;

  @IsUUID('all', { message: 'La variante no es válida' })
  varianteId: string;

  /** Entrada, salida y traspaso: unidades que se mueven (1 o más). Ajuste: la cantidad contada (0 o más). */
  @Max(CANTIDAD_MAXIMA, { message: 'La cantidad es demasiado alta' })
  @Min(0, { message: 'La cantidad no puede ser negativa' })
  @IsInt({ message: 'La cantidad debe ser un número entero' })
  cantidad: number;

  @MaxLength(300, { message: 'El motivo no puede pasar de 300 caracteres' })
  @IsString({ message: 'El motivo debe ser texto' })
  @Transform(({ value }) => limpiarOpcional(value))
  @IsOptional()
  motivo?: string | null;

  /** Solo traspaso: sucursal o campaña que recibe. La que envía es la sucursal activa. */
  @IsUUID('all', { message: 'La sucursal de destino no es válida' })
  @IsOptional()
  sucursalDestinoId?: string | null;
}

export class ConsultaMovimientosDto extends ConsultaPaginadaDto {
  @IsUUID('all', { message: 'La variante no es válida' })
  @IsOptional()
  varianteId?: string;

  @IsUUID('all', { message: 'El producto no es válido' })
  @IsOptional()
  productoId?: string;

  @IsUUID('all', { message: 'La sucursal no es válida' })
  @IsOptional()
  sucursalId?: string;

  @IsIn(TIPOS_MOVIMIENTO, { message: 'El tipo de movimiento no es válido' })
  @IsOptional()
  tipo?: (typeof TIPOS_MOVIMIENTO)[number];

  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'La fecha "desde" debe tener el formato AAAA-MM-DD' })
  @IsOptional()
  desde?: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'La fecha "hasta" debe tener el formato AAAA-MM-DD' })
  @IsOptional()
  hasta?: string;
}

// ---------------------------------------------------------------------------
// Carga masiva
// ---------------------------------------------------------------------------

/** Campos del formulario multipart de la carga (además del archivo). */
export class CargaDto {
  /** "true" = crear los valores de catálogo que no existan. */
  @IsBoolean({ message: 'crearCatalogos debe ser "true" o "false"' })
  @Transform(({ value }) => booleano(value))
  @IsOptional()
  crearCatalogos?: boolean;
}
