/** Tipos y permisos de la caja (H9). Coinciden con backend/src/caja. */

export const PERMISO_VER_PROPIA = "caja.ver_propia";
export const PERMISO_VER_SUCURSAL = "caja.ver_sucursal";
export const PERMISO_REGISTRAR_EGRESO = "caja.registrar_egreso";
export const PERMISO_ADMINISTRAR_CAJA = "caja.administrar";

export type AlcanceCaja = "propia" | "sucursal";

export type MovimientoCaja = {
  id: string;
  creado_en: string;
  tipo: "ingreso" | "egreso";
  origen: "pago" | "reversion" | "egreso_manual";
  monto: number;
  medio_pago: string;
  sucursal_id: string;
  sucursal: string;
  usuario_id: string;
  usuario: string;
  venta_id: string | null;
  venta_numero: string | null;
  tipo_egreso: string | null;
  descripcion: string | null;
  comprobante_numero: string | null;
  tiene_comprobante: boolean;
  anulado: boolean;
  motivo_anulacion: string | null;
  anulado_en: string | null;
  anulado_por: string | null;
};

export type TotalesCaja = { ingresos: number; egresos: number; neto: number; movimientos: number };
export type TotalesAgrupados = TotalesCaja & { id: string; nombre: string };

export type ResumenCaja = {
  general: TotalesCaja;
  porMedio: TotalesAgrupados[];
  porUsuario: TotalesAgrupados[];
  porSucursal: TotalesAgrupados[];
};

export type OpcionesCaja = {
  mediosPago: { id: string; nombre: string; activo: boolean }[];
  tiposEgreso: { id: string; nombre: string }[];
  usuarios: { id: string; nombre: string }[];
};

export type TipoEgreso = { id: string; nombre: string; activo: boolean; cantidad_egresos: number };

/** Fecha de hoy en La Paz (AAAA-MM-DD), para los filtros por defecto. */
export function hoyLaPaz(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" }).format(new Date());
}
