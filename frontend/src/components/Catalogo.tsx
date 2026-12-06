"use client";

import { useState } from "react";

const CATEGORIAS = ["Todo", "Monturas", "Gafas de sol", "Accesorios"] as const;
type Categoria = (typeof CATEGORIAS)[number];

/** Marcadores de posición: el catálogo real se administrará desde el sistema. */
const PRODUCTOS: { id: number; categoria: Exclude<Categoria, "Todo"> }[] = [
  { id: 1, categoria: "Monturas" },
  { id: 2, categoria: "Monturas" },
  { id: 3, categoria: "Gafas de sol" },
  { id: 4, categoria: "Monturas" },
  { id: 5, categoria: "Accesorios" },
  { id: 6, categoria: "Gafas de sol" },
  { id: 7, categoria: "Monturas" },
  { id: 8, categoria: "Accesorios" },
];

export function Catalogo() {
  const [categoria, setCategoria] = useState<Categoria>("Todo");
  const visibles = PRODUCTOS.filter((p) => categoria === "Todo" || p.categoria === categoria);

  return (
    <>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 24 }}>
        {CATEGORIAS.map((c) => (
          <button
            key={c}
            type="button"
            className={`filtro${c === categoria ? " activo" : ""}`}
            aria-pressed={c === categoria}
            onClick={() => setCategoria(c)}
          >
            {c}
          </button>
        ))}
      </div>
      <div className="grilla-web">
        {visibles.map((p) => (
          <article key={p.id} className="producto">
            <div className="producto-foto">[Foto del producto]</div>
            <div className="producto-datos">
              <span className="etiqueta" style={{ color: "var(--dorado-profundo)", fontSize: 12 }}>
                {p.categoria}
              </span>
              <strong>[Nombre del modelo]</strong>
              <span className="marcador">Bs [PRECIO]</span>
            </div>
          </article>
        ))}
      </div>
    </>
  );
}
