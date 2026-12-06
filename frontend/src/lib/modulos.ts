/**
 * Módulos del sistema según la propuesta del 24/11/2026.
 * Las descripciones repiten el alcance de la propuesta; los campos,
 * cálculos, estados y reportes concretos se definirán con NALUX.
 */
export type Modulo = {
  slug: string;
  nombre: string;
  descripcion: string;
  /** true cuando la pantalla ya tiene contenido de demostración */
  disponible: boolean;
};

export const MODULOS: Modulo[] = [
  {
    slug: "pacientes",
    nombre: "Pacientes",
    descripcion: "Registro de pacientes, antecedentes y seguimiento clínico.",
    disponible: true,
  },
  {
    slug: "consulta-clinica",
    nombre: "Consulta clínica",
    descripcion: "Evaluaciones visuales, recetas, diagnósticos y controles, según la ficha de NALUX.",
    disponible: false,
  },
  {
    slug: "cotizador",
    nombre: "Cotizador",
    descripcion: "Cotizaciones de lentes, tratamientos y monturas con los precios y reglas de NALUX.",
    disponible: false,
  },
  {
    slug: "inventario",
    nombre: "Inventario",
    descripcion: "Monturas, cristales, accesorios y movimientos de existencias.",
    disponible: false,
  },
  {
    slug: "ventas-ordenes",
    nombre: "Ventas y órdenes",
    descripcion: "Ventas, anticipos, órdenes de laboratorio y seguimiento hasta la entrega.",
    disponible: false,
  },
  {
    slug: "caja",
    nombre: "Caja",
    descripcion: "Aperturas, cierres y movimientos diarios de caja.",
    disponible: false,
  },
  {
    slug: "reportes",
    nombre: "Reportes",
    descripcion: "Ventas, pacientes, inventario y actividad del negocio.",
    disponible: false,
  },
  {
    slug: "web-catalogo",
    nombre: "Web y catálogo",
    descripcion: "Servicios, catálogo, promociones e información de la web institucional.",
    disponible: false,
  },
  {
    slug: "administracion",
    nombre: "Administración",
    descripcion: "Usuarios, permisos y parámetros generales del sistema.",
    disponible: false,
  },
];

export function buscarModulo(slug: string): Modulo | undefined {
  return MODULOS.find((m) => m.slug === slug);
}
