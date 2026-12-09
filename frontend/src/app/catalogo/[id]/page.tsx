import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import "../../web.css";
import { GaleriaProducto } from "@/components/web/GaleriaProducto";
import { MarcoWeb } from "@/components/web/MarcoWeb";
import { enlaceWhatsapp, formaDe, textoPrecio, urlImagen } from "@/lib/web";
import { leerProducto, leerSitio, SITIO_URL } from "@/lib/web-servidor";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const [producto, sitio] = await Promise.all([leerProducto(id), leerSitio()]);
  if (!producto) return { title: "Producto no encontrado", robots: { index: false } };
  const titulo = `${producto.nombre} · ${sitio?.nombre || "NALUX"}`;
  const descripcion = producto.descripcion || [producto.categoria, producto.tipo, producto.material].filter(Boolean).join(" · ");
  const imagen = producto.fotos[0] ? `${SITIO_URL}${urlImagen(producto.fotos[0].id)}` : `${SITIO_URL}/logo.webp`;
  return {
    metadataBase: new URL(SITIO_URL),
    title: titulo,
    description: descripcion,
    alternates: { canonical: `/catalogo/${producto.id}` },
    openGraph: { type: "website", locale: "es_BO", url: `/catalogo/${producto.id}`, siteName: sitio?.nombre || "NALUX", title: titulo, description: descripcion, images: [imagen] },
    twitter: { card: "summary_large_image", title: titulo, description: descripcion, images: [imagen] },
  };
}

export default async function DetalleProducto({ params }: Props) {
  const { id } = await params;
  const [producto, sitio] = await Promise.all([leerProducto(id), leerSitio()]);
  if (!producto) notFound();

  const precio = textoPrecio(producto);
  const mensaje = `Hola, quisiera consultar por "${producto.nombre}" (${producto.categoria}) que vi en la web.`;
  const whatsapp = enlaceWhatsapp(sitio?.contenido.contacto.whatsapp, mensaje);
  const datos = [
    { etiqueta: "Categoría", valor: producto.categoria },
    { etiqueta: "Tipo", valor: producto.tipo },
    { etiqueta: "Material", valor: producto.material },
    { etiqueta: "Marca", valor: producto.marca },
    { etiqueta: producto.colores.length === 1 ? "Color" : "Colores", valor: producto.colores.join(", ") || null },
  ].filter((d) => d.valor);

  return (
    <MarcoWeb sitio={sitio} mensajeWhatsapp={mensaje} cabeceraSolida>
      <div className="w-detalle w-contenedor">
        <nav className="w-migas" aria-label="Ruta">
          <Link href="/">Inicio</Link>
          <span aria-hidden="true">/</span>
          <Link href="/#catalogo">Catálogo</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{producto.nombre}</span>
        </nav>
        <div className="w-detalle-rejilla">
          <GaleriaProducto fotos={producto.fotos} nombre={producto.nombre} forma={formaDe(producto.id)} />
          <div className="w-detalle-datos">
            <p className="w-tarjeta-categoria">{producto.categoria}</p>
            <h1 className="w-detalle-titulo">{producto.nombre}</h1>
            {precio ? <p className="w-detalle-precio">{precio}</p> : <p className="w-detalle-consultar">Precio a consultar</p>}
            {producto.descripcion && <p className="w-detalle-descripcion">{producto.descripcion}</p>}
            {datos.length > 0 && (
              <dl className="w-detalle-ficha">
                {datos.map((d) => (
                  <div key={d.etiqueta}>
                    <dt>{d.etiqueta}</dt>
                    <dd>{d.valor}</dd>
                  </div>
                ))}
              </dl>
            )}
            {whatsapp ? (
              <a href={whatsapp} className="w-boton w-boton-dorado w-detalle-accion" target="_blank" rel="noopener noreferrer">
                Consultar por WhatsApp
              </a>
            ) : (
              <span className="w-boton w-boton-tinta-borde w-boton-inactivo w-detalle-accion" title="Falta el número de WhatsApp en el sistema">
                Consultar por WhatsApp
              </span>
            )}
            <p className="w-detalle-nota">Disponibilidad, medidas y graduación: te respondemos por WhatsApp o en la óptica.</p>
            <Link href="/#catalogo" className="w-enlace-subrayado">
              ← Volver al catálogo
            </Link>
          </div>
        </div>
      </div>
    </MarcoWeb>
  );
}
