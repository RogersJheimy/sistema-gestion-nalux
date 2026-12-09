/**
 * Web pública (H12): tipos y lectura desde el servidor de Next.js.
 * La API decide qué óptica se muestra (WEB_ORGANIZACION); aquí solo se lee lo publicado.
 * Tipos y ayudas comunes; la lectura desde el servidor está en web-servidor.ts.
 */

export type IconoServicio = "ojo" | "lentes" | "lentes_contacto" | "montura" | "nino" | "herramienta" | "sol" | "calendario";

export interface ContenidoWeb {
  heroe: { antetitulo: string | null; titulo: string | null; subtitulo: string | null; imagenId: string | null };
  servicios: { icono: IconoServicio; titulo: string; texto: string | null }[];
  catalogo: { titulo: string | null; texto: string | null; imagenId: string | null };
  nosotros: { titulo: string | null; texto: string | null; imagenId: string | null };
  contacto: {
    whatsapp: string | null;
    mensajeWhatsapp: string | null;
    telefono: string | null;
    correo: string | null;
    direccion: string | null;
    referencia: string | null;
  };
  mapa: { enlace: string | null; incrustado: string | null };
  horarios: { dias: string; horas: string }[];
  redes: { facebook: string | null; instagram: string | null; tiktok: string | null };
  seo: { titulo: string | null; descripcion: string | null };
}

export interface PromocionPublica {
  id: string;
  titulo: string;
  descripcion: string | null;
  condiciones: string | null;
  vigenteDesde: string;
  vigenteHasta: string;
  imagenId: string | null;
  mostrarCuentaRegresiva: boolean;
}

export interface Opcion {
  id: string;
  nombre: string;
}

export interface FiltrosCatalogo {
  categorias: Opcion[];
  tipos: Opcion[];
  materiales: Opcion[];
  colores: Opcion[];
}

export interface SitioWeb {
  nombre: string;
  hoy: string;
  contenido: ContenidoWeb;
  promociones: PromocionPublica[];
  filtros: FiltrosCatalogo;
}

export interface ProductoWeb {
  id: string;
  nombre: string;
  categoria: string;
  tipo: string | null;
  material: string | null;
  marca: string | null;
  precioDesde: number | null;
  precioHasta: number | null;
  imagenId: string | null;
  colores: string[];
}

export interface PaginaProductos {
  datos: ProductoWeb[];
  total: number;
  pagina: number;
  paginas: number;
}

export interface DetalleProductoWeb extends ProductoWeb {
  descripcion: string | null;
  fotos: { id: string; textoAlternativo: string | null }[];
}

export const urlImagen = (id: string) => `/api/web/publico/imagenes/${id}`;

/** Enlace de WhatsApp con el mensaje ya escrito. null si la óptica no tiene número. */
export function enlaceWhatsapp(numero: string | null | undefined, mensaje?: string | null): string | null {
  if (!numero || !/^\d{8,15}$/.test(numero)) return null;
  return `https://wa.me/${numero}${mensaje ? `?text=${encodeURIComponent(mensaje)}` : ""}`;
}

const bs = new Intl.NumberFormat("es-BO", { minimumFractionDigits: 0, maximumFractionDigits: 2 });

/** "Bs 350" o "Desde Bs 290" si las variantes tienen precios distintos. */
export function textoPrecio(p: Pick<ProductoWeb, "precioDesde" | "precioHasta">): string | null {
  if (p.precioDesde === null) return null;
  return p.precioHasta !== null && p.precioHasta > p.precioDesde ? `Desde Bs ${bs.format(p.precioDesde)}` : `Bs ${bs.format(p.precioDesde)}`;
}

/** Forma del dibujo de reemplazo, estable por producto. */
export function formaDe(id: string): "redonda" | "cuadrada" | "aviador" | "felina" {
  const formas = ["redonda", "cuadrada", "aviador", "felina"] as const;
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return formas[h % formas.length];
}
