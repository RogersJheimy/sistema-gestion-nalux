import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { Sesion } from '../auth/sesion';
import { zonaHoraria } from '../auth/sucursales';
import { registrarAuditoria } from '../comun/auditoria';
import { ArchivoGenerado, ColumnaExportacion, generarExportacion } from '../comun/exportacion';
import { Pagina, paginar, patronContiene } from '../comun/paginacion';
import { BaseDatosService } from '../contexto/base-datos.service';
import {
  ConsultaPacientesDto,
  ExportarPacientesDto,
  PacienteDto,
  PosiblesDuplicadosDto,
  TipoPaciente,
} from './pacientes.dto';

/** Fila del listado de pacientes (solo datos personales; nada clínico). */
export interface PacienteListado {
  id: string;
  tipo: TipoPaciente;
  nro_historia: string | null;
  nombres: string;
  apellidos: string;
  ci: string | null;
  celular: string | null;
  fecha_nacimiento: string | null;
  /** Años cumplidos a la fecha de hoy en ZONA_HORARIA. Se calcula; no se guarda. */
  edad: number | null;
  sucursal_registro_id: string | null;
  sucursal_registro: string | null;
  activo: boolean;
  creado_en: string;
}

/** Ficha del paciente: todo lo del listado más dirección, ocupación y quién lo registró. */
export interface PacienteFicha extends PacienteListado {
  direccion: string | null;
  ocupacion: string | null;
  creado_por: string | null;
  actualizado_en: string;
}

/** Coincidencia mostrada en el aviso de posible duplicado. */
export interface PacienteCoincidente {
  id: string;
  nombres: string;
  apellidos: string;
  ci: string | null;
  fecha_nacimiento: string | null;
  activo: boolean;
}

export interface PosiblesDuplicados {
  porCi: PacienteCoincidente[];
  porNombreFecha: PacienteCoincidente[];
}

/** Máximo de filas por exportación: más que eso pide afinar los filtros. */
export const LIMITE_EXPORTACION = 5000;
/** Máximo de palabras de búsqueda que se combinan. */
const MAX_PALABRAS = 6;

/**
 * Texto de búsqueda: nombres, apellidos, C.I. y celular, sin tildes y en minúsculas.
 * Es la MISMA expresión del índice ix_pacientes_busqueda (V004), para que se use.
 */
const TEXTO_BUSQUEDA = `sin_tildes(p.nombres || ' ' || p.apellidos || ' ' || coalesce(p.ci, '') || ' ' || coalesce(p.celular, ''))`;

const DESDE = `pacientes p
  LEFT JOIN sucursales s ON s.organizacion_id = p.organizacion_id AND s.id = p.sucursal_registro_id`;

/** Campos editables: nombre en el DTO → columna. */
const CAMPOS: Record<keyof Omit<PacienteDto, 'confirmarDuplicado'>, string> = {
  tipo: 'tipo',
  nombres: 'nombres',
  apellidos: 'apellidos',
  ci: 'ci',
  fechaNacimiento: 'fecha_nacimiento',
  celular: 'celular',
  direccion: 'direccion',
  ocupacion: 'ocupacion',
  nroHistoria: 'nro_historia',
};

/** Hoy (AAAA-MM-DD) en la zona horaria de la óptica. */
export function hoyEnZona(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: zonaHoraria(), year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

/** Columnas comunes del listado, la ficha y la exportación. `hoy` lo genera el servidor (no viene del cliente). */
function columnasListado(hoy: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(hoy)) throw new Error('Fecha de hoy inválida');
  return `p.id, p.tipo, p.nro_historia, p.nombres, p.apellidos, p.ci, p.celular,
    to_char(p.fecha_nacimiento, 'YYYY-MM-DD') AS fecha_nacimiento,
    CASE WHEN p.fecha_nacimiento IS NULL THEN NULL
         ELSE date_part('year', age(DATE '${hoy}', p.fecha_nacimiento))::int END AS edad,
    p.sucursal_registro_id, s.nombre AS sucursal_registro, p.activo, p.creado_en`;
}

function error409(mensaje: string, motivo: 'ci' | 'nro_historia' | 'nombre_fecha', campo: string, duplicados: PacienteCoincidente[]) {
  return new ConflictException({
    statusCode: 409,
    error: 'Conflicto',
    message: mensaje,
    motivo,
    duplicados,
    errores: [{ campo, mensajes: [mensaje] }],
  });
}

function errorDeCampo(campo: string, mensaje: string) {
  return new BadRequestException({ statusCode: 400, error: 'Datos no válidos', message: mensaje, errores: [{ campo, mensajes: [mensaje] }] });
}

/**
 * Pacientes de la óptica de la sesión. Todas las consultas usan el EntityManager de la
 * petición (transacción con app.organizacion_actual): RLS deja fuera a las demás ópticas.
 * Nunca se borra un paciente: se desactiva (activo = false).
 */
@Injectable()
export class PacientesService {
  constructor(private readonly baseDatos: BaseDatosService) {}

  private get m(): EntityManager {
    return this.baseDatos.manager();
  }

  /** Condiciones del listado y la exportación (todas parametrizadas). */
  private filtros(consulta: ConsultaPacientesDto, parametros: unknown[]): string[] {
    const condiciones: string[] = [];
    const palabras = (consulta.busqueda ?? '').split(/\s+/).filter(Boolean).slice(0, MAX_PALABRAS);
    for (const palabra of palabras) {
      parametros.push(patronContiene(palabra));
      condiciones.push(`${TEXTO_BUSQUEDA} LIKE sin_tildes($${parametros.length})`);
    }
    if (consulta.tipo) {
      parametros.push(consulta.tipo);
      condiciones.push(`p.tipo = $${parametros.length}::tipo_paciente`);
    }
    if (consulta.sucursalId) {
      parametros.push(consulta.sucursalId);
      condiciones.push(`p.sucursal_registro_id = $${parametros.length}`);
    }
    const estado = consulta.estado ?? 'activos';
    if (estado === 'activos') condiciones.push('p.activo');
    if (estado === 'inactivos') condiciones.push('NOT p.activo');
    return condiciones;
  }

  listar(consulta: ConsultaPacientesDto): Promise<Pagina<PacienteListado>> {
    const parametros: unknown[] = [];
    const condiciones = this.filtros(consulta, parametros);
    return paginar<PacienteListado>(this.m, consulta, {
      select: columnasListado(hoyEnZona()),
      desde: DESDE,
      condiciones,
      parametros,
      columnasOrden: {
        apellidos: 'p.apellidos',
        nombres: 'p.nombres',
        ci: 'p.ci',
        tipo: 'p.tipo',
        nro_historia: 'p.nro_historia',
        fecha_nacimiento: 'p.fecha_nacimiento',
        // Edad ascendente = menores primero (días desde una fecha fija: más días, más edad)
        edad: `(DATE '2000-01-01' - p.fecha_nacimiento)`,
        creado_en: 'p.creado_en',
      },
      ordenPorDefecto: { columna: 'apellidos', direccion: 'asc' },
      desempate: 'p.nombres, p.id',
    });
  }

  /** Sucursales y campañas de la óptica (también pasadas o inactivas) para el filtro "Registrado en". */
  opcionesFiltro(): Promise<{ sucursales: { id: string; nombre: string; tipo: string; activo: boolean }[] }> {
    return this.m
      .query(`SELECT id, nombre, tipo, activo FROM sucursales ORDER BY tipo, nombre`)
      .then((sucursales) => ({ sucursales }));
  }

  async ficha(id: string): Promise<PacienteFicha> {
    const [fila]: PacienteFicha[] = await this.m.query(
      `SELECT ${columnasListado(hoyEnZona())}, p.direccion, p.ocupacion, p.actualizado_en, u.nombre_completo AS creado_por
         FROM ${DESDE}
         LEFT JOIN usuarios u ON u.organizacion_id = p.organizacion_id AND u.id = p.creado_por
        WHERE p.id = $1`,
      [id],
    );
    if (!fila) throw new NotFoundException('Paciente no encontrado');
    return fila;
  }

  /** Posibles duplicados por C.I. (exacto) y por nombres + apellidos (sin tildes) + fecha de nacimiento. */
  async posiblesDuplicados(datos: PosiblesDuplicadosDto): Promise<PosiblesDuplicados> {
    const columnas = `p.id, p.nombres, p.apellidos, p.ci, to_char(p.fecha_nacimiento, 'YYYY-MM-DD') AS fecha_nacimiento, p.activo`;
    const excluir = datos.excluirId ?? null;
    const porCi: PacienteCoincidente[] = datos.ci
      ? await this.m.query(
          `SELECT ${columnas} FROM pacientes p WHERE p.ci = $1 AND ($2::uuid IS NULL OR p.id <> $2) LIMIT 5`,
          [datos.ci, excluir],
        )
      : [];
    const porNombreFecha: PacienteCoincidente[] =
      datos.nombres && datos.apellidos && datos.fechaNacimiento && !this.problemaFecha(datos.fechaNacimiento)
        ? await this.m.query(
            `SELECT ${columnas} FROM pacientes p
              WHERE p.fecha_nacimiento = $3::date
                AND sin_tildes(p.nombres) = sin_tildes($1) AND sin_tildes(p.apellidos) = sin_tildes($2)
                AND ($4::uuid IS NULL OR p.id <> $4)
              ORDER BY p.apellidos, p.nombres LIMIT 5`,
            [datos.nombres, datos.apellidos, datos.fechaNacimiento, excluir],
          )
        : [];
    return { porCi, porNombreFecha };
  }

  async crear(sesion: Sesion, datos: PacienteDto): Promise<PacienteFicha> {
    this.validarFechaNacimiento(datos.fechaNacimiento);
    await this.verificarDuplicados(datos, null, true);

    const columnas = Object.values(CAMPOS);
    const valores = Object.keys(CAMPOS).map((k) => datos[k as keyof typeof CAMPOS] ?? null);
    const [{ id }]: { id: string }[] = await this.conErroresDeUnicidad(() =>
      this.m.query(
        `INSERT INTO pacientes (organizacion_id, sucursal_registro_id, creado_por, ${columnas.join(', ')})
         VALUES ($1, $2, $3, ${columnas.map((_, i) => `$${i + 4}`).join(', ')})
         RETURNING id`,
        [sesion.organizacionId, sesion.sucursalId, sesion.usuarioId, ...valores],
      ),
    );
    await registrarAuditoria(this.m, sesion, 'crear', 'paciente', id, {
      datos: Object.fromEntries(Object.entries(CAMPOS).map(([k, c]) => [c, datos[k as keyof typeof CAMPOS] ?? null])),
      sucursal_registro_id: sesion.sucursalId,
      duplicado_confirmado: datos.confirmarDuplicado === true || undefined,
    });
    return this.ficha(id);
  }

  async editar(sesion: Sesion, id: string, datos: PacienteDto): Promise<PacienteFicha> {
    this.validarFechaNacimiento(datos.fechaNacimiento);
    const [actual]: Record<string, string | null>[] = await this.m.query(
      `SELECT ${Object.values(CAMPOS)
        .map((c) => (c === 'fecha_nacimiento' ? `to_char(fecha_nacimiento, 'YYYY-MM-DD') AS fecha_nacimiento` : `${c}::text AS ${c}`))
        .join(', ')}
         FROM pacientes WHERE id = $1 FOR UPDATE`,
      [id],
    );
    if (!actual) throw new NotFoundException('Paciente no encontrado');

    const cambios: Record<string, { antes: string | null; despues: string | null }> = {};
    for (const [clave, columna] of Object.entries(CAMPOS)) {
      const nuevo = (datos[clave as keyof typeof CAMPOS] as string | null | undefined) ?? null;
      if ((actual[columna] ?? null) !== nuevo) cambios[columna] = { antes: actual[columna] ?? null, despues: nuevo };
    }
    if (Object.keys(cambios).length === 0) return this.ficha(id);

    // El aviso por nombre + fecha solo se repite si cambió alguno de esos datos.
    const cambioIdentidad = ['nombres', 'apellidos', 'fecha_nacimiento'].some((c) => c in cambios);
    await this.verificarDuplicados(datos, id, cambioIdentidad);

    const columnas = Object.keys(cambios);
    const nuevos = columnas.map((c) => cambios[c].despues);
    await this.conErroresDeUnicidad(() =>
      this.m.query(
        `UPDATE pacientes SET ${columnas
          .map((c, i) => `${c} = $${i + 2}${c === 'tipo' ? '::tipo_paciente' : c === 'fecha_nacimiento' ? '::date' : ''}`)
          .join(', ')}, actualizado_en = now()
          WHERE id = $1`,
        [id, ...nuevos],
      ),
    );
    await registrarAuditoria(this.m, sesion, 'editar', 'paciente', id, {
      cambios,
      duplicado_confirmado: cambioIdentidad && datos.confirmarDuplicado === true ? true : undefined,
    });
    return this.ficha(id);
  }

  /** Desactivar o reactivar. Nunca se borra la fila. */
  async cambiarEstado(sesion: Sesion, id: string, activo: boolean): Promise<PacienteFicha> {
    const [actual]: { activo: boolean }[] = await this.m.query('SELECT activo FROM pacientes WHERE id = $1 FOR UPDATE', [id]);
    if (!actual) throw new NotFoundException('Paciente no encontrado');
    if (actual.activo !== activo) {
      await this.m.query('UPDATE pacientes SET activo = $2, actualizado_en = now() WHERE id = $1', [id, activo]);
      await registrarAuditoria(this.m, sesion, activo ? 'reactivar' : 'desactivar', 'paciente', id);
    }
    return this.ficha(id);
  }

  /** Archivo del listado FILTRADO (mismos filtros que GET /api/pacientes, sin paginar). */
  async exportar(sesion: Sesion, consulta: ExportarPacientesDto): Promise<ArchivoGenerado> {
    const parametros: unknown[] = [];
    const condiciones = this.filtros(consulta, parametros);
    const where = condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : '';
    parametros.push(LIMITE_EXPORTACION + 1);
    const filas: (PacienteListado & { direccion: string | null; ocupacion: string | null })[] = await this.m.query(
      `SELECT ${columnasListado(hoyEnZona())}, p.direccion, p.ocupacion
         FROM ${DESDE} ${where}
        ORDER BY p.apellidos, p.nombres, p.id
        LIMIT $${parametros.length}`,
      parametros,
    );
    if (filas.length > LIMITE_EXPORTACION) {
      throw new BadRequestException(
        `Hay más de ${LIMITE_EXPORTACION.toLocaleString('es-BO')} pacientes con esos filtros. Agrega filtros o una búsqueda y vuelve a exportar.`,
      );
    }

    const [{ optica, usuario }]: { optica: string; usuario: string }[] = await this.m.query(
      `SELECT (SELECT nombre FROM organizaciones WHERE id = app_organizacion_actual()) AS optica,
              (SELECT nombre_completo FROM usuarios WHERE id = $1) AS usuario`,
      [sesion.usuarioId],
    );
    const descripcion = await this.describirFiltros(consulta);
    const fechaTexto = (f: string | null) => (f ? f.split('-').reverse().join('/') : '');
    const columnas: ColumnaExportacion<(typeof filas)[number]>[] = [
      { titulo: 'Nº HC', valor: (p) => p.nro_historia, ancho: 12, pesoPdf: 0.8 },
      { titulo: 'Apellidos', valor: (p) => p.apellidos, ancho: 24, pesoPdf: 1.6 },
      { titulo: 'Nombres', valor: (p) => p.nombres, ancho: 24, pesoPdf: 1.6 },
      { titulo: 'C.I.', valor: (p) => p.ci, ancho: 14, pesoPdf: 1 },
      { titulo: 'Fecha de nacimiento', valor: (p) => fechaTexto(p.fecha_nacimiento), ancho: 14, pesoPdf: 1 },
      { titulo: 'Edad', valor: (p) => p.edad, ancho: 8, pesoPdf: 0.5 },
      { titulo: 'Celular', valor: (p) => p.celular, ancho: 14, pesoPdf: 1 },
      { titulo: 'Tipo', valor: (p) => (p.tipo === 'propio' ? 'Propio' : 'Externo'), ancho: 10, pesoPdf: 0.7 },
      { titulo: 'Registrado en', valor: (p) => p.sucursal_registro, ancho: 22, pesoPdf: 1.3 },
      { titulo: 'Estado', valor: (p) => (p.activo ? 'Activo' : 'Inactivo'), ancho: 10, pesoPdf: 0.7 },
      { titulo: 'Ocupación', valor: (p) => p.ocupacion, ancho: 20, pesoPdf: 1.1 },
      { titulo: 'Dirección', valor: (p) => p.direccion, ancho: 36, pesoPdf: 0 },
    ];
    const ahora = new Intl.DateTimeFormat('es-BO', { timeZone: zonaHoraria(), dateStyle: 'short', timeStyle: 'short' }).format(new Date());

    const archivo = await generarExportacion(consulta.formato, {
      titulo: 'Pacientes',
      subtitulos: [
        optica,
        `Filtros: ${descripcion}`,
        `${filas.length} paciente${filas.length === 1 ? '' : 's'} · Generado el ${ahora} por ${usuario}`,
      ],
      columnas,
      filas,
      archivo: `pacientes-${hoyEnZona()}`,
    });
    await registrarAuditoria(this.m, sesion, 'exportar', 'paciente', null, {
      formato: consulta.formato,
      filas: filas.length,
      filtros: {
        busqueda: consulta.busqueda ?? null,
        tipo: consulta.tipo ?? null,
        sucursal_id: consulta.sucursalId ?? null,
        estado: consulta.estado ?? 'activos',
      },
    });
    return archivo;
  }

  private async describirFiltros(consulta: ConsultaPacientesDto): Promise<string> {
    const partes: string[] = [];
    if (consulta.busqueda) partes.push(`búsqueda "${consulta.busqueda}"`);
    if (consulta.tipo) partes.push(consulta.tipo === 'propio' ? 'propios' : 'externos');
    if (consulta.sucursalId) {
      const [s]: { nombre: string }[] = await this.m.query('SELECT nombre FROM sucursales WHERE id = $1', [consulta.sucursalId]);
      partes.push(`registrados en ${s?.nombre ?? 'sucursal desconocida'}`);
    }
    const estado = consulta.estado ?? 'activos';
    partes.push(estado === 'activos' ? 'solo activos' : estado === 'inactivos' ? 'solo inactivos' : 'activos e inactivos');
    return partes.join(', ');
  }

  /**
   * C.I. y Nº HC repetidos → 409 siempre (son únicos por óptica).
   * Nombre + fecha de nacimiento repetidos → 409 "posible duplicado", salvo confirmarDuplicado.
   */
  private async verificarDuplicados(datos: PacienteDto, excluirId: string | null, revisarNombreFecha: boolean): Promise<void> {
    const encontrados = await this.posiblesDuplicados({
      ci: datos.ci ?? null,
      nombres: revisarNombreFecha ? datos.nombres : null,
      apellidos: revisarNombreFecha ? datos.apellidos : null,
      fechaNacimiento: revisarNombreFecha ? (datos.fechaNacimiento ?? null) : null,
      excluirId: excluirId ?? undefined,
    });
    if (encontrados.porCi.length > 0) {
      const p = encontrados.porCi[0];
      throw error409(`Ya existe un paciente con el C.I. ${datos.ci}: ${p.apellidos}, ${p.nombres}`, 'ci', 'ci', encontrados.porCi);
    }
    if (datos.nroHistoria) {
      const repetidos: PacienteCoincidente[] = await this.m.query(
        `SELECT p.id, p.nombres, p.apellidos, p.ci, to_char(p.fecha_nacimiento, 'YYYY-MM-DD') AS fecha_nacimiento, p.activo
           FROM pacientes p WHERE p.nro_historia = $1 AND ($2::uuid IS NULL OR p.id <> $2) LIMIT 1`,
        [datos.nroHistoria, excluirId],
      );
      if (repetidos.length > 0) {
        const p = repetidos[0];
        throw error409(
          `El Nº de historia clínica ${datos.nroHistoria} ya es de ${p.apellidos}, ${p.nombres}`,
          'nro_historia',
          'nroHistoria',
          repetidos,
        );
      }
    }
    if (encontrados.porNombreFecha.length > 0 && datos.confirmarDuplicado !== true) {
      throw error409(
        'Ya hay un paciente con el mismo nombre y fecha de nacimiento. Revisa si es la misma persona antes de registrarlo.',
        'nombre_fecha',
        'nombres',
        encontrados.porNombreFecha,
      );
    }
  }

  /** Problema de una fecha de nacimiento AAAA-MM-DD, o null si es válida: real, desde 1900 y no futura (hoy en ZONA_HORARIA). */
  private problemaFecha(fecha: string): string | null {
    const [a, m, d] = fecha.split('-').map(Number);
    const f = new Date(Date.UTC(a, m - 1, d));
    if (f.getUTCFullYear() !== a || f.getUTCMonth() !== m - 1 || f.getUTCDate() !== d) return 'La fecha de nacimiento no existe';
    if (a < 1900) return 'La fecha de nacimiento no puede ser anterior a 1900';
    if (fecha > hoyEnZona()) return 'La fecha de nacimiento no puede ser futura';
    return null;
  }

  private validarFechaNacimiento(fecha: string | null | undefined): void {
    const problema = fecha ? this.problemaFecha(fecha) : null;
    if (problema) throw errorDeCampo('fechaNacimiento', problema);
  }

  /** Si dos registros simultáneos chocan en un índice único, responde 409 en lugar de 500. */
  private async conErroresDeUnicidad<T>(trabajo: () => Promise<T>): Promise<T> {
    try {
      return await trabajo();
    } catch (e) {
      const error = e as { driverError?: { code?: string; constraint?: string }; code?: string; constraint?: string };
      const codigo = error.driverError?.code ?? error.code;
      const restriccion = error.driverError?.constraint ?? error.constraint;
      if (codigo === '23505' && restriccion === 'uq_pacientes_org_ci') {
        throw error409('Ya existe un paciente con ese C.I.', 'ci', 'ci', []);
      }
      if (codigo === '23505' && restriccion === 'uq_pacientes_org_nro_historia') {
        throw error409('Ese Nº de historia clínica ya está en uso', 'nro_historia', 'nroHistoria', []);
      }
      throw e;
    }
  }
}
