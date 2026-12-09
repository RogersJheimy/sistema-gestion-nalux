/**
 * Avatar con las iniciales de una persona (pacientes, usuarios). El tono sale del nombre,
 * así la misma persona tiene siempre el mismo color. Decorativo: el nombre va al lado.
 */
const TONOS = 6;

export function iniciales(nombre: string): string {
  const partes = nombre
    .replace(/,/g, " ")
    .split(/\s+/)
    .filter((p) => p && /\p{L}/u.test(p[0]));
  if (partes.length === 0) return "?";
  const primera = partes[0][0];
  const segunda = partes.length > 1 ? partes[1][0] : "";
  return (primera + segunda).toLocaleUpperCase("es");
}

function tono(nombre: string): number {
  let h = 0;
  for (const c of nombre) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h % TONOS;
}

export function Avatar({ nombre, tamano = "md" }: { nombre: string; tamano?: "sm" | "md" | "lg" }) {
  return (
    <span className={`avatar avatar-${tamano} avatar-tono-${tono(nombre)}`} aria-hidden="true">
      {iniciales(nombre)}
    </span>
  );
}
