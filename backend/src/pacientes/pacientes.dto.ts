import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsNotEmpty, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';
import { ConsultaPaginadaDto } from '../comun/paginacion';
import { FORMATOS_EXPORTACION, FormatoExportacion } from '../comun/exportacion';

/*
 * DTO del módulo Pacientes. Los decoradores se evalúan de abajo hacia arriba (CLAUDE.md):
 * el de tipo (@IsString) va al final. Campos no declarados → 400.
 */

export const TIPOS_PACIENTE = ['propio', 'externo'] as const;
export type TipoPaciente = (typeof TIPOS_PACIENTE)[number];
export const ESTADOS_FILTRO = ['activos', 'inactivos', 'todos'] as const;
export type EstadoFiltro = (typeof ESTADOS_FILTRO)[number];

/** Recorta y une espacios repetidos. */
const limpiar = (v: unknown) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : v);
/** Igual que limpiar, pero el texto vacío pasa a null (campo opcional sin dato). */
const limpiarOpcional = (v: unknown) => {
  const t = limpiar(v);
  return t === '' ? null : t;
};
/** C.I.: sin espacios a los lados ni repetidos, en mayúsculas ("123456 lp" → "123456 LP"). */
const limpiarCi = (v: unknown) => {
  const t = limpiarOpcional(v);
  return typeof t === 'string' ? t.toUpperCase() : t;
};

export const FORMATO_FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** Cuerpo de POST /api/pacientes y PATCH /api/pacientes/:id (se envían todos los datos). */
export class PacienteDto {
  @IsIn(TIPOS_PACIENTE, { message: 'El tipo debe ser "propio" o "externo"' })
  tipo: TipoPaciente;

  @MaxLength(100, { message: 'Los nombres no pueden pasar de 100 caracteres' })
  @IsNotEmpty({ message: 'Los nombres son obligatorios' })
  @IsString({ message: 'Los nombres deben ser texto' })
  @Transform(({ value }) => limpiar(value))
  nombres: string;

  @MaxLength(100, { message: 'Los apellidos no pueden pasar de 100 caracteres' })
  @IsNotEmpty({ message: 'Los apellidos son obligatorios' })
  @IsString({ message: 'Los apellidos deben ser texto' })
  @Transform(({ value }) => limpiar(value))
  apellidos: string;

  /** Opcional mientras NALUX no confirme si es obligatorio (requisitos P, N3). Único por óptica. */
  @MaxLength(20, { message: 'El C.I. no puede pasar de 20 caracteres' })
  @IsString({ message: 'El C.I. debe ser texto' })
  @Transform(({ value }) => limpiarCi(value))
  @IsOptional()
  ci?: string | null;

  /** AAAA-MM-DD. Que no sea futura ni anterior a 1900 lo comprueba el servicio (con la fecha de La Paz). */
  @Matches(FORMATO_FECHA, { message: 'La fecha de nacimiento debe tener el formato AAAA-MM-DD' })
  @IsString({ message: 'La fecha de nacimiento debe ser texto AAAA-MM-DD' })
  @Transform(({ value }) => limpiarOpcional(value))
  @IsOptional()
  fechaNacimiento?: string | null;

  @Matches(/^(?=.*\d)[0-9+\- ]+$/, { message: 'El celular solo puede tener números, espacios, "+" y "-"' })
  @MaxLength(30, { message: 'El celular no puede pasar de 30 caracteres' })
  @IsString({ message: 'El celular debe ser texto' })
  @Transform(({ value }) => limpiarOpcional(value))
  @IsOptional()
  celular?: string | null;

  @MaxLength(300, { message: 'La dirección no puede pasar de 300 caracteres' })
  @IsString({ message: 'La dirección debe ser texto' })
  @Transform(({ value }) => limpiarOpcional(value))
  @IsOptional()
  direccion?: string | null;

  @MaxLength(100, { message: 'La ocupación no puede pasar de 100 caracteres' })
  @IsString({ message: 'La ocupación debe ser texto' })
  @Transform(({ value }) => limpiarOpcional(value))
  @IsOptional()
  ocupacion?: string | null;

  /**
   * Nº de historia clínica: texto libre opcional, único por óptica (Roger, 06/12/2026).
   * El FORMATO está pendiente de NALUX: no se genera ni se valida su forma.
   */
  @MaxLength(30, { message: 'El Nº de historia clínica no puede pasar de 30 caracteres' })
  @IsString({ message: 'El Nº de historia clínica debe ser texto' })
  @Transform(({ value }) => limpiarOpcional(value))
  @IsOptional()
  nroHistoria?: string | null;

  /** true = el usuario ya vio el aviso de posible duplicado por nombre y fecha, y registra igual. */
  @IsBoolean({ message: 'confirmarDuplicado debe ser verdadero o falso' })
  @IsOptional()
  confirmarDuplicado?: boolean;
}

/** Cuerpo de PATCH /api/pacientes/:id/estado */
export class EstadoPacienteDto {
  @IsBoolean({ message: 'activo debe ser verdadero o falso' })
  activo: boolean;
}

/** Filtros del listado y de la exportación. */
export class ConsultaPacientesDto extends ConsultaPaginadaDto {
  @IsIn(TIPOS_PACIENTE, { message: 'El tipo debe ser "propio" o "externo"' })
  @IsOptional()
  tipo?: TipoPaciente;

  @IsUUID('all', { message: 'La sucursal no es válida' })
  @IsOptional()
  sucursalId?: string;

  @IsIn(ESTADOS_FILTRO, { message: 'El estado debe ser "activos", "inactivos" o "todos"' })
  @IsOptional()
  estado?: EstadoFiltro;
}

export class ExportarPacientesDto extends ConsultaPacientesDto {
  @IsIn(FORMATOS_EXPORTACION, { message: 'El formato debe ser "xlsx" o "pdf"' })
  formato: FormatoExportacion;
}

/** Datos para buscar posibles duplicados antes de guardar. */
export class PosiblesDuplicadosDto {
  @MaxLength(20, { message: 'El C.I. no puede pasar de 20 caracteres' })
  @IsString({ message: 'El C.I. debe ser texto' })
  @Transform(({ value }) => limpiarCi(value))
  @IsOptional()
  ci?: string | null;

  @MaxLength(100, { message: 'Los nombres no pueden pasar de 100 caracteres' })
  @IsString({ message: 'Los nombres deben ser texto' })
  @Transform(({ value }) => limpiarOpcional(value))
  @IsOptional()
  nombres?: string | null;

  @MaxLength(100, { message: 'Los apellidos no pueden pasar de 100 caracteres' })
  @IsString({ message: 'Los apellidos deben ser texto' })
  @Transform(({ value }) => limpiarOpcional(value))
  @IsOptional()
  apellidos?: string | null;

  @Matches(FORMATO_FECHA, { message: 'La fecha de nacimiento debe tener el formato AAAA-MM-DD' })
  @IsString({ message: 'La fecha de nacimiento debe ser texto AAAA-MM-DD' })
  @Transform(({ value }) => limpiarOpcional(value))
  @IsOptional()
  fechaNacimiento?: string | null;

  /** Al editar: no contar al propio paciente como duplicado. */
  @IsUUID('all', { message: 'El paciente a excluir no es válido' })
  @IsOptional()
  excluirId?: string;
}
