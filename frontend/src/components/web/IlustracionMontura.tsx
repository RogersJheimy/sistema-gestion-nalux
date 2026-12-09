/**
 * Dibujo lineal de una montura. Se usa mientras la óptica no sube sus fotos
 * (producto sin foto o hero sin imagen): no es una foto ni un producto real.
 */
export type FormaMontura = "redonda" | "cuadrada" | "aviador" | "felina";

const LENTES: Record<FormaMontura, string> = {
  redonda: "M20 50a30 30 0 1 0 60 0a30 30 0 1 0 -60 0",
  cuadrada: "M16 26h66a6 6 0 0 1 6 6v30a14 14 0 0 1 -14 14h-46a14 14 0 0 1 -14 -14v-30a6 6 0 0 1 6 -6z",
  aviador: "M14 28c20 -6 50 -6 70 0c4 18 -2 44 -32 48c-30 -4 -42 -28 -38 -48z",
  felina: "M12 30c22 -2 52 -10 76 -10c-2 30 -14 54 -40 54c-22 0 -34 -20 -36 -44z",
};

export function IlustracionMontura({
  forma = "redonda",
  className,
  trazo = 1.4,
}: {
  forma?: FormaMontura;
  className?: string;
  trazo?: number;
}) {
  const lente = LENTES[forma];
  return (
    <svg viewBox="0 0 240 100" className={className} fill="none" stroke="currentColor" strokeWidth={trazo} aria-hidden="true">
      <path d={lente} />
      <path d={lente} transform="translate(240 0) scale(-1 1)" />
      {/* Puente y patillas */}
      <path d="M96 42c8 -8 40 -8 48 0" />
      <path d="M8 34 0 30M232 34l8 -4" />
    </svg>
  );
}
