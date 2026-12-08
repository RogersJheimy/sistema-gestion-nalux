/**
 * Módulos del sistema según la propuesta del 24/11/2026.
 * Las descripciones repiten el alcance de la propuesta; los campos,
 * cálculos, estados y reportes concretos se definirán con NALUX.
 *
 * `permisos`: el módulo se muestra (y su ruta se abre) si el usuario tiene AL MENOS UNO.
 * Es solo para la interfaz: la seguridad real está en cada endpoint del backend.
 */
import type { NombreIcono } from "@/components/Iconos";

export type Modulo = {
  slug: string;
  nombre: string;
  descripcion: string;
  icono: NombreIcono;
  permisos: string[];
  /** true cuando la pantalla ya tiene contenido */
  disponible: boolean;
};

export const MODULOS: Modulo[] = [
  {
    slug: "pacientes",
    nombre: "Pacientes",
    descripcion: "Registro de pacientes, antecedentes y seguimiento clínico.",
    icono: "pacientes",
    permisos: ["pacientes.ver"],
    disponible: true,
  },
  {
    slug: "consulta-clinica",
    nombre: "Consulta clínica",
    descripcion: "Evaluaciones visuales, recetas, diagnósticos y controles, según la ficha de NALUX.",
    icono: "clinica",
    permisos: ["clinica.ver"],
    disponible: true,
  },
  {
    slug: "cotizador",
    nombre: "Cotizador",
    descripcion: "Precio del cristal por ojo según el material y la medida del paciente.",
    icono: "cotizador",
    permisos: ["cotizador.usar", "cotizador.administrar_tarifas"],
    disponible: true,
  },
  {
    slug: "inventario",
    nombre: "Inventario",
    descripcion: "Monturas, cristales, accesorios y movimientos de existencias.",
    icono: "inventario",
    permisos: ["inventario.ver", "inventario.carga_masiva"],
    disponible: true,
  },
  {
    slug: "ventas-ordenes",
    nombre: "Ventas y órdenes",
    descripcion: "Ventas, anticipos, órdenes de laboratorio y seguimiento hasta la entrega.",
    icono: "ventas",
    permisos: ["ventas.ver"],
    disponible: true,
  },
  {
    slug: "caja",
    nombre: "Caja",
    descripcion: "Ingresos y egresos de caja por sucursal y por usuario.",
    icono: "caja",
    permisos: ["caja.ver_propia", "caja.ver_sucursal"],
    disponible: true,
  },
  {
    slug: "reportes",
    nombre: "Reportes",
    descripcion: "Ventas, pacientes, inventario y actividad del negocio.",
    icono: "reportes",
    permisos: ["reportes.ver"],
    disponible: false,
  },
  {
    slug: "web-catalogo",
    nombre: "Web y catálogo",
    descripcion: "Servicios, catálogo, promociones e información de la web institucional.",
    icono: "web",
    permisos: ["web.administrar"],
    disponible: false,
  },
  {
    slug: "administracion",
    nombre: "Administración",
    descripcion: "Usuarios, permisos, sucursales y campañas, configuración de la óptica y auditoría.",
    icono: "administracion",
    permisos: ["usuarios.administrar", "sucursales.administrar", "configuracion.administrar", "auditoria.ver", "ventas.administrar", "caja.administrar"],
    disponible: true,
  },
];

export function buscarModulo(slug: string): Modulo | undefined {
  return MODULOS.find((m) => m.slug === slug);
}

/** Módulo al que pertenece una ruta /sistema/<slug>/…, o undefined (inicio u otra página). */
export function moduloDeRuta(ruta: string): Modulo | undefined {
  const slug = ruta.split("/")[2];
  return slug ? buscarModulo(slug) : undefined;
}

export function puedeVerModulo(modulo: Modulo, permisos: readonly string[]): boolean {
  return modulo.permisos.some((p) => permisos.includes(p));
}
