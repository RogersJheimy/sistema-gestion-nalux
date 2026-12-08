/**
 * Tipos y utilidades de la consulta clínica (respuestas de /api/consultas, /api/clinica y
 * /api/pacientes/:id/historia). Todo esto es dato clínico: solo con clinica.ver.
 */

export type EstadoConsulta = "borrador" | "cerrada";
export type Ojo = "od" | "oi" | "ao";
export type TipoRefraccion = "anterior" | "autorrefractometria" | "final";
export type TipoCampo = "texto" | "texto_largo" | "decimal" | "eje";

export const TIPOS_REFRACCION: { clave: TipoRefraccion; titulo: string }[] = [
  { clave: "anterior", titulo: "Refracción anterior" },
  { clave: "autorrefractometria", titulo: "Autorrefractometría" },
  { clave: "final", titulo: "Refracción final" },
];

export type CampoClinico = { clave: string; etiqueta: string; tipo: TipoCampo; ojos: Ojo[] | null; unidad?: string; ayuda?: string };
export type SeccionClinica = { clave: string; titulo: string; campos: CampoClinico[]; configuracion?: string };

/** Columnas numéricas de una refracción, tal como las devuelve la API. */
export type Refraccion = {
  esfera_od: number | null;
  cilindro_od: number | null;
  eje_od: number | null;
  esfera_oi: number | null;
  cilindro_oi: number | null;
  eje_oi: number | null;
  dip_od: number | null;
  dip_oi: number | null;
  dip_total: number | null;
  add_od: number | null;
  add_oi: number | null;
};

/** Fila de GET /api/consultas (sin datos clínicos). */
export type ConsultaListado = {
  id: string;
  fecha_hora: string;
  estado: EstadoConsulta;
  paciente_id: string;
  paciente: string;
  profesional_id: string;
  profesional: string;
  sucursal: string;
};

export type ConsultaHistorial = ConsultaListado & { motivo: string; diagnostico: string | null };

export type Medida = Refraccion & {
  id: string;
  origen: "consulta" | "receta_externa";
  consulta_id: string | null;
  fecha: string;
  /** Solo en recetas externas (H7). */
  fecha_receta: string | null;
  emitida_por: string | null;
  notas: string | null;
  creado_por: string;
};

export type Antecedentes = { oculares: string | null; sistemicos: string | null; farmacologicos: string | null; familiares: string | null };

export type Adjunto = {
  id: string;
  nombre_original: string;
  tipo: string;
  tamano: number;
  descripcion: string | null;
  subido_por: string;
  creado_en: string;
};

/** GET /api/consultas/:id */
export type FichaConsulta = {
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
    tipo: "propio" | "externo";
    ci: string | null;
    edad: number | null;
    ocupacion: string | null;
    celular: string | null;
    nro_historia: string | null;
    activo: boolean;
  };
  antecedentes: Antecedentes;
  valores: { seccion: string; campo: string; ojo: Ojo | null; valor: string }[];
  refracciones: Partial<Record<TipoRefraccion, Refraccion>>;
  notas: { id: string; texto: string; usuario: string; creado_en: string }[];
  adjuntos: Adjunto[];
  medida_id: string | null;
  puede_editar: boolean;
  secciones: SeccionClinica[];
};

export const NOMBRE_ESTADO: Record<EstadoConsulta, string> = { borrador: "Borrador", cerrada: "Cerrada" };
export const NOMBRE_OJO: Record<Ojo, string> = { od: "OD", oi: "OI", ao: "AO" };

export const ANTECEDENTES: { clave: keyof Antecedentes; titulo: string }[] = [
  { clave: "oculares", titulo: "Oculares" },
  { clave: "sistemicos", titulo: "Sistémicos" },
  { clave: "farmacologicos", titulo: "Farmacológicos" },
  { clave: "familiares", titulo: "Familiares" },
];

// ---------------------------------------------------------------------------
// Refracción: en el formulario se edita como texto ("-1.25"); a la API va igual.
// ---------------------------------------------------------------------------

export type CampoRefraccion = "esferaOd" | "cilindroOd" | "ejeOd" | "esferaOi" | "cilindroOi" | "ejeOi" | "dipOd" | "dipOi" | "dipTotal" | "addOd" | "addOi";
export type RefraccionTexto = Record<CampoRefraccion, string>;

const COLUMNA: Record<CampoRefraccion, keyof Refraccion> = {
  esferaOd: "esfera_od",
  cilindroOd: "cilindro_od",
  ejeOd: "eje_od",
  esferaOi: "esfera_oi",
  cilindroOi: "cilindro_oi",
  ejeOi: "eje_oi",
  dipOd: "dip_od",
  dipOi: "dip_oi",
  dipTotal: "dip_total",
  addOd: "add_od",
  addOi: "add_oi",
};

const CON_SIGNO = new Set<CampoRefraccion>(["esferaOd", "cilindroOd", "esferaOi", "cilindroOi", "addOd", "addOi"]);

export function refraccionATexto(r: Refraccion | undefined): RefraccionTexto {
  const texto = {} as RefraccionTexto;
  for (const [campo, columna] of Object.entries(COLUMNA) as [CampoRefraccion, keyof Refraccion][]) {
    const v = r?.[columna];
    texto[campo] = v === null || v === undefined ? "" : CON_SIGNO.has(campo) ? conSigno(v) : String(v);
  }
  return texto;
}

/** -1.25 → "-1.25"; 0.5 → "+0.50"; null → "". */
export function conSigno(v: number | null | undefined): string {
  if (v === null || v === undefined) return "";
  return `${v > 0 ? "+" : ""}${v.toFixed(2)}`;
}

export function hayRefraccion(r: Refraccion | undefined): boolean {
  return !!r && Object.values(r).some((v) => v !== null);
}

// Mismos formatos que el backend (C13): solo forma, nunca rangos.
export const FORMATO_DIOPTRIAS = /^[+-]?\d{1,3}([.,]\d{1,2})?$/;
export const FORMATO_EJE = /^\d{1,3}$/;
export const FORMATO_DIP = /^\d{1,3}([.,]\d)?$/;

export function formatoRefraccion(campo: CampoRefraccion): { patron: RegExp; mensaje: string } {
  if (campo.startsWith("eje")) return { patron: FORMATO_EJE, mensaje: "Entero de hasta 3 cifras" };
  if (campo.startsWith("dip")) return { patron: FORMATO_DIP, mensaje: "Hasta 1 decimal (ej. 62.5)" };
  return { patron: FORMATO_DIOPTRIAS, mensaje: "Signo opcional y hasta 2 decimales (ej. -1.25)" };
}

export const FORMATO_CAMPO: Record<TipoCampo, { patron: RegExp; maximo: number; mensaje: string }> = {
  texto: { patron: /^[\s\S]*$/, maximo: 200, mensaje: "Hasta 200 caracteres" },
  texto_largo: { patron: /^[\s\S]*$/, maximo: 2000, mensaje: "Hasta 2000 caracteres" },
  decimal: { patron: /^\d{1,3}([.,]\d{1,2})?$/, maximo: 10, mensaje: "Número con hasta 2 decimales (ej. 43.25)" },
  eje: { patron: /^\d{1,3}$/, maximo: 3, mensaje: "Entero de hasta 3 cifras" },
};

/** Clave de un valor de evaluación en el formulario. */
export const claveValor = (seccion: string, campo: string, ojo: Ojo | null) => `${seccion}|${campo}|${ojo ?? ""}`;

export function fechaHora(iso: string): string {
  return new Date(iso).toLocaleString("es-BO", { dateStyle: "short", timeStyle: "short" });
}

export function fechaLarga(iso: string): string {
  return new Date(iso).toLocaleString("es-BO", { dateStyle: "long", timeStyle: "short" });
}
