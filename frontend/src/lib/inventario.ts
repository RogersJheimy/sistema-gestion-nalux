/**
 * Tipos y utilidades del módulo Inventario (respuestas de /api/inventario, H5).
 * Los costos (precio_compra) solo llegan si el usuario tiene inventario.ver_costos:
 * el servidor ni siquiera envía la columna; la interfaz solo decide si la muestra.
 */

export const PERMISO_VER_COSTOS = "inventario.ver_costos";

export type Catalogo = "tipo_montura" | "material" | "color" | "talla" | "marca";
export const CATALOGOS: Catalogo[] = ["tipo_montura", "material", "color", "talla", "marca"];
export const NOMBRE_CATALOGO: Record<Catalogo, string> = {
  tipo_montura: "Tipo de montura",
  material: "Material",
  color: "Color",
  talla: "Talla",
  marca: "Marca",
};
export const NOMBRE_CATALOGO_PLURAL: Record<Catalogo, string> = {
  tipo_montura: "Tipos de montura",
  material: "Materiales",
  color: "Colores",
  talla: "Tallas",
  marca: "Marcas",
};

export type Opcion = { id: string; nombre: string; activo: boolean };

/** GET /api/inventario/opciones */
export type OpcionesInventario = {
  categorias: (Opcion & { controla_stock: boolean })[];
  valores: Record<Catalogo, Opcion[]>;
  proveedores: Opcion[];
  sucursales: (Opcion & { tipo: "sucursal" | "campana" })[];
};

/** Fila de GET /api/inventario (una fila por variante). */
export type VarianteListado = {
  id: string;
  producto_id: string;
  codigo_modelo: string;
  descripcion: string;
  categoria: string;
  controla_stock: boolean;
  tipo_montura: string | null;
  material: string | null;
  marca: string | null;
  color: string | null;
  talla: string | null;
  codigo_interno: string;
  codigo_barras: string | null;
  precio_venta: number | null;
  precio_compra?: number | null;
  stock_minimo: number | null;
  /** null si la categoría es por pedido. Total o de la sucursal filtrada. */
  stock: number | null;
  stock_bajo: boolean;
  activo: boolean;
};

export type StockSucursal = { sucursal_id: string; sucursal: string; tipo: "sucursal" | "campana"; cantidad: number };

export type VarianteFicha = {
  id: string;
  color_id: string | null;
  color: string | null;
  talla_id: string | null;
  talla: string | null;
  codigo_interno: string;
  codigo_barras: string | null;
  precio_venta: number | null;
  precio_compra?: number | null;
  stock_minimo: number | null;
  activo: boolean;
  stock_total: number;
  stock: StockSucursal[];
};

/** GET /api/inventario/productos/:id */
export type ProductoFicha = {
  id: string;
  codigo_modelo: string;
  descripcion: string;
  categoria_id: string;
  categoria: string;
  controla_stock: boolean;
  tipo_montura_id: string | null;
  tipo_montura: string | null;
  material_id: string | null;
  material: string | null;
  marca_id: string | null;
  marca: string | null;
  proveedor_id: string | null;
  proveedor: string | null;
  activo: boolean;
  creado_en: string;
  creado_por: string | null;
  variantes: VarianteFicha[];
};

export type TipoMovimiento = "entrada" | "salida" | "ajuste" | "traspaso_salida" | "traspaso_entrada";
export type TipoMovimientoNuevo = "entrada" | "salida" | "ajuste" | "traspaso";

export const NOMBRE_MOVIMIENTO: Record<TipoMovimiento, string> = {
  entrada: "Entrada",
  salida: "Salida",
  ajuste: "Ajuste",
  traspaso_salida: "Traspaso (sale)",
  traspaso_entrada: "Traspaso (entra)",
};

/** Fila de GET /api/inventario/movimientos */
export type Movimiento = {
  id: string;
  creado_en: string;
  tipo: TipoMovimiento;
  cantidad: number;
  stock_resultante: number | null;
  motivo: string | null;
  traspaso_id: string | null;
  variante_id: string;
  codigo_interno: string;
  producto_id: string;
  codigo_modelo: string;
  descripcion: string;
  color: string | null;
  talla: string | null;
  sucursal_id: string;
  sucursal: string;
  usuario: string;
};

export type Categoria = { id: string; nombre: string; controla_stock: boolean; activo: boolean; cantidad_productos: number };
export type ValorCatalogo = { id: string; catalogo: Catalogo; nombre: string; activo: boolean; cantidad_productos: number };
export type Proveedor = {
  id: string;
  nombre: string;
  contacto: string | null;
  telefono: string | null;
  notas: string | null;
  activo: boolean;
  cantidad_productos: number;
};

/** Carga masiva: resultado de validar o confirmar. */
export type ErrorCarga = { fila: number; columna: string; mensaje: string };
export type FilaCarga = {
  fila: number;
  codigo_modelo: string;
  descripcion: string;
  categoria: string;
  tipo_montura: string | null;
  material: string | null;
  marca: string | null;
  proveedor: string | null;
  color: string | null;
  talla: string | null;
  codigo_interno: string | null;
  codigo_barras: string | null;
  precio_compra: number | null;
  precio_venta: number | null;
  stock_minimo: number | null;
  stock_inicial: number | null;
};
export type CatalogoCarga = "categoria" | Catalogo | "proveedor";
export const NOMBRE_CATALOGO_CARGA: Record<CatalogoCarga, string> = {
  categoria: "Categorías",
  ...NOMBRE_CATALOGO_PLURAL,
  proveedor: "Proveedores",
};
export type ResultadoCarga = {
  filas: number;
  productos: number;
  variantes: number;
  stockInicial: number;
  errores: ErrorCarga[];
  totalErrores: number;
  catalogosNuevos: Record<CatalogoCarga, string[]>;
  muestra: FilaCarga[];
};

const FORMATO_BS = new Intl.NumberFormat("es-BO", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** 350 → "Bs 350,00"; null → "—" */
export function bolivianos(monto: number | null | undefined): string {
  return monto === null || monto === undefined ? "—" : `Bs ${FORMATO_BS.format(monto)}`;
}

/** "Negro · 52" a partir del color y la talla de una variante. */
export function nombreVariante(v: { color: string | null; talla: string | null }): string {
  return [v.color, v.talla].filter(Boolean).join(" · ") || "Única";
}

export function fechaHora(iso: string): string {
  return new Date(iso).toLocaleString("es-BO", { dateStyle: "short", timeStyle: "short" });
}

/** Opciones de un selector: las activas y, si ya está elegido, también el valor desactivado. */
export function opcionesVigentes<T extends Opcion>(lista: T[], elegido?: string | null): T[] {
  return lista.filter((o) => o.activo || o.id === elegido);
}
