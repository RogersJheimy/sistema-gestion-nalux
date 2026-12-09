"use client";

import Image from "next/image";
import { useState } from "react";
import { urlImagen } from "@/lib/web";
import { IlustracionMontura, type FormaMontura } from "./IlustracionMontura";

/** Galería del detalle: imagen grande y miniaturas (sin pasar sola). Flechas del teclado en las miniaturas. */
export function GaleriaProducto({ fotos, nombre, forma }: { fotos: { id: string; textoAlternativo: string | null }[]; nombre: string; forma: FormaMontura }) {
  const [actual, setActual] = useState(0);
  if (fotos.length === 0) {
    return (
      <div className="w-galeria-principal w-galeria-sin-foto">
        <IlustracionMontura forma={forma} className="w-tarjeta-dibujo" />
      </div>
    );
  }
  const foto = fotos[actual] ?? fotos[0];
  return (
    <div className="w-galeria-producto">
      <div className="w-galeria-principal">
        <Image
          key={foto.id}
          src={urlImagen(foto.id)}
          alt={foto.textoAlternativo || nombre}
          fill
          priority
          sizes="(max-width: 899px) 100vw, 55vw"
          className="w-galeria-foto"
        />
      </div>
      {fotos.length > 1 && (
        <div className="w-miniaturas" role="tablist" aria-label="Fotos del producto">
          {fotos.map((f, i) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={i === actual}
              aria-label={`Foto ${i + 1} de ${fotos.length}`}
              className="w-miniatura"
              onClick={() => setActual(i)}
              onKeyDown={(e) => {
                if (e.key === "ArrowRight") setActual((a) => (a + 1) % fotos.length);
                if (e.key === "ArrowLeft") setActual((a) => (a - 1 + fotos.length) % fotos.length);
              }}
            >
              <Image src={urlImagen(f.id)} alt="" fill sizes="96px" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
