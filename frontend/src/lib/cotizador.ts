/**
 * Tipos y utilidades del Cotizador (respuestas de /api/cotizador, H7).
 * El cotizador no guarda cotizaciones ni toca el inventario.
 */

export const PERMISO_USAR = "cotizador.usar";
export const PERMISO_ADMINISTRAR = "cotizador.administrar_tarifas";

export type TipoClasificacion = "tipo_lente" | "tratamiento";
export const TIPOS_CLASIFICACION: TipoClasificacion[] = ["tipo_lente", "tratamiento"];
export const NOMBRE_CLASIFICACION: Record<TipoClasificacion, string> = { tipo_lente: "Tipo de lente", tratamiento: "Tratamiento" };
export const NOMBRE_CLASIFICACION_PLURAL: Record<TipoClasificacion, string> = { tipo_lente: "Tipos de lente", tratamiento: "Tratamientos" };

export type Clasificacion = { id: string; tipo: TipoClasificacion; nombre: string; activo: boolean; cantidad_materiales: number };
export type OpcionesCotizador = Record<TipoClasificacion, { id: string; nombre: string }[]>;

export type MaterialListado = {
  id: string;
  codigo: string;
  nombre: string;
  tipo_lente_id: string | null;
  tipo_lente: string | null;
  tratamiento_id: string | null;
  tratamiento: string | null;
  activo: boolean;
  tarifas_vigentes: number;
};

export type Tarifa = {
  id: string;
  esfera_desde: number;
  esfera_hasta: number;
  cilindro_desde: number;
  cilindro_hasta: number;
  precio: number;
  vigente_desde: string;
  vigente_hasta: string | null;
  activo: boolean;
  vigente: boolean;
};

export type FichaMaterial = MaterialListado & { tarifas: Tarifa[] };

export type OjoCotizado = {
  esfera: number;
  cilindro: number;
  eje: number | null;
  precio: number | null;
  tarifa: { id: string; esfera: string; cilindro: string } | null;
  mensaje: string | null;
};

export type Cotizacion = {
  material: { id: string; codigo: string; nombre: string; tipo_lente: string | null; tratamiento: string | null };
  od: OjoCotizado | null;
  oi: OjoCotizado | null;
  total: number | null;
  reglaTotal: "suma_ojos" | null;
  avisoTotal: string | null;
};

export type ConfiguracionCotizador = { reglaTotal: "suma_ojos" | null; avisoTotal: string | null };

/** Última medida del paciente para cotizar: solo números, fecha y origen. */
export type MedidaParaCotizar = {
  id: string;
  origen: "consulta" | "receta_externa";
  fecha: string;
  esfera_od: number | null;
  cilindro_od: number | null;
  eje_od: number | null;
  esfera_oi: number | null;
  cilindro_oi: number | null;
  eje_oi: number | null;
  add_od: number | null;
  add_oi: number | null;
  dip_od: number | null;
  dip_oi: number | null;
  dip_total: number | null;
};

export type ErrorCargaCotizador = { hoja: string; fila: number; columna: string; mensaje: string };
export type ResultadoCargaCotizador = {
  materiales: number;
  materialesNuevos: number;
  materialesActualizados: number;
  tarifas: number;
  materialesConTarifas: number;
  tarifasReemplazadas: number;
  materialesReemplazados: number;
  errores: ErrorCargaCotizador[];
  totalErrores: number;
  clasificacionesNuevas: Record<TipoClasificacion, string[]>;
  muestraMateriales: { fila: number; codigo: string; nombre: string; tipo_lente: string | null; tratamiento: string | null }[];
  muestraTarifas: {
    fila: number;
    codigo: string;
    esfera_desde: number;
    esfera_hasta: number;
    cilindro_desde: number;
    cilindro_hasta: number;
    precio: number;
    vigente_desde: string;
    vigente_hasta: string | null;
  }[];
};

/** "+1.25", "-0.50", "0.00". */
export function dioptria(v: number | null | undefined): string {
  if (v === null || v === undefined) return "—";
  return `${v > 0 ? "+" : ""}${v.toFixed(2)}`;
}

/** "-2.00 a +2.00". */
export function rangoDioptrias(desde: number, hasta: number): string {
  return `${dioptria(desde)} a ${dioptria(hasta)}`;
}

/** Valor numérico de la medida como texto para un campo del formulario. */
export function comoCampo(v: number | null | undefined, decimales = 2): string {
  if (v === null || v === undefined) return "";
  return decimales === 0 ? String(v) : `${v > 0 ? "+" : ""}${v.toFixed(decimales)}`;
}
