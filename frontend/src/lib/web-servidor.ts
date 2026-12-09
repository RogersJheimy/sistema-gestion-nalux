/** Lectura de la web pública desde el servidor de Next.js (páginas y metadatos). */
import { cache } from "react";
import type { DetalleProductoWeb, PaginaProductos, SitioWeb } from "./web";

const API_URL = process.env.API_URL ?? "http://localhost:4000";

/** Dirección pública del sitio (Open Graph, mapa del sitio). */
export const SITIO_URL = (process.env.SITIO_URL ?? "http://localhost:3000").replace(/\/$/, "");

async function leer<T>(ruta: string): Promise<T | null> {
  try {
    const r = await fetch(`${API_URL}/api/web/publico/${ruta}`, { cache: "no-store" });
    if (!r.ok) return null;
    return (await r.json()) as T;
  } catch {
    return null; // API caída: la web se muestra con marcadores
  }
}

/** Una sola lectura por petición aunque la pidan la página y sus metadatos. */
export const leerSitio = cache(() => leer<SitioWeb>("sitio"));
export const leerProductos = cache(() => leer<PaginaProductos>("productos"));
export const leerProducto = cache((id: string) => leer<DetalleProductoWeb>(`productos/${encodeURIComponent(id)}`));
export const leerMapaSitio = () => leer<{ id: string; actualizado: string }[]>("mapa");

