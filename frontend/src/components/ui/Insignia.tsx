import type { ReactNode } from "react";

export type TonoInsignia = "neutro" | "exito" | "atencion" | "error" | "info" | "dorado";

/** Etiqueta corta de estado (Activo, Inactivo, Externo…). El color nunca es la única señal: siempre lleva texto. */
export function Insignia({ tono = "neutro", children }: { tono?: TonoInsignia; children: ReactNode }) {
  return <span className={`insignia insignia-${tono}`}>{children}</span>;
}
