"use client";

import { urlImagenAdmin, type ImagenWeb } from "@/lib/web-admin";

/** Elige una imagen institucional ya subida (pestaña Imágenes) o ninguna. */
export function SelectorImagen({ etiqueta, imagenes, valor, alCambiar, error }: {
  etiqueta: string;
  imagenes: ImagenWeb[];
  valor: string | null;
  alCambiar: (id: string | null) => void;
  error?: string;
}) {
  return (
    <fieldset className="selector-imagen campo-ancho">
      <legend>{etiqueta}</legend>
      <div className="selector-imagen-opciones">
        <label className={`selector-imagen-opcion${valor === null ? " elegida" : ""}`}>
          <input type="radio" checked={valor === null} onChange={() => alCambiar(null)} />
          <span className="selector-imagen-vacia">Sin imagen</span>
        </label>
        {imagenes.map((i) => (
          <label key={i.id} className={`selector-imagen-opcion${valor === i.id ? " elegida" : ""}`}>
            <input type="radio" checked={valor === i.id} onChange={() => alCambiar(i.id)} />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={urlImagenAdmin(i.id)} alt={i.textoAlternativo ?? "Imagen subida"} loading="lazy" />
          </label>
        ))}
      </div>
      {imagenes.length === 0 && <p className="texto-suave fs-sm m-0">Sube imágenes en la pestaña «Imágenes» para elegirlas aquí.</p>}
      {error && (
        <p className="mensaje-error" role="alert">
          {error}
        </p>
      )}
    </fieldset>
  );
}
