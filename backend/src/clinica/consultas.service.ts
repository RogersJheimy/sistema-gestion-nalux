import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { configuracionClinica, type ConfiguracionClinica } from '../administracion/organizacion.service';
import type { Sesion } from '../auth/sesion';
import { zonaHoraria } from '../auth/sucursales';
import { registrarAuditoria } from '../comun/auditoria';
import { errorDeCampo, errorPostgres, prohibido } from '../comun/errores';
import { paginar, patronContiene, type Pagina } from '../comun/paginacion';
import { hoyEnZona } from '../pacientes/pacientes.service';
import { BaseDatosService } from '../contexto/base-datos.service';
import type { ConsultaConsultasDto, CrearConsultaDto, EditarConsultaDto, RefraccionDto, ValorDto } from './clinica.dto';
import { FORMATOS, seccionesActivas, type Ojo, type SeccionClinica } from './formulario';

export type EstadoConsulta = 'borrador' | 'cerrada';
export type TipoRefraccion = 'anterior' | 'autorrefractometria' | 'final';
export const TIPOS_REFRACCION: TipoRefraccion[] = ['anterior', 'autorrefractometria', 'final'];

/** Columnas numéricas de una refracción (y de una medida). */
export const COLUMNAS_REFRACCION = [
  ['esferaOd', 'esfera_od'],
  ['cilindroOd', 'cilindro_od'],
  ['ejeOd', 'eje_od'],
  ['esferaOi', 'esfera_oi'],
  ['cilindroOi', 'cilindro_oi'],
  ['ejeOi', 'eje_oi'],
  ['dipOd', 'dip_od'],
  ['dipOi', 'dip_oi'],
  ['dipTotal', 'dip_total'],
  ['addOd', 'add_od'],
  ['addOi', 'add_oi'],
] as const;
const SOLO_FINAL = new Set(['dipOd', 'dipOi', 'dipTotal', 'addOd', 'addOi']);
export const SELECT_REFRACCION = COLUMNAS_REFRACCION.map(([, c]) => `${c}::float8 AS ${c}`).join(', ');

export type Refraccion = Record<(typeof COLUMNAS_REFRACCION)[number][1], number | null>;

export interface ConsultaListado {
  id: string;
  fecha_hora: string;
  estado: EstadoConsulta;
  paciente_id: string;
  paciente: string;
  profesional_id: string;
  profesional: string;
  sucursal: string;
}

export interface ConsultaHistorial extends ConsultaListado {
  motivo: string;
  diagnostico: string | null;
}

export interface Medida extends Refraccion {
  id: string;
  origen: 'consulta' | 'receta_externa';
  consulta_id: string | null;
  fecha: string;
  /** Solo en recetas externas (H7). */
  fecha_receta: string | null;
  emitida_por: string | null;
  notas: string | null;
  creado_por: string;
}

export interface FichaConsulta {
  id: string;
  fecha_hora: string;
  estado: EstadoConsulta;
  motivo: string;
  diagnostico: string | null;
  tratamiento: string | null;
  control: string | null;
  cerrada_en: string | null;
  cerrada_por: string | null;
  profesional_id: string;
  profesional: string;
  sucursal: string;
  paciente: {
    id: string;
    nombres: string;
    apellidos: string;
    tipo: 'propio' | 'externo';
    ci: string | null;
    edad: number | null;
    ocupacion: string | null;
    celular: string | null;
    nro_historia: string | null;
    activo: boolean;
  };
  antecedentes: { oculares: string | null; sistemicos: string | null; farmacologicos: string | null; familiares: string | null };
  valores: { seccion: string; campo: string; ojo: Ojo | null; valor: string }[];
  refracciones: Partial<Record<TipoRefraccion, Refraccion>>;
  notas: { id: string; texto: string; usuario: string; creado_en: string }[];
  adjuntos: { id: string; nombre_original: string; tipo: string; tamano: number; descripcion: string | null; subido_por: string; creado_en: string }[];
  medida_id: string | null;
  /** El usuario de la sesión puede editar y cerrar este borrador (C10). */
  puede_editar: boolean;
  /** Secciones de evaluación activas para la óptica (para dibujar el formulario). */
  secciones: SeccionClinica[];
}

/**
 * Consulta clínica (H6). Todo lo de aquí es dato clínico: el controlador exige clinica.ver
 * para leer y clinica.ver + clinica.registrar para escribir.
 *
 * - Un borrador solo lo editan y cierran quien lo abrió o la administradora general (C10).
 * - Una consulta cerrada no se edita (409); además el trigger de V007 lo impide en la base.
 * - Abrir una consulta o el historial de un paciente queda en auditoría (ver_historia).
 *   La auditoría nunca guarda valores clínicos, solo qué se hizo.
 */
@Injectable()
export class ConsultasService {
  constructor(private readonly baseDatos: BaseDatosService) {}

  private get m(): EntityManager {
    return this.baseDatos.manager();
  }

  async configuracion(): Promise<ConfiguracionClinica> {
    const [fila]: { configuracion: Record<string, unknown> }[] = await this.m.query(
      'SELECT configuracion FROM organizaciones WHERE id = app_organizacion_actual()',
    );
    return configuracionClinica(fila?.configuracion);
  }

  async formulario(): Promise<{ secciones: SeccionClinica[]; configuracion: ConfiguracionClinica }> {
    const configuracion = await this.configuracion();
    return { secciones: seccionesActivas(configuracion), configuracion };
  }

  // -------------------------------------------------------------------------
  // Listados
  // -------------------------------------------------------------------------

  /** Listado del módulo: sin motivo ni diagnóstico (lo clínico se ve al abrir la consulta, auditado). */
  listar(consulta: ConsultaConsultasDto): Promise<Pagina<ConsultaListado>> {
    const condiciones: string[] = [];
    const parametros: unknown[] = [];
    const filtro = (valor: unknown, sql: (n: number) => string) => {
      if (valor === undefined || valor === null || valor === '') return;
      parametros.push(valor);
      condiciones.push(sql(parametros.length));
    };
    filtro(consulta.estado, (n) => `c.estado = $${n}`);
    filtro(consulta.profesionalId, (n) => `c.profesional_id = $${n}`);
    filtro(consulta.sucursalId, (n) => `c.sucursal_id = $${n}`);
    if (consulta.desde || consulta.hasta) {
      parametros.push(zonaHoraria());
      const zona = `$${parametros.length}`;
      filtro(consulta.desde, (n) => `c.fecha_hora >= ($${n}::date)::timestamp AT TIME ZONE ${zona}`);
      filtro(consulta.hasta, (n) => `c.fecha_hora < ($${n}::date + 1)::timestamp AT TIME ZONE ${zona}`);
    }
    for (const palabra of (consulta.busqueda ?? '').split(/\s+/).filter(Boolean).slice(0, 5)) {
      parametros.push(patronContiene(palabra));
      condiciones.push(`sin_tildes(p.nombres || ' ' || p.apellidos || ' ' || coalesce(p.ci, '')) LIKE sin_tildes($${parametros.length})`);
    }
    return paginar<ConsultaListado>(this.m, consulta, {
      select: `c.id, c.fecha_hora, c.estado, c.paciente_id, p.apellidos || ', ' || p.nombres AS paciente,
               c.profesional_id, u.nombre_completo AS profesional, s.nombre AS sucursal`,
      desde: `consultas c JOIN pacientes p ON p.id = c.paciente_id JOIN usuarios u ON u.id = c.profesional_id
              JOIN sucursales s ON s.id = c.sucursal_id`,
      condiciones,
      parametros,
      columnasOrden: { fecha_hora: 'c.fecha_hora', paciente: 'p.apellidos', estado: 'c.estado', profesional: 'u.nombre_completo' },
      ordenPorDefecto: { columna: 'fecha_hora', direccion: 'desc' },
      desempate: 'c.id',
    });
  }

  /** Historial clínico del paciente (pestaña de su ficha). Auditado como ver_historia del paciente. */
  async historialPaciente(sesion: Sesion, pacienteId: string): Promise<{ consultas: ConsultaHistorial[]; medidas: Medida[] }> {
    await this.paciente(pacienteId);
    const consultas: ConsultaHistorial[] = await this.m.query(
      `SELECT c.id, c.fecha_hora, c.estado, c.motivo, c.diagnostico, c.paciente_id, p.apellidos || ', ' || p.nombres AS paciente,
              c.profesional_id, u.nombre_completo AS profesional, s.nombre AS sucursal
         FROM consultas c JOIN pacientes p ON p.id = c.paciente_id JOIN usuarios u ON u.id = c.profesional_id
         JOIN sucursales s ON s.id = c.sucursal_id
        WHERE c.paciente_id = $1
        ORDER BY c.fecha_hora DESC, c.id
        LIMIT 500`,
      [pacienteId],
    );
    const medidas = await this.medidas(pacienteId);
    await registrarAuditoria(this.m, sesion, 'ver_historia', 'paciente', pacienteId, { consultas: consultas.length });
    return { consultas, medidas };
  }

  private medidas(pacienteId: string): Promise<Medida[]> {
    return this.m.query(
      `SELECT me.id, me.origen, me.consulta_id, me.fecha, to_char(me.fecha_receta, 'YYYY-MM-DD') AS fecha_receta, me.emitida_por, me.notas,
              u.nombre_completo AS creado_por, ${SELECT_REFRACCION.replace(/(\w+)::/g, 'me.$1::')}
         FROM medidas me JOIN usuarios u ON u.id = me.creado_por
        WHERE me.paciente_id = $1 AND me.activo
        ORDER BY me.fecha DESC, me.creado_en DESC, me.id`,
      [pacienteId],
    );
  }

  // -------------------------------------------------------------------------
  // Crear, abrir, editar y cerrar
  // -------------------------------------------------------------------------

  /**
   * Nuevo borrador en la sucursal activa. Se precargan (mejora aprobada, C7):
   * - los antecedentes de la última consulta del paciente;
   * - la refracción ANTERIOR con la refracción FINAL de la última consulta cerrada.
   */
  async crear(sesion: Sesion, datos: CrearConsultaDto): Promise<FichaConsulta> {
    const paciente = await this.paciente(datos.pacienteId).catch(() => {
      throw errorDeCampo('pacienteId', 'El paciente no existe');
    });
    if (!paciente.activo) throw errorDeCampo('pacienteId', 'El paciente está desactivado: reactívalo para registrar una consulta');

    const [{ id }]: { id: string }[] = await this.m.query(
      `INSERT INTO consultas (organizacion_id, paciente_id, sucursal_id, profesional_id, motivo)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [sesion.organizacionId, datos.pacienteId, sesion.sucursalId, sesion.usuarioId, datos.motivo],
    );

    const [anteriorAntecedentes] = await this.m.query(
      `SELECT a.oculares, a.sistemicos, a.farmacologicos, a.familiares
         FROM consultas c JOIN consulta_antecedentes a ON a.consulta_id = c.id
        WHERE c.paciente_id = $1 AND c.id <> $2
        ORDER BY c.fecha_hora DESC, c.id LIMIT 1`,
      [datos.pacienteId, id],
    );
    await this.m.query(
      `INSERT INTO consulta_antecedentes (organizacion_id, consulta_id, oculares, sistemicos, farmacologicos, familiares)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        sesion.organizacionId,
        id,
        anteriorAntecedentes?.oculares ?? null,
        anteriorAntecedentes?.sistemicos ?? null,
        anteriorAntecedentes?.farmacologicos ?? null,
        anteriorAntecedentes?.familiares ?? null,
      ],
    );

    const [finalAnterior] = await this.m.query(
      `SELECT r.esfera_od, r.cilindro_od, r.eje_od, r.esfera_oi, r.cilindro_oi, r.eje_oi, c.id AS consulta_id
         FROM consultas c JOIN consulta_refracciones r ON r.consulta_id = c.id AND r.tipo = 'final'
        WHERE c.paciente_id = $1 AND c.estado = 'cerrada'
        ORDER BY c.fecha_hora DESC, c.id LIMIT 1`,
      [datos.pacienteId],
    );
    if (finalAnterior) {
      await this.m.query(
        `INSERT INTO consulta_refracciones (organizacion_id, consulta_id, tipo, esfera_od, cilindro_od, eje_od, esfera_oi, cilindro_oi, eje_oi)
         VALUES ($1, $2, 'anterior', $3, $4, $5, $6, $7, $8)`,
        [
          sesion.organizacionId,
          id,
          finalAnterior.esfera_od,
          finalAnterior.cilindro_od,
          finalAnterior.eje_od,
          finalAnterior.esfera_oi,
          finalAnterior.cilindro_oi,
          finalAnterior.eje_oi,
        ],
      );
    }
    await registrarAuditoria(this.m, sesion, 'crear', 'consulta', id, {
      paciente_id: datos.pacienteId,
      precarga: { antecedentes: !!anteriorAntecedentes, refraccion_anterior_de: finalAnterior?.consulta_id ?? null },
    });
    return this.ficha(sesion, id, false);
  }

  /** Abre una consulta. Con `auditar`, queda ver_historia en la auditoría (C14). */
  async ficha(sesion: Sesion, id: string, auditar = true): Promise<FichaConsulta> {
    const [c] = await this.m.query(
      `SELECT c.id, c.fecha_hora, c.estado, c.motivo, c.diagnostico, c.tratamiento, c.control, c.cerrada_en,
              uc.nombre_completo AS cerrada_por, c.profesional_id, u.nombre_completo AS profesional, s.nombre AS sucursal,
              c.paciente_id
         FROM consultas c JOIN usuarios u ON u.id = c.profesional_id JOIN sucursales s ON s.id = c.sucursal_id
         LEFT JOIN usuarios uc ON uc.id = c.cerrada_por
        WHERE c.id = $1`,
      [id],
    );
    if (!c) throw new NotFoundException('Consulta no encontrada');
    const paciente = await this.paciente(c.paciente_id);
    const [antecedentes] = await this.m.query(
      'SELECT oculares, sistemicos, farmacologicos, familiares FROM consulta_antecedentes WHERE consulta_id = $1',
      [id],
    );
    const valores = await this.m.query(
      'SELECT seccion, campo, ojo, valor FROM consulta_valores WHERE consulta_id = $1 AND valor IS NOT NULL ORDER BY seccion, campo, ojo',
      [id],
    );
    const filasRefraccion: (Refraccion & { tipo: TipoRefraccion })[] = await this.m.query(
      `SELECT tipo, ${SELECT_REFRACCION} FROM consulta_refracciones WHERE consulta_id = $1`,
      [id],
    );
    const refracciones: FichaConsulta['refracciones'] = {};
    for (const { tipo, ...r } of filasRefraccion) refracciones[tipo] = r;
    const notas = await this.m.query(
      `SELECT n.id, n.texto, u.nombre_completo AS usuario, n.creado_en
         FROM consulta_notas n JOIN usuarios u ON u.id = n.usuario_id
        WHERE n.consulta_id = $1 ORDER BY n.creado_en, n.id`,
      [id],
    );
    const adjuntos = await this.m.query(
      `SELECT a.id, a.nombre_original, a.tipo, a.tamano, a.descripcion, u.nombre_completo AS subido_por, a.creado_en
         FROM consulta_adjuntos a JOIN usuarios u ON u.id = a.subido_por
        WHERE a.consulta_id = $1 AND a.activo ORDER BY a.creado_en, a.id`,
      [id],
    );
    const [medida] = await this.m.query('SELECT id FROM medidas WHERE consulta_id = $1', [id]);
    if (auditar) await registrarAuditoria(this.m, sesion, 'ver_historia', 'consulta', id, { paciente_id: c.paciente_id });

    const { paciente_id: _, ...resto } = c;
    return {
      ...resto,
      paciente,
      antecedentes: antecedentes ?? { oculares: null, sistemicos: null, farmacologicos: null, familiares: null },
      valores,
      refracciones,
      notas,
      adjuntos,
      medida_id: medida?.id ?? null,
      puede_editar: c.estado === 'borrador' && this.esResponsable(sesion, c.profesional_id),
      secciones: seccionesActivas(await this.configuracion()),
    };
  }

  /** Guarda el borrador completo (todo lo que tiene el formulario). */
  async editar(sesion: Sesion, id: string, datos: EditarConsultaDto): Promise<FichaConsulta> {
    await this.borradorPropio(sesion, id);
    const secciones = seccionesActivas(await this.configuracion());
    const valores = this.validarValores(datos.valores ?? [], secciones);
    this.validarRefracciones(datos);

    try {
      await this.m.query(
        `UPDATE consultas SET motivo = $2, diagnostico = $3, tratamiento = $4, control = $5, actualizado_en = now() WHERE id = $1`,
        [id, datos.motivo, datos.diagnostico ?? null, datos.tratamiento ?? null, datos.control ?? null],
      );
      const a = datos.antecedentes ?? {};
      await this.m.query(
        `INSERT INTO consulta_antecedentes (organizacion_id, consulta_id, oculares, sistemicos, farmacologicos, familiares)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (organizacion_id, consulta_id) DO UPDATE
           SET oculares = EXCLUDED.oculares, sistemicos = EXCLUDED.sistemicos, farmacologicos = EXCLUDED.farmacologicos,
               familiares = EXCLUDED.familiares, actualizado_en = now()`,
        [sesion.organizacionId, id, a.oculares ?? null, a.sistemicos ?? null, a.farmacologicos ?? null, a.familiares ?? null],
      );

      // Valores: lo que no viene queda vacío (NULL; nalux_app no borra filas).
      await this.m.query('UPDATE consulta_valores SET valor = NULL, actualizado_en = now() WHERE consulta_id = $1 AND valor IS NOT NULL', [id]);
      for (const v of valores) {
        await this.m.query(
          `INSERT INTO consulta_valores (organizacion_id, consulta_id, seccion, campo, ojo, valor)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (organizacion_id, consulta_id, seccion, campo, ojo) DO UPDATE SET valor = EXCLUDED.valor, actualizado_en = now()`,
          [sesion.organizacionId, id, v.seccion, v.campo, v.ojo ?? null, v.valor],
        );
      }

      for (const tipo of TIPOS_REFRACCION) {
        const r = datos.refracciones?.[tipo];
        const numeros = COLUMNAS_REFRACCION.map(([clave]) => numero(r?.[clave]));
        await this.m.query(
          `INSERT INTO consulta_refracciones (organizacion_id, consulta_id, tipo, ${COLUMNAS_REFRACCION.map(([, c]) => c).join(', ')})
           VALUES ($1, $2, $3, ${COLUMNAS_REFRACCION.map((_, i) => `$${i + 4}`).join(', ')})
           ON CONFLICT (organizacion_id, consulta_id, tipo) DO UPDATE SET
             ${COLUMNAS_REFRACCION.map(([, c]) => `${c} = EXCLUDED.${c}`).join(', ')}, actualizado_en = now()`,
          [sesion.organizacionId, id, tipo, ...numeros],
        );
      }
    } catch (e) {
      throw this.traducir(e);
    }

    // Sin valores clínicos en la auditoría: solo qué secciones tienen datos.
    await registrarAuditoria(this.m, sesion, 'editar', 'consulta', id, {
      secciones_con_datos: [...new Set(valores.map((v) => v.seccion))],
      refracciones_con_datos: TIPOS_REFRACCION.filter((t) => tieneDatos(datos.refracciones?.[t])),
    });
    return this.ficha(sesion, id, false);
  }

  /**
   * Cierra el borrador. Si tiene refracción final con datos, genera la MEDIDA del paciente
   * (origen "consulta"). Después no se puede editar: solo notas y fotos.
   */
  async cerrar(sesion: Sesion, id: string): Promise<FichaConsulta> {
    const c = await this.borradorPropio(sesion, id);
    try {
      await this.m.query(
        `UPDATE consultas SET estado = 'cerrada', cerrada_en = now(), cerrada_por = $2, actualizado_en = now() WHERE id = $1`,
        [id, sesion.usuarioId],
      );
    } catch (e) {
      throw this.traducir(e);
    }
    const [final]: Refraccion[] = await this.m.query(
      `SELECT ${SELECT_REFRACCION} FROM consulta_refracciones WHERE consulta_id = $1 AND tipo = 'final'`,
      [id],
    );
    let medidaId: string | null = null;
    if (final && Object.values(final).some((v) => v !== null)) {
      const columnas = COLUMNAS_REFRACCION.map(([, col]) => col);
      const [fila]: { id: string }[] = await this.m.query(
        `INSERT INTO medidas (organizacion_id, paciente_id, origen, consulta_id, creado_por, ${columnas.join(', ')})
         VALUES ($1, $2, 'consulta', $3, $4, ${columnas.map((_, i) => `$${i + 5}`).join(', ')}) RETURNING id`,
        [sesion.organizacionId, c.paciente_id, id, sesion.usuarioId, ...columnas.map((col) => final[col])],
      );
      medidaId = fila.id;
    }
    await registrarAuditoria(this.m, sesion, 'cerrar', 'consulta', id, { medida_id: medidaId });
    return this.ficha(sesion, id, false);
  }

  /** Nota sobre una consulta CERRADA (trazabilidad clínica). Cualquier usuario con clinica.registrar. */
  async agregarNota(sesion: Sesion, id: string, texto: string): Promise<FichaConsulta> {
    const [c]: { estado: EstadoConsulta }[] = await this.m.query('SELECT estado FROM consultas WHERE id = $1', [id]);
    if (!c) throw new NotFoundException('Consulta no encontrada');
    if (c.estado !== 'cerrada') throw errorDeCampo('texto', 'La consulta todavía es un borrador: edítala directamente');
    const [{ id: notaId }]: { id: string }[] = await this.m.query(
      'INSERT INTO consulta_notas (organizacion_id, consulta_id, texto, usuario_id) VALUES ($1, $2, $3, $4) RETURNING id',
      [sesion.organizacionId, id, texto, sesion.usuarioId],
    );
    await registrarAuditoria(this.m, sesion, 'agregar_nota', 'consulta', id, { nota_id: notaId });
    return this.ficha(sesion, id, false);
  }

  // -------------------------------------------------------------------------
  // Apoyo
  // -------------------------------------------------------------------------

  /** Quien abrió el borrador o la administradora general (C10). */
  esResponsable(sesion: Sesion, profesionalId: string): boolean {
    return sesion.esAdministradorGeneral || sesion.usuarioId === profesionalId;
  }

  /** Bloquea la consulta y exige que sea un borrador del usuario (o de cualquiera, si es administradora general). */
  async borradorPropio(sesion: Sesion, id: string): Promise<{ paciente_id: string; profesional_id: string }> {
    const [c]: { estado: EstadoConsulta; paciente_id: string; profesional_id: string }[] = await this.m.query(
      'SELECT estado, paciente_id, profesional_id FROM consultas WHERE id = $1 FOR UPDATE',
      [id],
    );
    if (!c) throw new NotFoundException('Consulta no encontrada');
    if (c.estado === 'cerrada') throw this.cerrada();
    if (!this.esResponsable(sesion, c.profesional_id)) {
      throw prohibido('Solo quien abrió esta consulta o la administradora general pueden editarla y cerrarla');
    }
    return c;
  }

  /** Datos personales del paciente para el encabezado de la consulta (404 si no es de la óptica). */
  async paciente(id: string): Promise<FichaConsulta['paciente']> {
    const [p] = await this.m.query(
      `SELECT id, nombres, apellidos, tipo, ci, ocupacion, celular, nro_historia, activo,
              CASE WHEN fecha_nacimiento IS NULL THEN NULL
                   ELSE date_part('year', age($2::date, fecha_nacimiento))::int END AS edad
         FROM pacientes WHERE id = $1`,
      [id, hoyEnZona()],
    );
    if (!p) throw new NotFoundException('Paciente no encontrado');
    return p;
  }

  cerrada() {
    return new ConflictException({ statusCode: 409, error: 'Conflicto', message: 'La consulta está cerrada: no se edita. Agrega una nota.' });
  }

  private traducir(e: unknown) {
    if (errorPostgres(e).codigo === 'NX002') return this.cerrada();
    return e;
  }

  /** Comprueba cada valor contra formulario.ts: sección activa, campo, ojo y formato (C13). */
  private validarValores(valores: ValorDto[], secciones: SeccionClinica[]): (ValorDto & { valor: string })[] {
    const vistos = new Set<string>();
    const resultado: (ValorDto & { valor: string })[] = [];
    valores.forEach((v, i) => {
      const campoError = `valores.${i}.valor`;
      const seccion = secciones.find((s) => s.clave === v.seccion);
      if (!seccion) {
        const existe = v.seccion === 'presion_intraocular';
        throw errorDeCampo(
          `valores.${i}.seccion`,
          existe ? 'La presión intraocular no está activada en la configuración clínica de la óptica' : `La sección "${v.seccion}" no existe`,
        );
      }
      const campo = seccion.campos.find((c) => c.clave === v.campo);
      if (!campo) throw errorDeCampo(`valores.${i}.campo`, `El campo "${v.campo}" no existe en ${seccion.titulo}`);
      const ojo = v.ojo ?? null;
      if (campo.ojos === null ? ojo !== null : !ojo || !campo.ojos.includes(ojo)) {
        throw errorDeCampo(`valores.${i}.ojo`, `${seccion.titulo} · ${campo.etiqueta}: ojo no válido`);
      }
      const clave = `${v.seccion}|${v.campo}|${ojo}`;
      if (vistos.has(clave)) throw errorDeCampo(campoError, `${seccion.titulo} · ${campo.etiqueta}: valor repetido`);
      vistos.add(clave);
      if (v.valor === null || v.valor === undefined) return;
      const formato = FORMATOS[campo.tipo];
      if (v.valor.length > formato.maximo || !formato.patron.test(v.valor)) {
        throw errorDeCampo(campoError, `${seccion.titulo} · ${campo.etiqueta}${ojo ? ` ${ojo.toUpperCase()}` : ''}: ${formato.mensaje}`);
      }
      const valor = campo.tipo === 'decimal' ? v.valor.replace(',', '.') : v.valor;
      resultado.push({ ...v, valor });
    });
    return resultado;
  }

  private validarRefracciones(datos: EditarConsultaDto) {
    for (const tipo of ['anterior', 'autorrefractometria'] as const) {
      const r = datos.refracciones?.[tipo];
      for (const clave of SOLO_FINAL) {
        if (r?.[clave as keyof RefraccionDto]) {
          throw errorDeCampo(`refracciones.${tipo}.${clave}`, 'La DIP y la ADD solo se registran en la refracción final');
        }
      }
    }
  }
}

/** "−1,25" → -1.25 ; vacío → null. El formato ya lo validó el DTO. */
function numero(valor: string | null | undefined): number | null {
  if (valor === null || valor === undefined || valor === '') return null;
  return Number(valor.replace(',', '.'));
}

function tieneDatos(r: RefraccionDto | undefined): boolean {
  return !!r && Object.values(r).some((v) => v !== null && v !== undefined && v !== '');
}
