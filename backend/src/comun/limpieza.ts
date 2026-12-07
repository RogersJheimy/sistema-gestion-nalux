/**
 * Limpieza de textos que llegan del cliente, para usar en @Transform de los DTO.
 */

/** Recorta y une espacios repetidos. */
export const limpiar = (v: unknown) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : v);

/** Igual que limpiar, pero el texto vacío pasa a null (campo opcional sin dato). */
export const limpiarOpcional = (v: unknown) => {
  const t = limpiar(v);
  return t === '' ? null : t;
};

/** Opcional y en minúsculas (correos, nombres de usuario, sufijos). */
export const limpiarMinusculas = (v: unknown) => {
  const t = limpiarOpcional(v);
  return typeof t === 'string' ? t.toLowerCase() : t;
};

/** Lista de textos sin repetidos, en el orden en que llegaron. Lo que no es lista se deja para que falle la validación. */
export const sinRepetidos = (v: unknown) =>
  Array.isArray(v) ? [...new Set(v.map((x) => (typeof x === 'string' ? x.trim() : x)))] : v;
