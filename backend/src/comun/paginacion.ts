import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import type { EntityManager } from 'typeorm';

/**
 * Parámetros estándar de todo listado: ?pagina=1&tamano=20&busqueda=...&orden=columna&direccion=asc|desc
 * Cada listado extiende esta clase si necesita filtros propios.
 * Decoradores de abajo hacia arriba (ver CLAUDE.md): el de tipo va al final.
 */
export class ConsultaPaginadaDto {
  @Max(1_000_000, { message: 'La página es demasiado grande' })
  @Min(1, { message: 'La página debe ser 1 o mayor' })
  @IsInt({ message: 'La página debe ser un número entero' })
  @Type(() => Number)
  @IsOptional()
  pagina?: number;

  @Max(100, { message: 'El tamaño de página máximo es 100' })
  @Min(1, { message: 'El tamaño de página debe ser 1 o mayor' })
  @IsInt({ message: 'El tamaño de página debe ser un número entero' })
  @Type(() => Number)
  @IsOptional()
  tamano?: number;

  @MaxLength(100, { message: 'La búsqueda es demasiado larga (máximo 100 caracteres)' })
  @IsString({ message: 'La búsqueda debe ser texto' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsOptional()
  busqueda?: string;

  @MaxLength(40, { message: 'La columna de orden no es válida' })
  @IsString({ message: 'La columna de orden no es válida' })
  @IsOptional()
  orden?: string;

  @IsIn(['asc', 'desc'], { message: 'La dirección del orden debe ser "asc" o "desc"' })
  @IsOptional()
  direccion?: 'asc' | 'desc';
}

/** Respuesta estándar de todo listado. */
export interface Pagina<T> {
  datos: T[];
  total: number;
  pagina: number;
  tamano: number;
  paginas: number;
}

export const TAMANO_POR_DEFECTO = 20;

export interface OpcionesPaginar {
  /** Columnas del SELECT, ej. "p.id, p.nombres". */
  select: string;
  /** FROM y JOIN, ej. "pacientes p LEFT JOIN sucursales s ON ...". */
  desde: string;
  /** Condiciones ya parametrizadas con $1, $2…; se unen con AND. Vacío = sin filtro. */
  condiciones?: string[];
  parametros?: unknown[];
  /**
   * Lista blanca: nombre que envía el cliente → expresión SQL.
   * Solo estas columnas se pueden ordenar (evita inyección SQL en ORDER BY).
   */
  columnasOrden: Record<string, string>;
  ordenPorDefecto: { columna: string; direccion: 'asc' | 'desc' };
  /** Desempate estable para que la paginación no repita ni salte filas, ej. "p.id". */
  desempate: string;
}

/**
 * Ejecuta el listado y el conteo con el EntityManager de la petición (contexto de organización y RLS).
 * Si la columna de orden pedida no está en la lista blanca, se usa la de por defecto.
 */
export async function paginar<T>(m: EntityManager, consulta: ConsultaPaginadaDto, opciones: OpcionesPaginar): Promise<Pagina<T>> {
  const pagina = consulta.pagina ?? 1;
  const tamano = consulta.tamano ?? TAMANO_POR_DEFECTO;
  const parametros = [...(opciones.parametros ?? [])];
  const where = opciones.condiciones?.length ? `WHERE ${opciones.condiciones.join(' AND ')}` : '';

  const ordenValido = !!consulta.orden && Object.prototype.hasOwnProperty.call(opciones.columnasOrden, consulta.orden);
  const columna = ordenValido ? consulta.orden! : opciones.ordenPorDefecto.columna;
  const direccion = ordenValido ? (consulta.direccion ?? 'asc') : opciones.ordenPorDefecto.direccion;
  const orden = `ORDER BY ${opciones.columnasOrden[columna]} ${direccion === 'desc' ? 'DESC' : 'ASC'} NULLS LAST, ${opciones.desempate}`;

  const [{ total }]: { total: string }[] = await m.query(`SELECT count(*) AS total FROM ${opciones.desde} ${where}`, parametros);
  const n = parametros.length;
  const datos: T[] = await m.query(
    `SELECT ${opciones.select} FROM ${opciones.desde} ${where} ${orden} LIMIT $${n + 1} OFFSET $${n + 2}`,
    [...parametros, tamano, (pagina - 1) * tamano],
  );
  const totalNumero = Number(total);
  return { datos, total: totalNumero, pagina, tamano, paginas: Math.max(1, Math.ceil(totalNumero / tamano)) };
}

/** Patrón ILIKE "contiene", escapando %, _ y \ que escriba el usuario. */
export function patronContiene(texto: string): string {
  return `%${texto.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}
