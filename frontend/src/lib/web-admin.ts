/** Administración de la web (H12) desde el sistema: tipos compartidos por sus pantallas. */
import type { ContenidoWeb, IconoServicio } from "./web";

export const PERMISO_WEB = "web.administrar";

export interface ImagenWeb {
  id: string;
  productoId: string | null;
  textoAlternativo: string | null;
  posicion: number;
  tipo: string;
  tamano: number;
  creadoEn: string;
}

export interface RespuestaContenido {
  contenido: ContenidoWeb;
  actualizadoEn: string | null;
  imagenes: ImagenWeb[];
}

export interface ProductoPublicacionFila {
  id: string;
  codigoModelo: string;
  descripcion: string;
  categoria: string;
  publicado: boolean;
  nombreWeb: string | null;
  mostrarPrecio: boolean;
  fotos: number;
  portadaId: string | null;
}

export interface PublicacionProducto {
  id: string;
  publicado: boolean;
  nombreWeb: string | null;
  descripcionWeb: string | null;
  mostrarPrecio: boolean;
  activo: boolean;
  precioDesde: number | null;
  precioHasta: number | null;
  fotos: ImagenWeb[];
}

export interface PromocionAdmin {
  id: string;
  titulo: string;
  descripcion: string | null;
  condiciones: string | null;
  vigenteDesde: string;
  vigenteHasta: string;
  imagenId: string | null;
  mostrarCuentaRegresiva: boolean;
  activo: boolean;
  estadoVigencia: "vigente" | "programada" | "terminada";
}

/** Vista previa en el sistema (con sesión): cualquier imagen activa de la óptica. */
export const urlImagenAdmin = (id: string) => `/api/web/imagenes/${id}/archivo`;

export const ICONOS: { valor: IconoServicio; nombre: string }[] = [
  { valor: "ojo", nombre: "Ojo (consulta)" },
  { valor: "lentes", nombre: "Lentes" },
  { valor: "lentes_contacto", nombre: "Lente de contacto" },
  { valor: "montura", nombre: "Montura" },
  { valor: "nino", nombre: "Niños" },
  { valor: "herramienta", nombre: "Herramienta (ajustes)" },
  { valor: "sol", nombre: "Sol (gafas)" },
  { valor: "calendario", nombre: "Calendario (citas)" },
];

export const PESTANAS_WEB = [
  { href: "/sistema/web-catalogo", texto: "Contenido" },
  { href: "/sistema/web-catalogo/productos", texto: "Productos publicados" },
  { href: "/sistema/web-catalogo/promociones", texto: "Promociones" },
  { href: "/sistema/web-catalogo/imagenes", texto: "Imágenes" },
];
