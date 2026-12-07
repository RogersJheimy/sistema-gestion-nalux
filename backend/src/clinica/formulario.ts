/**
 * Secciones y campos de las EVALUACIONES de la consulta clínica (C6).
 *
 * Es la única lista: el backend valida contra ella y el frontend dibuja el formulario
 * con lo que devuelve GET /api/clinica/formulario. Sale de la ficha impresa (sección 2.1
 * de docs/requisitos-nalux.md) y del formulario digital (2.2). Sumar evaluaciones (C4)
 * o activar AO en un campo (C8) es cambiar esta lista: no hace falta migración.
 *
 * Antecedentes, refracciones, motivo, diagnóstico, tratamiento y control NO están aquí:
 * tienen columnas propias (refracciones numéricas, porque pasan al cotizador y a la orden).
 *
 * Formatos: SOLO formato, sin rangos ni pasos (C13). Los rangos quedan pendientes de la dueña.
 */

export type Ojo = 'od' | 'oi' | 'ao';
export type TipoCampo = 'texto' | 'texto_largo' | 'decimal' | 'eje';

export interface CampoClinico {
  clave: string;
  etiqueta: string;
  tipo: TipoCampo;
  /** Ojos en los que se registra; null = dato general (no es de un ojo). AO no se muestra todavía (C8). */
  ojos: Ojo[] | null;
  unidad?: string;
  ayuda?: string;
}

export interface SeccionClinica {
  clave: string;
  titulo: string;
  campos: CampoClinico[];
  /** Clave de la configuración clínica de la óptica que la activa; sin ella, siempre activa. */
  configuracion?: 'presionIntraocular';
}

const POR_OJO: Ojo[] = ['od', 'oi'];

export const SECCIONES_CLINICAS: SeccionClinica[] = [
  {
    clave: 'agudeza_visual',
    titulo: 'Agudeza visual',
    campos: [
      { clave: 'av', etiqueta: 'AV', tipo: 'texto', ojos: POR_OJO },
      { clave: 'cca', etiqueta: 'CCA', tipo: 'texto', ojos: POR_OJO, ayuda: 'Significado pendiente de confirmar con la óptica.' },
    ],
  },
  {
    clave: 'lampara',
    titulo: 'Lámpara de hendidura',
    campos: [
      { clave: 'hallazgos', etiqueta: 'Hallazgos', tipo: 'texto_largo', ojos: POR_OJO, ayuda: 'El esquema del ojo se adjunta como foto.' },
      { clave: 'cuadricula', etiqueta: 'Cuadrícula', tipo: 'texto', ojos: POR_OJO, ayuda: 'Contenido pendiente de confirmar con la óptica.' },
    ],
  },
  {
    clave: 'fondo_ojo',
    titulo: 'Fondo de ojo',
    campos: [{ clave: 'hallazgos', etiqueta: 'Hallazgos', tipo: 'texto_largo', ojos: POR_OJO, ayuda: 'El dibujo se adjunta como foto.' }],
  },
  {
    clave: 'motilidad',
    titulo: 'Motilidad ocular',
    campos: [{ clave: 'motilidad', etiqueta: 'Motilidad', tipo: 'texto', ojos: POR_OJO }],
  },
  {
    clave: 'pupilar',
    titulo: 'Evaluación pupilar',
    campos: [
      { clave: 'tamano', etiqueta: 'Tamaño', tipo: 'texto', ojos: POR_OJO },
      { clave: 'forma', etiqueta: 'Forma', tipo: 'texto', ojos: POR_OJO },
      { clave: 'reaccion_luz', etiqueta: 'Reacción a la luz', tipo: 'texto', ojos: POR_OJO },
      { clave: 'dpar', etiqueta: 'DPAR', tipo: 'texto', ojos: POR_OJO },
    ],
  },
  {
    clave: 'queratometria',
    titulo: 'Queratometría',
    campos: [
      { clave: 'k1', etiqueta: 'K1', tipo: 'decimal', ojos: POR_OJO },
      { clave: 'eje_k1', etiqueta: 'Eje K1', tipo: 'eje', ojos: POR_OJO, unidad: '°' },
      { clave: 'k2', etiqueta: 'K2', tipo: 'decimal', ojos: POR_OJO },
      { clave: 'eje_k2', etiqueta: 'Eje K2', tipo: 'eje', ojos: POR_OJO, unidad: '°' },
    ],
  },
  {
    clave: 'presion_intraocular',
    titulo: 'Presión intraocular',
    configuracion: 'presionIntraocular',
    campos: [
      { clave: 'pio', etiqueta: 'PIO', tipo: 'decimal', ojos: POR_OJO, unidad: 'mmHg' },
      { clave: 'metodo', etiqueta: 'Método', tipo: 'texto', ojos: null },
    ],
  },
];

/** Formatos (C13): solo forma, nunca rangos. */
export const FORMATOS: Record<TipoCampo, { patron: RegExp; maximo: number; mensaje: string }> = {
  texto: { patron: /^[\s\S]*$/, maximo: 200, mensaje: 'Hasta 200 caracteres' },
  texto_largo: { patron: /^[\s\S]*$/, maximo: 2000, mensaje: 'Hasta 2000 caracteres' },
  decimal: { patron: /^\d{1,3}([.,]\d{1,2})?$/, maximo: 10, mensaje: 'Número con hasta 2 decimales (ej. 43.25)' },
  eje: { patron: /^\d{1,3}$/, maximo: 3, mensaje: 'Número entero de hasta 3 cifras' },
};

/** Esfera, cilindro y ADD: signo opcional y hasta 2 decimales (ej. -1.25, +0.50). */
export const FORMATO_DIOPTRIAS = /^[+-]?\d{1,3}([.,]\d{1,2})?$/;
/** Eje: entero de hasta 3 cifras. */
export const FORMATO_EJE = /^\d{1,3}$/;
/** DIP: hasta 3 cifras y 1 decimal (ej. 62.5). */
export const FORMATO_DIP = /^\d{1,3}([.,]\d)?$/;

/** Secciones activas para una óptica según su configuración clínica. */
export function seccionesActivas(configuracion: { presionIntraocular: boolean }): SeccionClinica[] {
  return SECCIONES_CLINICAS.filter((s) => !s.configuracion || configuracion[s.configuracion]);
}
