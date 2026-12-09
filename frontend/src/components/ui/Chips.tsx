"use client";

/**
 * Filtro de una sola opción mostrado como chips (botones con aria-pressed). Para listas cortas
 * de valores fijos (tipo, estado…); las listas largas siguen siendo un select.
 */
export function GrupoChips<V extends string>({
  etiqueta,
  opciones,
  valor,
  alCambiar,
}: {
  etiqueta: string;
  opciones: { valor: V; texto: string }[];
  valor: V;
  alCambiar: (v: V) => void;
}) {
  return (
    <div className="grupo-chips" role="group" aria-label={etiqueta}>
      <span className="grupo-chips-etiqueta" aria-hidden="true">
        {etiqueta}
      </span>
      <div className="chips">
        {opciones.map((o) => (
          <button key={o.valor} type="button" className="chip" aria-pressed={o.valor === valor} onClick={() => alCambiar(o.valor)}>
            {o.texto}
          </button>
        ))}
      </div>
    </div>
  );
}
