import type { ReactNode } from "react";

export type EventoLinea = {
  id: string;
  titulo: ReactNode;
  /** Cifra a la derecha (monto de un pago). */
  valor?: ReactNode;
  detalle?: ReactNode;
  meta: ReactNode;
  tono?: "normal" | "actual" | "error";
};

/** Línea de tiempo vertical (historial de etapas, pagos). El primer evento es el más reciente. */
export function LineaTiempo({ eventos, etiqueta }: { eventos: EventoLinea[]; etiqueta: string }) {
  return (
    <ol className="linea-tiempo" aria-label={etiqueta}>
      {eventos.map((e) => (
        <li key={e.id} className={`linea-tiempo-item${e.tono && e.tono !== "normal" ? ` linea-tiempo-${e.tono}` : ""}`}>
          <span className="linea-tiempo-punto" aria-hidden="true" />
          <div className="linea-tiempo-contenido">
            <div className="linea-tiempo-cabeza">
              <strong>{e.titulo}</strong>
              {e.valor !== undefined && <span className="linea-tiempo-valor">{e.valor}</span>}
            </div>
            {e.detalle && <p className="linea-tiempo-detalle">{e.detalle}</p>}
            <p className="linea-tiempo-meta">{e.meta}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
