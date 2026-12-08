/**
 * Tipos y utilidades de Ventas (respuestas de /api/ventas y /api/medios-pago, H8).
 * El precio de productos y cristales lo decide el servidor (sin descuentos: decisión D1, opción A);
 * solo el servicio lleva precio escrito a mano.
 */

export const PERMISO_VER = "ventas.ver";
export const PERMISO_REGISTRAR = "ventas.registrar";
export const PERMISO_ANULAR = "ventas.anular";
export const PERMISO_ADMINISTRAR = "ventas.administrar";

export type TipoLinea = "producto" | "por_pedido" | "cristal" | "servicio";
export const NOMBRE_TIPO_LINEA: Record<TipoLinea, string> = {
  producto: "Producto",
  por_pedido: "Por pedido",
  cristal: "Cristal",
  servicio: "Servicio",
};

export type VentaListado = {
  id: string;
  numero: string;
  creado_en: string;
  estado: "vigente" | "anulada";
  sucursal: string;
  paciente_id: string | null;
  paciente: string | null;
  vendedor: string;
  total: number;
  pagado: number;
  saldo: number;
};

export type LineaVenta = {
  id: string;
  orden: number;
  tipo: TipoLinea;
  descripcion: string;
  cantidad: number;
  precio_unitario: number;
  subtotal: number;
  variante_id: string | null;
  codigo_interno: string | null;
  material_id: string | null;
  ojo: "OD" | "OI" | null;
  esfera: number | null;
  cilindro: number | null;
  eje: number | null;
  medida_id: string | null;
};

export type PagoVenta = {
  id: string;
  tipo: "pago" | "reversion";
  monto: number;
  medio_pago: string;
  sucursal: string;
  usuario: string;
  creado_en: string;
  pago_revertido_id: string | null;
};

export type FichaVenta = {
  id: string;
  numero: string;
  creado_en: string;
  estado: "vigente" | "anulada";
  sucursal: { id: string; nombre: string };
  paciente: { id: string; nombre: string; tipo: string } | null;
  vendedor: { id: string; nombre: string };
  total: number;
  pagado: number;
  saldo: number;
  anulacion: { motivo: string; en: string; por: string } | null;
  lineas: LineaVenta[];
  pagos: PagoVenta[];
  /** Orden de trabajo (solo ventas con cristales). */
  orden: { id: string; numero: string } | null;
};

export type MedioPago = { id: string; nombre: string; activo: boolean; cantidad_pagos: number };
export type OpcionesVenta = { mediosPago: { id: string; nombre: string }[] };

export type ProductoVenta = {
  id: string;
  codigo_interno: string;
  codigo_barras: string | null;
  producto: string;
  categoria: string;
  color: string | null;
  talla: string | null;
  precio_venta: number | null;
  por_pedido: boolean;
  /** null si es por pedido. */
  stock: number | null;
};

/**
 * "Convertir en venta" desde el cotizador: el cotizador deja aquí el cristal cotizado
 * (material, medida y, si se usó, el paciente y su medida) y abre la venta nueva.
 * Va en sessionStorage: no sale de esta pestaña y no se guarda la cotización (Q10).
 */
export const CLAVE_DESDE_COTIZADOR = "nalux.venta.desdeCotizador";

export type OjoTexto = { esfera: string; cilindro: string; eje: string };

export type CristalDesdeCotizador = {
  material: { id: string; codigo: string; nombre: string };
  od: OjoTexto;
  oi: OjoTexto;
  paciente: { id: string; nombre: string } | null;
  medidaId: string | null;
};

/** Fecha y hora en La Paz, ej. "08/12/2026 10:30". */
export function fechaHora(iso: string): string {
  return new Date(iso).toLocaleString("es-BO", { timeZone: "America/La_Paz", dateStyle: "short", timeStyle: "short" });
}

/** Dioptría con signo y 2 decimales, o "—". */
export function medidaTexto(esfera: number | null, cilindro: number | null, eje: number | null): string {
  const d = (v: number | null) => (v === null ? null : `${v > 0 ? "+" : ""}${v.toFixed(2)}`);
  const partes = [esfera !== null ? `Esf. ${d(esfera)}` : null, cilindro !== null ? `Cil. ${d(cilindro)}` : null, eje !== null ? `Eje ${eje}°` : null];
  return partes.filter(Boolean).join(" · ") || "—";
}

// ---------------------------------------------------------------------------
// Órdenes de trabajo (H8, parte B)
// ---------------------------------------------------------------------------

export type Graduacion = {
  esfera_od: number | null;
  cilindro_od: number | null;
  eje_od: number | null;
  add_od: number | null;
  dip_od: number | null;
  esfera_oi: number | null;
  cilindro_oi: number | null;
  eje_oi: number | null;
  add_oi: number | null;
  dip_oi: number | null;
  dip_total: number | null;
};

export type OrdenListado = {
  id: string;
  numero: string;
  creado_en: string;
  venta_id: string;
  venta_numero: string;
  venta_estado: "vigente" | "anulada";
  paciente: string | null;
  sucursal: string;
  etapa: string | null;
  cierra_orden: boolean;
  fecha_prometida: string | null;
  laboratorio: string | null;
};

export type FichaOrden = Graduacion & {
  id: string;
  numero: string;
  creado_en: string;
  creado_por: string;
  venta: { id: string; numero: string; estado: "vigente" | "anulada"; total: number; pagado: number; saldo: number; creado_en: string; vendedor: string };
  sucursal: { id: string; nombre: string };
  paciente: { id: string; nombre: string; ci: string | null; celular: string | null } | null;
  medida: { id: string; origen: "consulta" | "receta_externa"; fecha: string } | null;
  laboratorio: string | null;
  montura: string | null;
  indicaciones: string | null;
  fecha_prometida: string | null;
  etapa: { id: string; nombre: string; cierra_orden: boolean; desde: string } | null;
  cristales: { ojo: "OD" | "OI"; material: string; codigo: string; tipo_lente: string | null; tratamiento: string | null; precio: number }[];
  otros: { descripcion: string; cantidad: number; subtotal: number }[];
  historial: { id: string; etapa: string; usuario: string; nota: string | null; creado_en: string }[];
};

export type EtapaOpcion = { id: string; nombre: string; cierra_orden: boolean; activo: boolean };

export type EtapaOrden = EtapaOpcion & { posicion: number; cantidad_ordenes: number };

export type OrdenPagoPaciente = {
  venta_id: string;
  venta_numero: string;
  fecha: string;
  estado: "vigente" | "anulada";
  sucursal: string;
  total: number;
  pagado: number;
  saldo: number;
  orden: { id: string; numero: string; etapa: string | null; cierra_orden: boolean } | null;
  tipos_lente: string[];
  materiales: string[];
  graduacion: Graduacion | null;
  otros: string[];
};

/** Dioptría con signo y 2 decimales; DIP con 1 decimal; eje con °; o "—". */
export const dioptria = (v: number | null) => (v === null ? "—" : `${v > 0 ? "+" : ""}${v.toFixed(2)}`);
export const dip = (v: number | null) => (v === null ? "—" : v.toFixed(1));
export const eje = (v: number | null) => (v === null ? "—" : `${v}°`);

/** Fecha AAAA-MM-DD como DD/MM/AAAA (sin pasar por la zona horaria). */
export function fechaCorta(fecha: string | null): string {
  if (!fecha) return "—";
  const [a, m, d] = fecha.slice(0, 10).split("-");
  return `${d}/${m}/${a}`;
}
