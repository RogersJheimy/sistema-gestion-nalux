import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { ConsultaConEstadoDto } from '../comun/estado.dto';
import { limpiar, limpiarMinusculas, limpiarOpcional, sinRepetidos } from '../comun/limpieza';
import { ConsultaPaginadaDto } from '../comun/paginacion';

/*
 * DTO del módulo Administración (H4). Los decoradores se evalúan de abajo hacia arriba
 * (CLAUDE.md): el de tipo va al final. Campos no declarados → 400.
 */

export const FORMATO_FECHA = /^\d{4}-\d{2}-\d{2}$/;
/** Igual que la restricción de la base (V002). */
export const FORMATO_NOMBRE_USUARIO = /^[A-Za-z0-9._-]{3,40}$/;
/** Política de contraseña (decisión D5, Roger 06/12/2026). */
export const CONTRASENA_MIN = 8;
export const CONTRASENA_MAX = 128;

// ---------------------------------------------------------------------------
// Usuarios
// ---------------------------------------------------------------------------

/** Cuerpo de PATCH /api/usuarios/:id (se envían todos los datos; permisos y sucursales se reemplazan). */
export class UsuarioDto {
  @MaxLength(150, { message: 'El nombre no puede pasar de 150 caracteres' })
  @IsNotEmpty({ message: 'El nombre completo es obligatorio' })
  @IsString({ message: 'El nombre completo debe ser texto' })
  @Transform(({ value }) => limpiar(value))
  nombreCompleto: string;

  @MaxLength(150, { message: 'El correo no puede pasar de 150 caracteres' })
  @IsEmail({}, { message: 'El correo no es válido' })
  @IsNotEmpty({ message: 'El correo es obligatorio' })
  @IsString({ message: 'El correo debe ser texto' })
  @Transform(({ value }) => limpiarMinusculas(value))
  correo: string;

  /** Opcional; convención nombre.optica (D11): si la óptica tiene sufijo, lo exige el servicio. */
  @Matches(FORMATO_NOMBRE_USUARIO, {
    message: 'El nombre de usuario debe tener de 3 a 40 caracteres: letras, números, punto, guion o guion bajo (sin "@" ni espacios)',
  })
  @IsString({ message: 'El nombre de usuario debe ser texto' })
  @Transform(({ value }) => limpiarMinusculas(value))
  @IsOptional()
  nombreUsuario?: string | null;

  @IsBoolean({ message: 'esAdministradorGeneral debe ser verdadero o falso' })
  esAdministradorGeneral: boolean;

  /** Plantilla con la que se premarcaron las casillas: solo informativa. */
  @IsUUID('all', { message: 'La plantilla no es válida' })
  @IsOptional()
  rolPlantillaId?: string | null;

  @IsString({ each: true, message: 'Cada permiso debe ser un código de texto' })
  @ArrayMaxSize(200, { message: 'Demasiados permisos' })
  @IsArray({ message: 'permisos debe ser una lista' })
  @Transform(({ value }) => sinRepetidos(value))
  permisos: string[];

  @IsUUID('all', { each: true, message: 'Una de las sucursales no es válida' })
  @ArrayMaxSize(200, { message: 'Demasiadas sucursales' })
  @IsArray({ message: 'sucursales debe ser una lista' })
  @Transform(({ value }) => sinRepetidos(value))
  sucursales: string[];
}

export class ContrasenaDto {
  @MaxLength(CONTRASENA_MAX, { message: `La contraseña no puede pasar de ${CONTRASENA_MAX} caracteres` })
  @MinLength(CONTRASENA_MIN, { message: `La contraseña debe tener al menos ${CONTRASENA_MIN} caracteres` })
  @IsString({ message: 'La contraseña debe ser texto' })
  contrasena: string;
}

/** Cuerpo de POST /api/usuarios: los datos más la contraseña inicial. */
export class CrearUsuarioDto extends UsuarioDto {
  @MaxLength(CONTRASENA_MAX, { message: `La contraseña no puede pasar de ${CONTRASENA_MAX} caracteres` })
  @MinLength(CONTRASENA_MIN, { message: `La contraseña debe tener al menos ${CONTRASENA_MIN} caracteres` })
  @IsString({ message: 'La contraseña debe ser texto' })
  contrasena: string;
}

export class ConsultaUsuariosDto extends ConsultaConEstadoDto {
  @IsUUID('all', { message: 'La plantilla no es válida' })
  @IsOptional()
  plantillaId?: string;

  @IsUUID('all', { message: 'La sucursal no es válida' })
  @IsOptional()
  sucursalId?: string;
}

// ---------------------------------------------------------------------------
// Plantillas de rol
// ---------------------------------------------------------------------------

export class PlantillaDto {
  @MaxLength(80, { message: 'El nombre no puede pasar de 80 caracteres' })
  @IsNotEmpty({ message: 'El nombre es obligatorio' })
  @IsString({ message: 'El nombre debe ser texto' })
  @Transform(({ value }) => limpiar(value))
  nombre: string;

  @MaxLength(200, { message: 'La descripción no puede pasar de 200 caracteres' })
  @IsString({ message: 'La descripción debe ser texto' })
  @Transform(({ value }) => limpiarOpcional(value))
  @IsOptional()
  descripcion?: string | null;

  @IsString({ each: true, message: 'Cada permiso debe ser un código de texto' })
  @ArrayMaxSize(200, { message: 'Demasiados permisos' })
  @IsArray({ message: 'permisos debe ser una lista' })
  @Transform(({ value }) => sinRepetidos(value))
  permisos: string[];
}

// ---------------------------------------------------------------------------
// Sucursales y campañas
// ---------------------------------------------------------------------------

export const TIPOS_SUCURSAL = ['sucursal', 'campana'] as const;
export type TipoSucursal = (typeof TIPOS_SUCURSAL)[number];

export class SucursalDto {
  @MaxLength(120, { message: 'El nombre no puede pasar de 120 caracteres' })
  @IsNotEmpty({ message: 'El nombre es obligatorio' })
  @IsString({ message: 'El nombre debe ser texto' })
  @Transform(({ value }) => limpiar(value))
  nombre: string;

  @IsIn(TIPOS_SUCURSAL, { message: 'El tipo debe ser "sucursal" o "campana"' })
  tipo: TipoSucursal;

  @MaxLength(300, { message: 'La dirección no puede pasar de 300 caracteres' })
  @IsString({ message: 'La dirección debe ser texto' })
  @Transform(({ value }) => limpiarOpcional(value))
  @IsOptional()
  direccion?: string | null;

  @Matches(/^(?=.*\d)[0-9+\- ]+$/, { message: 'El teléfono solo puede tener números, espacios, "+" y "-"' })
  @MaxLength(30, { message: 'El teléfono no puede pasar de 30 caracteres' })
  @IsString({ message: 'El teléfono debe ser texto' })
  @Transform(({ value }) => limpiarOpcional(value))
  @IsOptional()
  telefono?: string | null;

  /** Solo campañas (en una sucursal se guarda vacía). AAAA-MM-DD. */
  @Matches(FORMATO_FECHA, { message: 'La fecha de inicio debe tener el formato AAAA-MM-DD' })
  @IsString({ message: 'La fecha de inicio debe ser texto AAAA-MM-DD' })
  @Transform(({ value }) => limpiarOpcional(value))
  @IsOptional()
  fechaInicio?: string | null;

  @Matches(FORMATO_FECHA, { message: 'La fecha de fin debe tener el formato AAAA-MM-DD' })
  @IsString({ message: 'La fecha de fin debe ser texto AAAA-MM-DD' })
  @Transform(({ value }) => limpiarOpcional(value))
  @IsOptional()
  fechaFin?: string | null;
}

export class ConsultaSucursalesDto extends ConsultaConEstadoDto {
  @IsIn(TIPOS_SUCURSAL, { message: 'El tipo debe ser "sucursal" o "campana"' })
  @IsOptional()
  tipo?: TipoSucursal;
}

// ---------------------------------------------------------------------------
// Configuración de la óptica
// ---------------------------------------------------------------------------

export class ContactoDto {
  @Matches(/^(?=.*\d)[0-9+\- ]+$/, { message: 'El teléfono solo puede tener números, espacios, "+" y "-"' })
  @MaxLength(30, { message: 'El teléfono no puede pasar de 30 caracteres' })
  @IsString({ message: 'El teléfono debe ser texto' })
  @Transform(({ value }) => limpiarOpcional(value))
  @IsOptional()
  telefono?: string | null;

  @Matches(/^(?=.*\d)[0-9+\- ]+$/, { message: 'El WhatsApp solo puede tener números, espacios, "+" y "-"' })
  @MaxLength(30, { message: 'El WhatsApp no puede pasar de 30 caracteres' })
  @IsString({ message: 'El WhatsApp debe ser texto' })
  @Transform(({ value }) => limpiarOpcional(value))
  @IsOptional()
  whatsapp?: string | null;

  @MaxLength(150, { message: 'El correo no puede pasar de 150 caracteres' })
  @IsEmail({}, { message: 'El correo de contacto no es válido' })
  @IsString({ message: 'El correo debe ser texto' })
  @Transform(({ value }) => limpiarMinusculas(value))
  @IsOptional()
  correo?: string | null;

  @MaxLength(300, { message: 'La dirección no puede pasar de 300 caracteres' })
  @IsString({ message: 'La dirección debe ser texto' })
  @Transform(({ value }) => limpiarOpcional(value))
  @IsOptional()
  direccion?: string | null;

  @Matches(/^https?:\/\/\S+$/i, { message: 'El sitio web debe empezar con http:// o https://' })
  @MaxLength(200, { message: 'El sitio web no puede pasar de 200 caracteres' })
  @IsString({ message: 'El sitio web debe ser texto' })
  @Transform(({ value }) => limpiarOpcional(value))
  @IsOptional()
  sitioWeb?: string | null;
}

export class ConfiguracionClinicaDto {
  @IsBoolean({ message: 'Indica si se registra la presión intraocular (verdadero o falso)' })
  presionIntraocular: boolean;
}

export class ConfiguracionVentasDto {
  /** Prefijo del número de venta (H8), ej. "V-". null o vacío = sin prefijo. */
  @Matches(/^[A-Z0-9-]{1,10}$/, { message: 'El prefijo debe tener de 1 a 10 letras mayúsculas, números o guiones' })
  @IsString({ message: 'El prefijo debe ser texto' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() || null : value))
  @IsOptional()
  prefijoNumero?: string | null;

  /** Prefijo del número de la orden de trabajo (H8, parte B), ej. "OT-". */
  @Matches(/^[A-Z0-9-]{1,10}$/, { message: 'El prefijo debe tener de 1 a 10 letras mayúsculas, números o guiones' })
  @IsString({ message: 'El prefijo debe ser texto' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() || null : value))
  @IsOptional()
  prefijoOrden?: string | null;
}

export class ConfiguracionCotizadorDto {
  /** null = sin regla del total (por defecto). */
  @IsIn(['suma_ojos'], { message: 'La regla del total no es válida' })
  @IsOptional()
  reglaTotal?: 'suma_ojos' | null;
}

export class ConfiguracionReportesDto {
  /** Categoría cuyas unidades vendidas son las "monturas vendidas" (H10, E2). null = sin tarjeta. */
  @IsUUID('all', { message: 'La categoría no es válida' })
  @IsOptional()
  categoriaMonturasId?: string | null;
}

export class OrganizacionDto {
  @MaxLength(150, { message: 'El nombre no puede pasar de 150 caracteres' })
  @IsNotEmpty({ message: 'El nombre de la óptica es obligatorio' })
  @IsString({ message: 'El nombre debe ser texto' })
  @Transform(({ value }) => limpiar(value))
  nombre: string;

  /** Sufijo de los nombres de usuario (convención nombre.optica, D4). Vacío = sin exigencia. */
  @Matches(/^[a-z0-9-]{2,20}$/, { message: 'El sufijo debe tener de 2 a 20 letras minúsculas, números o guiones (sin punto)' })
  @IsString({ message: 'El sufijo debe ser texto' })
  @Transform(({ value }) => limpiarMinusculas(value))
  @IsOptional()
  sufijoUsuarios?: string | null;

  /** Prefijo de los códigos internos del inventario (D4 de H5), ej. "NT-". Si no se envía, no cambia. */
  @Matches(/^[A-Z0-9-]{1,10}$/, { message: 'El prefijo debe tener de 1 a 10 letras mayúsculas, números o guiones' })
  @IsString({ message: 'El prefijo debe ser texto' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() || null : value))
  @IsOptional()
  prefijoCodigos?: string | null;

  @ValidateNested()
  @Type(() => ContactoDto)
  @IsNotEmpty({ message: 'Los datos de contacto son obligatorios (pueden ir vacíos)' })
  contacto: ContactoDto;

  /** Configuración clínica (H6). Si no se envía, no cambia. */
  @ValidateNested()
  @Type(() => ConfiguracionClinicaDto)
  @IsOptional()
  clinica?: ConfiguracionClinicaDto;

  /** Regla del total del cotizador (H7). Si no se envía, no cambia. */
  @ValidateNested()
  @Type(() => ConfiguracionCotizadorDto)
  @IsOptional()
  cotizador?: ConfiguracionCotizadorDto;

  /** Configuración de ventas (H8). Si no se envía, no cambia. */
  @ValidateNested()
  @Type(() => ConfiguracionVentasDto)
  @IsOptional()
  ventas?: ConfiguracionVentasDto;

  /** Configuración de reportes (H10). Si no se envía, no cambia. */
  @ValidateNested()
  @Type(() => ConfiguracionReportesDto)
  @IsOptional()
  reportes?: ConfiguracionReportesDto;
}

// ---------------------------------------------------------------------------
// Auditoría
// ---------------------------------------------------------------------------

export class ConsultaAuditoriaDto extends ConsultaPaginadaDto {
  @IsUUID('all', { message: 'El usuario no es válido' })
  @IsOptional()
  usuarioId?: string;

  @Matches(/^[a-z_]{1,40}$/, { message: 'La entidad no es válida' })
  @IsString({ message: 'La entidad no es válida' })
  @IsOptional()
  entidad?: string;

  @Matches(/^[a-z_]{1,40}$/, { message: 'La acción no es válida' })
  @IsString({ message: 'La acción no es válida' })
  @IsOptional()
  accion?: string;

  @IsUUID('all', { message: 'El registro no es válido' })
  @IsOptional()
  entidadId?: string;

  @Matches(FORMATO_FECHA, { message: 'La fecha "desde" debe tener el formato AAAA-MM-DD' })
  @IsString({ message: 'La fecha "desde" debe ser texto AAAA-MM-DD' })
  @IsOptional()
  desde?: string;

  @Matches(FORMATO_FECHA, { message: 'La fecha "hasta" debe tener el formato AAAA-MM-DD' })
  @IsString({ message: 'La fecha "hasta" debe ser texto AAAA-MM-DD' })
  @IsOptional()
  hasta?: string;
}
