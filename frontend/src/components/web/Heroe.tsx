import Image from "next/image";
import { urlImagen, type ContenidoWeb } from "@/lib/web";
import { IlustracionMontura } from "./IlustracionMontura";
import { Marcador } from "./Marcador";

/** Hero a pantalla completa: titular grande en Cinzel, subtítulo corto y dos llamados a la acción. */
export function Heroe({ heroe, whatsapp }: { heroe: ContenidoWeb["heroe"]; whatsapp: string | null }) {
  return (
    <section className="w-heroe" id="inicio" aria-labelledby="w-heroe-titulo">
      <div className="w-heroe-fondo" aria-hidden="true" />
      <div className="w-contenedor w-heroe-rejilla">
        <div className="w-heroe-texto">
          <p className="w-antetitulo w-aparece">
            <span className="w-linea-dorada" aria-hidden="true" />
            <Marcador valor={heroe.antetitulo} texto="Antetítulo" />
          </p>
          <h1 id="w-heroe-titulo" className="w-heroe-titulo w-aparece" style={{ animationDelay: "80ms" }}>
            <Marcador valor={heroe.titulo} texto="Titular principal" />
          </h1>
          <p className="w-heroe-subtitulo w-aparece" style={{ animationDelay: "160ms" }}>
            <Marcador valor={heroe.subtitulo} texto="Frase corta de la óptica. Se escribe desde el sistema" />
          </p>
          <div className="w-heroe-acciones w-aparece" style={{ animationDelay: "240ms" }}>
            <a href="#catalogo" className="w-boton w-boton-dorado">
              Ver catálogo
            </a>
            {whatsapp ? (
              <a href={whatsapp} className="w-boton w-boton-borde" target="_blank" rel="noopener noreferrer">
                Agendar por WhatsApp
              </a>
            ) : (
              <span className="w-boton w-boton-borde w-boton-inactivo" title="Falta el número de WhatsApp en el sistema">
                Agendar por WhatsApp
              </span>
            )}
          </div>
        </div>

        <figure className="w-heroe-imagen w-aparece" style={{ animationDelay: "200ms" }}>
          <div className="w-heroe-marco">
            {heroe.imagenId ? (
              <Image src={urlImagen(heroe.imagenId)} alt="" fill priority sizes="(max-width: 899px) 90vw, 40vw" className="w-heroe-foto" />
            ) : (
              <div className="w-heroe-sin-imagen">
                <IlustracionMontura forma="redonda" className="w-heroe-dibujo" trazo={0.9} />
                <span>Imagen principal · se sube desde el sistema</span>
              </div>
            )}
          </div>
        </figure>
      </div>
      <a href="#servicios" className="w-heroe-bajar" aria-label="Bajar a la siguiente sección">
        <span />
      </a>
    </section>
  );
}
