"use client";

import { useEffect, useRef, useState } from "react";
import { SinAcceso } from "@/components/sistema/SinAcceso";
import { useSesion } from "@/components/sistema/SesionProvider";
import { useAvisos } from "@/components/ui/Avisos";
import { EstadoCarga, EstadoError, EstadoVacio } from "@/components/ui/Estados";
import { ModalConfirmacion } from "@/components/ui/ModalConfirmacion";
import { NavWeb } from "@/components/web-admin/NavWeb";
import { api, mensajeDeError } from "@/lib/api";
import { PERMISO_WEB, urlImagenAdmin, type ImagenWeb } from "@/lib/web-admin";

/**
 * Imágenes institucionales (portada, nosotros, promociones). JPG, PNG o WebP de hasta 5 MB;
 * la web las optimiza al mostrarlas. Quitar una imagen la saca de donde se use.
 */
export default function ImagenesWebPage() {
  const { puede } = useSesion();
  const avisos = useAvisos();
  const [imagenes, setImagenes] = useState<ImagenWeb[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [subiendo, setSubiendo] = useState(false);
  const [alt, setAlt] = useState("");
  const [quitando, setQuitando] = useState<ImagenWeb | null>(null);
  const [reintento, setReintento] = useState(0);
  const archivo = useRef<HTMLInputElement>(null);
  const permitido = puede(PERMISO_WEB);

  useEffect(() => {
    if (!permitido) return;
    setError(null);
    api.get<ImagenWeb[]>("/web/imagenes").then(setImagenes).catch((e) => setError(mensajeDeError(e)));
  }, [permitido, reintento]);

  if (!permitido) return <SinAcceso seccion="Web y catálogo" />;

  async function subir() {
    const f = archivo.current?.files?.[0];
    if (!f) {
      avisos.mostrar({ tipo: "error", mensaje: "Elige una imagen." });
      return;
    }
    setSubiendo(true);
    try {
      await api.subir("POST", "/web/imagenes", "archivo", f, f.name, alt.trim() ? { textoAlternativo: alt.trim() } : undefined);
      setAlt("");
      if (archivo.current) archivo.current.value = "";
      avisos.mostrar({ tipo: "exito", mensaje: "Imagen subida. Elígela en «Contenido» o en una promoción." });
      setReintento((n) => n + 1);
    } catch (e) {
      avisos.mostrar({ tipo: "error", mensaje: mensajeDeError(e) });
    } finally {
      setSubiendo(false);
    }
  }

  return (
    <>
      <NavWeb subtitulo="Fotos de la portada, de «Nosotros» y de las promociones. Las fotos de productos se suben en su ficha de Inventario." />
      <section className="tarjeta" aria-labelledby="t-subir">
        <h2 id="t-subir" className="subtitulo-formulario">Subir imagen</h2>
        <div className="formulario-grilla">
          <div className="campo">
            <label htmlFor="imagen-web">Archivo (JPG, PNG o WebP, hasta 5 MB)</label>
            <input id="imagen-web" ref={archivo} type="file" accept="image/jpeg,image/png,image/webp" />
          </div>
          <div className="campo">
            <label htmlFor="imagen-alt">Descripción de la imagen (opcional)</label>
            <input id="imagen-alt" value={alt} maxLength={160} onChange={(e) => setAlt(e.target.value)} placeholder="Para lectores de pantalla y buscadores" />
          </div>
          <div className="self-fin">
            <button type="button" className="btn btn-principal" disabled={subiendo} onClick={() => void subir()}>
              {subiendo ? "Subiendo…" : "Subir"}
            </button>
          </div>
        </div>
      </section>

      <section className="tarjeta" aria-labelledby="t-imagenes">
        <h2 id="t-imagenes" className="subtitulo-formulario">Imágenes subidas</h2>
        {error ? (
          <EstadoError mensaje={error} alReintentar={() => setReintento((n) => n + 1)} />
        ) : !imagenes ? (
          <EstadoCarga />
        ) : imagenes.length === 0 ? (
          <EstadoVacio icono="buscar" titulo="Todavía no hay imágenes" descripcion="Sube la foto de la portada para empezar." />
        ) : (
          <ul className="galeria-admin">
            {imagenes.map((i) => (
              <li key={i.id}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={urlImagenAdmin(i.id)} alt={i.textoAlternativo ?? ""} loading="lazy" />
                <span className="fs-sm texto-suave">{i.textoAlternativo ?? "Sin descripción"}</span>
                <button type="button" className="btn btn-borde btn-compacto" onClick={() => setQuitando(i)}>
                  Quitar
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <ModalConfirmacion
        abierto={quitando !== null}
        titulo="¿Quitar esta imagen?"
        textoConfirmar="Quitar"
        peligro
        alCancelar={() => setQuitando(null)}
        alConfirmar={async () => {
          if (!quitando) return;
          await api.post(`/web/imagenes/${quitando.id}/quitar`);
          setQuitando(null);
          avisos.mostrar({ tipo: "exito", mensaje: "Imagen quitada." });
          setReintento((n) => n + 1);
        }}
      >
        <p className="m-0">Deja de mostrarse en la web, también donde estaba elegida (portada, nosotros o promociones).</p>
      </ModalConfirmacion>
    </>
  );
}
