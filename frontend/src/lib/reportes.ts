/** Tipos del inicio y los reportes (H10). Coinciden con backend/src/reportes. */

export const PERMISO_REPORTES = "reportes.ver";
export const PERMISO_COSTOS = "inventario.ver_costos";
/** Cada cuánto se actualiza el inicio (R5). */
export const INTERVALO_INICIO_MS = 30_000;

export type Agrupacion = "dia" | "mes" | "anio";

export type DatosInicio = {
  sucursal: { id: string; nombre: string } | null;
  generadoEn: string;
  ventas: { hoy: { cantidad: number; total: number }; mes: { cantidad: number; total: number } } | null;
  cobrado: { alcance: "sucursal" | "propia"; hoy: number; mes: number } | null;
  ordenes: { pendientes: number; atrasadas: number } | null;
  pacientes: { hoy: number; mes: number } | null;
  monturas: { categoria: string; hoy: number; mes: number } | null;
};

export type OpcionesReportes = {
  sucursales: { id: string; nombre: string; tipo: "sucursal" | "campana"; fecha_inicio: string | null; fecha_fin: string | null }[];
  usuarios: { id: string; nombre: string; activo: boolean }[];
  categorias: { id: string; nombre: string }[];
  categoriaMonturasId: string | null;
  verCostos: boolean;
};

export type FilaVentas = { periodo: string; ventas: number; total: number; anuladas: number; monto_anulado: number; cobrado: number };
export type ReporteVentas = {
  desde: string;
  hasta: string;
  agrupacion: Agrupacion;
  filas: FilaVentas[];
  totales: { ventas: number; total: number; ticketPromedio: number; anuladas: number; montoAnulado: number; cobrado: number };
  pico: { periodo: string; total: number } | null;
};

export type FilaUsuario = {
  id: string;
  nombre: string;
  ventas: number;
  total: number;
  ticket_promedio: number;
  anuladas: number;
  monto_anulado: number;
  cobrado: number;
};
export type ReporteUsuarios = { desde: string; hasta: string; filas: FilaUsuario[]; totales: { ventas: number; total: number; cobrado: number; anuladas: number } };

export type FilaProducto = { id: string; codigo: string; descripcion: string; categoria: string; unidades: number; monto: number };
export type ReporteProductos = {
  desde: string;
  hasta: string;
  masVendidos: FilaProducto[];
  menosVendidos: FilaProducto[];
  cristales: FilaProducto[];
  porCategoria: { id: string; nombre: string; unidades: number; monto: number }[];
  porTipo: { tipo: string; unidades: number; monto: number }[];
  monturas: { categoria: string; unidades: number } | null;
  total: number;
};

export type ReportePacientes = {
  desde: string;
  hasta: string;
  agrupacion: Agrupacion;
  filas: { periodo: string; pacientes: number }[];
  porSucursal: { id: string | null; nombre: string; pacientes: number }[];
  porTipo: { tipo: string; pacientes: number }[];
  total: number;
};

export type FilaStock = {
  sucursal_id: string;
  sucursal: string;
  categoria_id: string;
  categoria: string;
  unidades: number;
  valor_costo: number;
  valor_venta: number;
  unidades_sin_costo: number;
};
export type ReporteStock = { filas: FilaStock[]; totales: { unidades: number; valorCosto: number; valorVenta: number; unidadesSinCosto: number } };

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** Etiqueta corta del periodo ("08/12", "dic 2026", "2026"). */
export function etiquetaPeriodo(periodo: string, agrupacion: Agrupacion): string {
  const [a, m, d] = periodo.split("-");
  if (agrupacion === "anio") return a;
  if (agrupacion === "mes") return `${MESES[Number(m) - 1]} ${a.slice(2)}`;
  return `${d}/${m}`;
}

/** Fechas de los atajos del filtro (en La Paz). */
export function atajoFechas(atajo: "hoy" | "mes" | "anio" | "mes_pasado"): { desde: string; hasta: string } {
  const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" }).format(new Date());
  const [a, m] = hoy.split("-").map(Number);
  if (atajo === "hoy") return { desde: hoy, hasta: hoy };
  if (atajo === "anio") return { desde: `${a}-01-01`, hasta: hoy };
  if (atajo === "mes") return { desde: `${a}-${String(m).padStart(2, "0")}-01`, hasta: hoy };
  const am = m === 1 ? a - 1 : a;
  const mm = m === 1 ? 12 : m - 1;
  const ultimo = new Date(Date.UTC(am, mm, 0)).getUTCDate();
  return { desde: `${am}-${String(mm).padStart(2, "0")}-01`, hasta: `${am}-${String(mm).padStart(2, "0")}-${ultimo}` };
}
