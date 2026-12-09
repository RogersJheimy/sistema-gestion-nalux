/**
 * Texto del contenido o, si la óptica todavía no lo escribió, un marcador visible entre corchetes.
 * Nunca se inventa información de la óptica.
 */
export function Marcador({ valor, texto }: { valor: string | null | undefined; texto: string }) {
  if (valor) return <>{valor}</>;
  return <span className="w-marcador">[{texto}]</span>;
}
