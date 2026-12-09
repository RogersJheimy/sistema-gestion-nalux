import type { Metadata } from "next";
import "./web.css";
import { CatalogoWeb } from "@/components/web/CatalogoWeb";
import { Heroe } from "@/components/web/Heroe";
import { MarcoWeb } from "@/components/web/MarcoWeb";
import { Marcador } from "@/components/web/Marcador";
import { Encabezado, Nosotros, Promociones, Servicios, Ubicacion } from "@/components/web/Secciones";
import { enlaceWhatsapp, urlImagen } from "@/lib/web";
import { leerProductos, leerSitio, SITIO_URL } from "@/lib/web-servidor";

/** Se arma en cada visita: promociones con vigencia y catálogo siempre al día. */
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const sitio = await leerSitio();
  const c = sitio?.contenido;
  const titulo = c?.seo.titulo || sitio?.nombre || "NALUX · Óptica";
  const descripcion = c?.seo.descripcion || c?.heroe.subtitulo || "Óptica en La Paz: consulta visual, lentes y monturas.";
  const imagen = c?.heroe.imagenId ? `${SITIO_URL}${urlImagen(c.heroe.imagenId)}` : `${SITIO_URL}/logo.webp`;
  return {
    metadataBase: new URL(SITIO_URL),
    title: titulo,
    description: descripcion,
    alternates: { canonical: "/" },
    openGraph: { type: "website", locale: "es_BO", url: "/", siteName: sitio?.nombre || "NALUX", title: titulo, description: descripcion, images: [imagen] },
    twitter: { card: "summary_large_image", title: titulo, description: descripcion, images: [imagen] },
  };
}

export default async function WebInstitucional() {
  const [sitio, productos] = await Promise.all([leerSitio(), leerProductos()]);
  const c = sitio?.contenido;
  const whatsapp = enlaceWhatsapp(c?.contacto.whatsapp, c?.contacto.mensajeWhatsapp);
  const filtros = sitio?.filtros ?? { categorias: [], tipos: [], materiales: [], colores: [] };

  return (
    <MarcoWeb sitio={sitio}>
      <Heroe heroe={c?.heroe ?? { antetitulo: null, titulo: null, subtitulo: null, imagenId: null }} whatsapp={whatsapp} />
      <Servicios servicios={c?.servicios ?? []} />
      <section className="w-seccion w-seccion-clara" id="catalogo" aria-labelledby="w-catalogo-titulo">
        <div className="w-contenedor">
          <Encabezado
            antetitulo="Catálogo"
            titulo={<Marcador valor={c?.catalogo.titulo} texto="Título del catálogo" />}
            texto={c?.catalogo.texto ?? undefined}
            id="w-catalogo-titulo"
          />
          <CatalogoWeb inicial={productos} filtros={filtros} />
        </div>
      </section>
      <Promociones promociones={sitio?.promociones ?? []} />
      {c && <Nosotros nosotros={c.nosotros} nombre={sitio?.nombre ?? ""} />}
      {c && <Ubicacion contenido={c} whatsapp={whatsapp} />}
    </MarcoWeb>
  );
}
