import Image from "next/image";
import Link from "next/link";
import { formaDe, textoPrecio, urlImagen, type ProductoWeb } from "@/lib/web";
import { IlustracionMontura } from "./IlustracionMontura";

/** Tarjeta del catálogo: imagen grande con zoom suave, categoría, nombre y precio opcional. */
export function TarjetaProducto({ producto, prioridad = false }: { producto: ProductoWeb; prioridad?: boolean }) {
  const detalle = [producto.tipo, producto.material].filter(Boolean).join(" · ");
  const precio = textoPrecio(producto);
  return (
    <article className="w-tarjeta">
      <Link href={`/catalogo/${producto.id}`} className="w-tarjeta-enlace">
        <div className="w-tarjeta-imagen">
          {producto.imagenId ? (
            <Image
              src={urlImagen(producto.imagenId)}
              alt={producto.nombre}
              fill
              priority={prioridad}
              sizes="(max-width: 639px) 50vw, (max-width: 1099px) 33vw, 25vw"
            />
          ) : (
            <IlustracionMontura forma={formaDe(producto.id)} className="w-tarjeta-dibujo" />
          )}
          <span className="w-tarjeta-ver" aria-hidden="true">
            Ver detalle
          </span>
        </div>
        <div className="w-tarjeta-datos">
          <p className="w-tarjeta-categoria">{producto.categoria}</p>
          <h3 className="w-tarjeta-nombre">{producto.nombre}</h3>
          {detalle && <p className="w-tarjeta-detalle">{detalle}</p>}
          {precio && <p className="w-tarjeta-precio">{precio}</p>}
        </div>
      </Link>
    </article>
  );
}
