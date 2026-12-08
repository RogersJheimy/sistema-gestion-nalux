import { BadRequestException, Injectable } from '@nestjs/common';
import * as ExcelJS from 'exceljs';
import type { EntityManager } from 'typeorm';
import type { Sesion } from '../auth/sesion';
import { registrarAuditoria } from '../comun/auditoria';
import { normalizar, pareceXlsx, textoCelda } from '../comun/excel';
import { BaseDatosService } from '../contexto/base-datos.service';
import { hoyEnZona } from '../pacientes/pacientes.service';
import { FORMATO_CODIGO_MATERIAL, FORMATO_FECHA, FORMATO_PRECIO, NOMBRE_CLASIFICACION, TIPOS_CLASIFICACION, type TipoClasificacion } from './cotizador.dto';
import { rango } from './materiales.service';

/** Límites de una carga (Q8: hasta ~4.000 materiales con sus tarifas). */
export const CARGA_COTIZADOR_MAX_BYTES = 5 * 1024 * 1024;
export const CARGA_MAX_MATERIALES = 5000;
export const CARGA_MAX_TARIFAS = 50000;
const MAX_ERRORES = 300;
const MUESTRA = 20;
const HOJA_MATERIALES = 'Materiales';
const HOJA_TARIFAS = 'Tarifas';
/** Mismo formato que la refracción, sin decimales con coma después de normalizar. */
const FORMATO_LIMITE = /^[+-]?\d{1,3}(\.\d{1,2})?$/;

interface Columna<C extends string> {
  clave: C;
  titulo: string;
  obligatoria?: boolean;
  ancho: number;
  ayuda: string;
  texto?: boolean;
}

type ClaveMaterial = 'codigo' | 'nombre' | 'tipo_lente' | 'tratamiento';
type ClaveTarifa = 'codigo' | 'esfera_desde' | 'esfera_hasta' | 'cilindro_desde' | 'cilindro_hasta' | 'precio' | 'vigente_desde' | 'vigente_hasta';

const COLUMNAS_MATERIALES: Columna<ClaveMaterial>[] = [
  { clave: 'codigo', titulo: 'Código', obligatoria: true, ancho: 12, texto: true, ayuda: 'Solo números, de 1 a 10 dígitos. Si el código ya existe, se actualizan su nombre y clasificación.' },
  { clave: 'nombre', titulo: 'Nombre', obligatoria: true, ancho: 40, ayuda: 'Hasta 150 caracteres.' },
  { clave: 'tipo_lente', titulo: 'Tipo de lente', ancho: 20, ayuda: 'Opcional. Uno de la hoja "Valores válidos".' },
  { clave: 'tratamiento', titulo: 'Tratamiento', ancho: 20, ayuda: 'Opcional. Uno de la hoja "Valores válidos".' },
];

const COLUMNAS_TARIFAS: Columna<ClaveTarifa>[] = [
  { clave: 'codigo', titulo: 'Código del material', obligatoria: true, ancho: 14, texto: true, ayuda: 'Debe existir en el sistema o en la hoja "Materiales".' },
  { clave: 'esfera_desde', titulo: 'Esfera desde', obligatoria: true, ancho: 12, ayuda: 'Número con signo opcional y hasta 2 decimales. El rango incluye sus bordes.' },
  { clave: 'esfera_hasta', titulo: 'Esfera hasta', obligatoria: true, ancho: 12, ayuda: 'Mayor o igual que "Esfera desde".' },
  { clave: 'cilindro_desde', titulo: 'Cilindro desde', obligatoria: true, ancho: 13, ayuda: 'Número con signo opcional y hasta 2 decimales. El rango incluye sus bordes.' },
  { clave: 'cilindro_hasta', titulo: 'Cilindro hasta', obligatoria: true, ancho: 13, ayuda: 'Mayor o igual que "Cilindro desde".' },
  { clave: 'precio', titulo: 'Precio (Bs)', obligatoria: true, ancho: 12, ayuda: 'Número de 0 o más con hasta 2 decimales.' },
  { clave: 'vigente_desde', titulo: 'Vigente desde', ancho: 14, texto: true, ayuda: 'Opcional, AAAA-MM-DD. Vacío = hoy.' },
  { clave: 'vigente_hasta', titulo: 'Vigente hasta', ancho: 14, texto: true, ayuda: 'Opcional, AAAA-MM-DD. Vacío = sin fecha de fin.' },
];

export interface ErrorCargaCotizador {
  hoja: string;
  fila: number;
  columna: string;
  mensaje: string;
}

export interface FilaMaterial {
  fila: number;
  codigo: string;
  nombre: string;
  tipo_lente: string | null;
  tratamiento: string | null;
}

export interface FilaTarifa {
  fila: number;
  codigo: string;
  esfera_desde: number;
  esfera_hasta: number;
  cilindro_desde: number;
  cilindro_hasta: number;
  precio: number;
  vigente_desde: string;
  vigente_hasta: string | null;
}

export interface ResultadoCargaCotizador {
  /** Filas leídas de la hoja Materiales: nuevos + actualizados. */
  materiales: number;
  materialesNuevos: number;
  materialesActualizados: number;
  /** Filas leídas de la hoja Tarifas. */
  tarifas: number;
  /** Materiales cuyas tarifas activas se reemplazan por las del archivo. */
  materialesConTarifas: number;
  /** Tarifas activas que quedarán desactivadas (reemplazadas). */
  tarifasReemplazadas: number;
  /** Materiales que hoy tienen tarifas activas y las pierden (reemplazadas por las del archivo). */
  materialesReemplazados: number;
  errores: ErrorCargaCotizador[];
  totalErrores: number;
  clasificacionesNuevas: Record<TipoClasificacion, string[]>;
  muestraMateriales: FilaMaterial[];
  muestraTarifas: FilaTarifa[];
}

const vacias = (): Record<TipoClasificacion, string[]> => ({ tipo_lente: [], tratamiento: [] });

/**
 * Carga masiva del cotizador (Q8; permiso cotizador.administrar_tarifas). Reglas aprobadas por Roger (06/12/2026):
 * - Hoja "Materiales": crea los códigos nuevos y actualiza nombre y clasificación de los existentes.
 * - Hoja "Tarifas": para cada material que aparece, sus tarifas activas se DESACTIVAN y se reemplazan
 *   por las del archivo (la tabla de precios se sube completa por material). Los materiales que no
 *   aparecen en la hoja conservan sus tarifas.
 * - Validar no guarda nada; confirmar valida otra vez y guarda todo o nada (transacción de la petición).
 * - Rangos cerrados: dos filas del mismo material no pueden solaparse (esfera, cilindro y vigencia).
 */
@Injectable()
export class CargaCotizadorService {
  constructor(private readonly baseDatos: BaseDatosService) {}

  private get m(): EntityManager {
    return this.baseDatos.manager();
  }

  async plantilla(): Promise<{ contenido: Buffer; nombre: string }> {
    const libro = new ExcelJS.Workbook();
    libro.creator = 'Sistema NALUX';
    libro.created = new Date();
    this.hojaDatos(libro, HOJA_MATERIALES, COLUMNAS_MATERIALES);
    this.hojaDatos(libro, HOJA_TARIFAS, COLUMNAS_TARIFAS);

    const ejemplo = libro.addWorksheet('Ejemplo');
    ejemplo.addRow(['Así se llena (estas filas NO se cargan: la carga solo lee las hojas "Materiales" y "Tarifas"). Precios y nombres ficticios.']).font = {
      italic: true,
    };
    ejemplo.addRow([]);
    ejemplo.addRow(['Hoja Materiales']).font = { bold: true };
    ejemplo.addRow(COLUMNAS_MATERIALES.map((c) => c.titulo)).font = { bold: true };
    ejemplo.addRow(['101', 'Material de ejemplo', 'Monofocal', '']);
    ejemplo.addRow(['102', 'Material de ejemplo con tratamiento', 'Monofocal', 'Antirreflejo']);
    ejemplo.addRow([]);
    ejemplo.addRow(['Hoja Tarifas']).font = { bold: true };
    ejemplo.addRow(COLUMNAS_TARIFAS.map((c) => c.titulo)).font = { bold: true };
    ejemplo.addRow(['101', -2, 2, -2, 0, 100, '', '']);
    ejemplo.addRow(['101', 2.25, 4, -2, 0, 150, '', '']);
    ejemplo.addRow(['102', -2, 2, -2, 0, 200, '2027-01-01', '']);
    COLUMNAS_TARIFAS.forEach((c, i) => (ejemplo.getColumn(i + 1).width = Math.max(c.ancho, COLUMNAS_MATERIALES[i]?.ancho ?? 0)));

    const instrucciones = libro.addWorksheet('Instrucciones');
    const lineas = [
      'Carga masiva del cotizador: materiales y tabla de precios',
      '',
      '1. Hoja "Materiales": una fila por material. Si el código ya existe, se actualizan su nombre, tipo de lente y tratamiento.',
      '2. Hoja "Tarifas": una fila por rango de esfera y cilindro de un material, con su precio.',
      '3. IMPORTANTE: para cada material que aparece en la hoja "Tarifas", sus tarifas actuales se desactivan y se reemplazan',
      '   por las del archivo. Sube completa la tabla de precios de ese material. Los materiales que no aparecen conservan sus tarifas.',
      '4. Los rangos incluyen sus bordes: "-2.00 a 2.00" y "2.00 a 4.00" se solapan en 2.00; usa "2.25 a 4.00".',
      '   Dos filas del mismo material no pueden solaparse en esfera, cilindro y vigencia a la vez.',
      '5. El eje no cambia el precio. Una medida sin cilindro se cotiza con cilindro 0.00.',
      `6. Hasta ${CARGA_MAX_MATERIALES.toLocaleString('es-BO')} materiales, ${CARGA_MAX_TARIFAS.toLocaleString('es-BO')} tarifas y ${CARGA_COTIZADOR_MAX_BYTES / 1024 / 1024} MB por archivo.`,
      '7. Primero verás una vista previa con los errores (hoja, fila, columna y motivo). Nada se guarda hasta que confirmes,',
      '   y se guarda todo o nada. El cotizador no toca el inventario.',
      '',
      'Columnas de "Materiales":',
      ...COLUMNAS_MATERIALES.map((c) => `• ${c.titulo}${c.obligatoria ? ' (obligatoria)' : ''}: ${c.ayuda}`),
      '',
      'Columnas de "Tarifas":',
      ...COLUMNAS_TARIFAS.map((c) => `• ${c.titulo}${c.obligatoria ? ' (obligatoria)' : ''}: ${c.ayuda}`),
    ];
    for (const l of lineas) instrucciones.addRow([l]);
    instrucciones.getRow(1).font = { bold: true, size: 14 };
    instrucciones.getColumn(1).width = 130;

    const valores = libro.addWorksheet('Valores válidos');
    const activas: { tipo: TipoClasificacion; nombre: string }[] = await this.m.query(
      'SELECT tipo::text AS tipo, nombre FROM clasificaciones_cristal WHERE activo ORDER BY nombre',
    );
    const listas = TIPOS_CLASIFICACION.map((t) => activas.filter((a) => a.tipo === t).map((a) => a.nombre));
    valores.addRow(TIPOS_CLASIFICACION.map((t) => NOMBRE_CLASIFICACION[t])).font = { bold: true };
    const alto = Math.max(0, ...listas.map((l) => l.length));
    for (let i = 0; i < alto; i++) valores.addRow(listas.map((l) => l[i] ?? ''));
    TIPOS_CLASIFICACION.forEach((_, i) => (valores.getColumn(i + 1).width = 28));

    return { contenido: Buffer.from(await libro.xlsx.writeBuffer()), nombre: `plantilla-cotizador-${hoyEnZona()}.xlsx` };
  }

  private hojaDatos<C extends string>(libro: ExcelJS.Workbook, nombre: string, columnas: Columna<C>[]) {
    const hoja = libro.addWorksheet(nombre);
    const encabezado = hoja.addRow(columnas.map((c) => (c.obligatoria ? `${c.titulo} *` : c.titulo)));
    encabezado.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    encabezado.eachCell((celda, i) => {
      celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0A0A0A' } };
      celda.note = columnas[i - 1].ayuda;
    });
    columnas.forEach((c, i) => {
      hoja.getColumn(i + 1).width = c.ancho;
      // Códigos y fechas como texto: Excel no les quita los ceros a la izquierda ni los convierte.
      if (c.texto) hoja.getColumn(i + 1).numFmt = '@';
    });
    hoja.views = [{ state: 'frozen', ySplit: 1 }];
  }

  async validar(archivo: Buffer | undefined, crearClasificaciones: boolean): Promise<ResultadoCargaCotizador> {
    return (await this.analizar(archivo, crearClasificaciones)).resultado;
  }

  async confirmar(sesion: Sesion, archivo: Buffer | undefined, crearClasificaciones: boolean): Promise<ResultadoCargaCotizador> {
    const { resultado, materiales, tarifas, existentes } = await this.analizar(archivo, crearClasificaciones);
    if (resultado.totalErrores > 0 || resultado.materiales + resultado.tarifas === 0) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'Datos no válidos',
        message:
          resultado.materiales + resultado.tarifas === 0
            ? 'El archivo no tiene filas para cargar'
            : 'El archivo tiene errores: corrígelos y vuelve a subirlo. No se guardó nada.',
        resultado,
      });
    }

    // 1. Clasificaciones que faltan (solo si se pidió; si no, ya son errores).
    const ids = await this.idsClasificaciones();
    for (const tipo of TIPOS_CLASIFICACION) {
      for (const nombre of resultado.clasificacionesNuevas[tipo]) {
        const [{ id }]: { id: string }[] = await this.m.query(
          'INSERT INTO clasificaciones_cristal (organizacion_id, tipo, nombre) VALUES ($1, $2, $3) RETURNING id',
          [sesion.organizacionId, tipo, nombre],
        );
        ids[tipo].set(normalizar(nombre), id);
      }
    }
    const id = (tipo: TipoClasificacion, nombre: string | null) => (nombre ? ids[tipo].get(normalizar(nombre))! : null);

    // 2. Materiales: actualizar los existentes y crear los nuevos (en bloque).
    const actualizar = materiales.filter((f) => existentes.has(f.codigo));
    const crear = materiales.filter((f) => !existentes.has(f.codigo));
    if (actualizar.length) {
      await this.m.query(
        `UPDATE materiales_cristal mc
            SET nombre = d.nombre, tipo_lente_id = d.tipo_lente_id, tratamiento_id = d.tratamiento_id, actualizado_en = now()
           FROM unnest($1::text[], $2::text[], $3::uuid[], $4::uuid[]) AS d(codigo, nombre, tipo_lente_id, tratamiento_id)
          WHERE mc.codigo = d.codigo
            AND (mc.nombre, mc.tipo_lente_id, mc.tratamiento_id) IS DISTINCT FROM (d.nombre, d.tipo_lente_id, d.tratamiento_id)`,
        [
          actualizar.map((f) => f.codigo),
          actualizar.map((f) => f.nombre),
          actualizar.map((f) => id('tipo_lente', f.tipo_lente)),
          actualizar.map((f) => id('tratamiento', f.tratamiento)),
        ],
      );
    }
    if (crear.length) {
      await this.m.query(
        `INSERT INTO materiales_cristal (organizacion_id, codigo, nombre, tipo_lente_id, tratamiento_id, creado_por)
         SELECT $1, d.codigo, d.nombre, d.tipo_lente_id, d.tratamiento_id, $6
           FROM unnest($2::text[], $3::text[], $4::uuid[], $5::uuid[]) AS d(codigo, nombre, tipo_lente_id, tratamiento_id)`,
        [
          sesion.organizacionId,
          crear.map((f) => f.codigo),
          crear.map((f) => f.nombre),
          crear.map((f) => id('tipo_lente', f.tipo_lente)),
          crear.map((f) => id('tratamiento', f.tratamiento)),
          sesion.usuarioId,
        ],
      );
    }

    // 3. Tarifas: desactivar las activas de los materiales del archivo y crear las nuevas.
    if (tarifas.length) {
      const codigos = [...new Set(tarifas.map((t) => t.codigo))];
      await this.m.query(
        `UPDATE tarifas_cristal t SET activo = false, actualizado_en = now()
           FROM materiales_cristal mc
          WHERE mc.id = t.material_id AND t.activo AND mc.codigo = ANY($1::text[])`,
        [codigos],
      );
      await this.m.query(
        `INSERT INTO tarifas_cristal (organizacion_id, material_id, esfera_desde, esfera_hasta, cilindro_desde, cilindro_hasta, precio, vigente_desde, vigente_hasta)
         SELECT $1, mc.id, d.ed, d.eh, d.cd, d.ch, d.precio, d.vd, d.vh
           FROM unnest($2::text[], $3::numeric[], $4::numeric[], $5::numeric[], $6::numeric[], $7::numeric[], $8::date[], $9::date[])
                AS d(codigo, ed, eh, cd, ch, precio, vd, vh)
           JOIN materiales_cristal mc ON mc.codigo = d.codigo`,
        [
          sesion.organizacionId,
          tarifas.map((t) => t.codigo),
          tarifas.map((t) => t.esfera_desde),
          tarifas.map((t) => t.esfera_hasta),
          tarifas.map((t) => t.cilindro_desde),
          tarifas.map((t) => t.cilindro_hasta),
          tarifas.map((t) => t.precio),
          tarifas.map((t) => t.vigente_desde),
          tarifas.map((t) => t.vigente_hasta),
        ],
      );
    }

    await registrarAuditoria(this.m, sesion, 'carga_masiva', 'cotizador', null, {
      materiales_nuevos: resultado.materialesNuevos,
      materiales_actualizados: resultado.materialesActualizados,
      tarifas: resultado.tarifas,
      materiales_con_tarifas: resultado.materialesConTarifas,
      tarifas_reemplazadas: resultado.tarifasReemplazadas,
      materiales_reemplazados: resultado.materialesReemplazados,
      clasificaciones_creadas: Object.fromEntries(Object.entries(resultado.clasificacionesNuevas).filter(([, l]) => l.length)),
    });
    return resultado;
  }

  // -------------------------------------------------------------------------

  /** nombre normalizado → id, por tipo (activas e inactivas). */
  private async idsClasificaciones(): Promise<Record<TipoClasificacion, Map<string, string>>> {
    const mapas = { tipo_lente: new Map<string, string>(), tratamiento: new Map<string, string>() };
    const filas: { tipo: TipoClasificacion; nombre: string; id: string }[] = await this.m.query(
      'SELECT tipo::text AS tipo, nombre, id FROM clasificaciones_cristal',
    );
    for (const f of filas) mapas[f.tipo].set(normalizar(f.nombre), f.id);
    return mapas;
  }

  /** Lee el archivo y valida las dos hojas contra la base. No escribe nada. */
  private async analizar(archivo: Buffer | undefined, crearClasificaciones = false) {
    if (!archivo || archivo.length === 0) throw new BadRequestException('Elige el archivo de Excel (.xlsx) de la plantilla');
    if (!pareceXlsx(archivo)) throw new BadRequestException('El archivo debe ser un Excel .xlsx (usa la plantilla descargada)');
    const libro = new ExcelJS.Workbook();
    try {
      await libro.xlsx.load(archivo as unknown as ArrayBuffer);
    } catch {
      throw new BadRequestException('No se pudo leer el archivo: guárdalo como Excel (.xlsx) y vuelve a subirlo');
    }
    const hojaMateriales = libro.getWorksheet(HOJA_MATERIALES);
    const hojaTarifas = libro.getWorksheet(HOJA_TARIFAS);
    if (!hojaMateriales && !hojaTarifas) {
      throw new BadRequestException(`El archivo no tiene las hojas "${HOJA_MATERIALES}" ni "${HOJA_TARIFAS}": usa la plantilla descargada`);
    }

    const errores: ErrorCargaCotizador[] = [];
    let totalErrores = 0;
    const error = (hoja: string, fila: number, columna: string, mensaje: string) => {
      totalErrores++;
      if (errores.length < MAX_ERRORES) errores.push({ hoja, fila, columna, mensaje });
    };

    const crudasMateriales = hojaMateriales ? this.leerHoja(hojaMateriales, HOJA_MATERIALES, COLUMNAS_MATERIALES, error) : [];
    const crudasTarifas = hojaTarifas ? this.leerHoja(hojaTarifas, HOJA_TARIFAS, COLUMNAS_TARIFAS, error) : [];
    if (crudasMateriales.length > CARGA_MAX_MATERIALES) {
      throw new BadRequestException(`La hoja "${HOJA_MATERIALES}" tiene ${crudasMateriales.length} filas; el máximo es ${CARGA_MAX_MATERIALES}. Divide el archivo.`);
    }
    if (crudasTarifas.length > CARGA_MAX_TARIFAS) {
      throw new BadRequestException(`La hoja "${HOJA_TARIFAS}" tiene ${crudasTarifas.length} filas; el máximo es ${CARGA_MAX_TARIFAS}. Divide el archivo.`);
    }

    // Estado actual de la base.
    const enBase: { codigo: string; activo: boolean }[] = await this.m.query('SELECT codigo, activo FROM materiales_cristal');
    const existentes = new Map(enBase.map((b) => [b.codigo, b.activo]));
    const ids = await this.idsClasificaciones();
    const inactivas: { tipo: TipoClasificacion; nombre: string }[] = await this.m.query(
      'SELECT tipo::text AS tipo, nombre FROM clasificaciones_cristal WHERE NOT activo',
    );
    const nombresInactivos = { tipo_lente: new Set<string>(), tratamiento: new Set<string>() };
    for (const i of inactivas) nombresInactivos[i.tipo].add(normalizar(i.nombre));
    const clasificacionesNuevas = vacias();
    const nuevasNormalizadas = { tipo_lente: new Set<string>(), tratamiento: new Set<string>() };

    // ---- Materiales
    const tituloM = (c: ClaveMaterial) => COLUMNAS_MATERIALES.find((x) => x.clave === c)!.titulo;
    const materiales: FilaMaterial[] = [];
    const codigosArchivo = new Map<string, number>();
    for (const { fila: n, valores } of crudasMateriales) {
      const codigo = (valores.codigo ?? '').replace(/\s/g, '');
      if (!codigo) error(HOJA_MATERIALES, n, tituloM('codigo'), 'Es obligatorio');
      else if (!FORMATO_CODIGO_MATERIAL.test(codigo)) error(HOJA_MATERIALES, n, tituloM('codigo'), `"${valores.codigo}" no es válido: de 1 a 10 dígitos, solo números`);
      else if (codigosArchivo.has(codigo)) error(HOJA_MATERIALES, n, tituloM('codigo'), `Repite el código de la fila ${codigosArchivo.get(codigo)}`);
      else {
        codigosArchivo.set(codigo, n);
        if (existentes.get(codigo) === false) error(HOJA_MATERIALES, n, tituloM('codigo'), `El material ${codigo} está desactivado: reactívalo antes de cargarlo`);
      }
      const nombre = (valores.nombre ?? '').replace(/\s+/g, ' ').trim();
      if (!nombre) error(HOJA_MATERIALES, n, tituloM('nombre'), 'Es obligatorio');
      else if (nombre.length > 150) error(HOJA_MATERIALES, n, tituloM('nombre'), 'No puede pasar de 150 caracteres');
      const f: FilaMaterial = {
        fila: n,
        codigo,
        nombre,
        tipo_lente: (valores.tipo_lente ?? '').replace(/\s+/g, ' ').trim() || null,
        tratamiento: (valores.tratamiento ?? '').replace(/\s+/g, ' ').trim() || null,
      };
      for (const tipo of TIPOS_CLASIFICACION) {
        const valor = f[tipo];
        if (!valor) continue;
        const columna = tituloM(tipo);
        if (valor.length > 80) {
          error(HOJA_MATERIALES, n, columna, 'No puede pasar de 80 caracteres');
          continue;
        }
        const k = normalizar(valor);
        if (nombresInactivos[tipo].has(k)) error(HOJA_MATERIALES, n, columna, `"${valor}" está desactivado: reactívalo en Clasificaciones o usa otro`);
        else if (!ids[tipo].has(k)) {
          if (!nuevasNormalizadas[tipo].has(k)) {
            nuevasNormalizadas[tipo].add(k);
            clasificacionesNuevas[tipo].push(valor);
          }
          if (!crearClasificaciones) {
            error(HOJA_MATERIALES, n, columna, `${NOMBRE_CLASIFICACION[tipo]} "${valor}" no existe: créalo en Clasificaciones o marca "Crear las clasificaciones que falten"`);
          }
        }
      }
      materiales.push(f);
    }

    // ---- Tarifas
    const tituloT = (c: ClaveTarifa) => COLUMNAS_TARIFAS.find((x) => x.clave === c)!.titulo;
    const limite = (n: number, clave: ClaveTarifa, valor: string | undefined): number | null => {
      const t = (valor ?? '').replace(/\s/g, '').replace(',', '.');
      if (!t) return error(HOJA_TARIFAS, n, tituloT(clave), 'Es obligatorio'), null;
      if (!FORMATO_LIMITE.test(t)) return error(HOJA_TARIFAS, n, tituloT(clave), `"${valor}" no es válido: número con signo opcional y hasta 2 decimales`), null;
      return Number(t);
    };
    const fecha = (n: number, clave: ClaveTarifa, valor: string | undefined): string | null | undefined => {
      const t = (valor ?? '').trim();
      if (!t) return null;
      if (!FORMATO_FECHA.test(t) || Number.isNaN(Date.parse(`${t}T00:00:00Z`)) || new Date(`${t}T00:00:00Z`).toISOString().slice(0, 10) !== t) {
        error(HOJA_TARIFAS, n, tituloT(clave), `"${valor}" no es una fecha válida (AAAA-MM-DD)`);
        return undefined;
      }
      return t;
    };
    const hoy = hoyEnZona();
    const tarifas: FilaTarifa[] = [];
    for (const { fila: n, valores } of crudasTarifas) {
      const codigo = (valores.codigo ?? '').replace(/\s/g, '');
      let codigoValido = false;
      if (!codigo) error(HOJA_TARIFAS, n, tituloT('codigo'), 'Es obligatorio');
      else if (!FORMATO_CODIGO_MATERIAL.test(codigo)) error(HOJA_TARIFAS, n, tituloT('codigo'), `"${valores.codigo}" no es válido: de 1 a 10 dígitos, solo números`);
      else if (!codigosArchivo.has(codigo) && !existentes.has(codigo)) {
        error(HOJA_TARIFAS, n, tituloT('codigo'), `El material ${codigo} no existe: agrégalo en la hoja "${HOJA_MATERIALES}"`);
      } else if (!codigosArchivo.has(codigo) && existentes.get(codigo) === false) {
        error(HOJA_TARIFAS, n, tituloT('codigo'), `El material ${codigo} está desactivado: reactívalo antes de cargar sus tarifas`);
      } else codigoValido = true;

      const ed = limite(n, 'esfera_desde', valores.esfera_desde);
      const eh = limite(n, 'esfera_hasta', valores.esfera_hasta);
      const cd = limite(n, 'cilindro_desde', valores.cilindro_desde);
      const ch = limite(n, 'cilindro_hasta', valores.cilindro_hasta);
      if (ed !== null && eh !== null && ed > eh) error(HOJA_TARIFAS, n, tituloT('esfera_hasta'), 'No puede ser menor que "Esfera desde"');
      if (cd !== null && ch !== null && cd > ch) error(HOJA_TARIFAS, n, tituloT('cilindro_hasta'), 'No puede ser menor que "Cilindro desde"');

      const p = (valores.precio ?? '').replace(/\s/g, '');
      let precio: number | null = null;
      if (!p) error(HOJA_TARIFAS, n, tituloT('precio'), 'Es obligatorio');
      else if (!FORMATO_PRECIO.test(p)) error(HOJA_TARIFAS, n, tituloT('precio'), `"${valores.precio}" no es válido: número de 0 o más con hasta 2 decimales`);
      else precio = Number(p.replace(',', '.'));

      const vd = fecha(n, 'vigente_desde', valores.vigente_desde);
      const vh = fecha(n, 'vigente_hasta', valores.vigente_hasta);
      const desde = vd ?? hoy;
      if (vh && vd !== undefined && vh < desde) error(HOJA_TARIFAS, n, tituloT('vigente_hasta'), 'No puede ser anterior a "Vigente desde"');

      if (codigoValido && ed !== null && eh !== null && cd !== null && ch !== null && precio !== null && vd !== undefined && vh !== undefined) {
        tarifas.push({ fila: n, codigo, esfera_desde: ed, esfera_hasta: eh, cilindro_desde: cd, cilindro_hasta: ch, precio, vigente_desde: desde, vigente_hasta: vh });
      }
    }

    // Solapes dentro del archivo, por material (rangos cerrados, como la restricción de la base).
    const porMaterial = new Map<string, FilaTarifa[]>();
    for (const t of tarifas) porMaterial.set(t.codigo, [...(porMaterial.get(t.codigo) ?? []), t]);
    for (const grupo of porMaterial.values()) {
      const orden = [...grupo].sort((a, b) => a.esfera_desde - b.esfera_desde);
      for (let i = 0; i < orden.length; i++) {
        const a = orden[i];
        for (let j = i + 1; j < orden.length && orden[j].esfera_desde <= a.esfera_hasta; j++) {
          const b = orden[j];
          const cilindros = a.cilindro_desde <= b.cilindro_hasta && b.cilindro_desde <= a.cilindro_hasta;
          const fechas = (a.vigente_hasta === null || b.vigente_desde <= a.vigente_hasta) && (b.vigente_hasta === null || a.vigente_desde <= b.vigente_hasta);
          if (cilindros && fechas) {
            const [primera, segunda] = a.fila < b.fila ? [a, b] : [b, a];
            error(
              HOJA_TARIFAS,
              segunda.fila,
              tituloT('esfera_desde'),
              `Se solapa con la fila ${primera.fila} (material ${a.codigo}: esfera ${rango(primera.esfera_desde, primera.esfera_hasta)}, cilindro ${rango(primera.cilindro_desde, primera.cilindro_hasta)}). Los rangos incluyen sus bordes.`,
            );
          }
        }
      }
    }

    // Tarifas activas que se reemplazarán.
    let tarifasReemplazadas = 0;
    let materialesReemplazados = 0;
    if (porMaterial.size) {
      const [conteo]: { tarifas: number; materiales: number }[] = await this.m.query(
        `SELECT count(*)::int AS tarifas, count(DISTINCT t.material_id)::int AS materiales
           FROM tarifas_cristal t JOIN materiales_cristal mc ON mc.id = t.material_id
          WHERE t.activo AND mc.codigo = ANY($1::text[])`,
        [[...porMaterial.keys()]],
      );
      tarifasReemplazadas = conteo.tarifas;
      materialesReemplazados = conteo.materiales;
    }

    errores.sort((a, b) => (a.hoja === b.hoja ? a.fila - b.fila : a.hoja === HOJA_MATERIALES ? -1 : 1));
    const validos = materiales.filter((f) => f.codigo && codigosArchivo.get(f.codigo) === f.fila);
    return {
      materiales: validos,
      tarifas,
      existentes: new Set(existentes.keys()),
      resultado: {
        materiales: materiales.length,
        materialesNuevos: validos.filter((f) => !existentes.has(f.codigo)).length,
        materialesActualizados: validos.filter((f) => existentes.has(f.codigo)).length,
        tarifas: crudasTarifas.length,
        materialesConTarifas: porMaterial.size,
        tarifasReemplazadas,
        materialesReemplazados,
        errores,
        totalErrores,
        clasificacionesNuevas,
        muestraMateriales: materiales.slice(0, MUESTRA),
        muestraTarifas: tarifas.slice(0, MUESTRA),
      } satisfies ResultadoCargaCotizador,
    };
  }

  /** Filas con algún dato, por título de columna (sin importar mayúsculas, tildes ni el "*"). */
  private leerHoja<C extends string>(
    hoja: ExcelJS.Worksheet,
    nombre: string,
    columnas: Columna<C>[],
    error: (hoja: string, fila: number, columna: string, mensaje: string) => void,
  ): { fila: number; valores: Partial<Record<C, string>> }[] {
    const porTitulo = new Map(columnas.map((c) => [normalizar(c.titulo), c]));
    const posicion = new Map<C, number>();
    hoja.getRow(1).eachCell((celda, n) => {
      const titulo = normalizar(textoCelda(celda).replace(/\*/g, ''));
      const columna = porTitulo.get(titulo);
      if (columna) posicion.set(columna.clave, n);
      else if (titulo) error(nombre, 1, textoCelda(celda), 'Columna desconocida: se ignora. Usa los títulos de la plantilla');
    });
    const crudas: { fila: number; valores: Partial<Record<C, string>> }[] = [];
    hoja.eachRow({ includeEmpty: false }, (row, n) => {
      if (n === 1) return;
      const valores: Partial<Record<C, string>> = {};
      for (const [clave, col] of posicion) valores[clave] = textoCelda(row.getCell(col));
      if (Object.values(valores).some((v) => v)) crudas.push({ fila: n, valores });
    });
    const faltan = columnas.filter((c) => c.obligatoria && !posicion.has(c.clave));
    if (faltan.length && crudas.length) {
      throw new BadRequestException(`Faltan columnas obligatorias en la hoja "${nombre}": ${faltan.map((c) => c.titulo).join(', ')}. Usa la plantilla descargada.`);
    }
    return crudas;
  }
}
