"use client";

import Link from "next/link";
import { useState } from "react";
import { SinAcceso } from "@/components/sistema/SinAcceso";
import { useSesion } from "@/components/sistema/SesionProvider";
import { Insignia } from "@/components/ui/Insignia";
import { TablaDatos, type Columna } from "@/components/ui/TablaDatos";
import { NavWeb } from "@/components/web-admin/NavWeb";
import { PERMISO_WEB, urlImagenAdmin, type ProductoPublicacionFila } from "@/lib/web-admin";

type Filtro = "publicados" | "no_publicados" | "todos";

/** Productos activos del inventario y si están en la web. Se publican desde su ficha. */
export default function ProductosWebPage() {
  const { puede } = useSesion();
  const [publicacion, setPublicacion] = useState<Filtro>("publicados");
  if (!puede(PERMISO_WEB)) return <SinAcceso seccion="Web y catálogo" />;

  const columnas: Columna<ProductoPublicacionFila>[] = [
    {
      clave: "descripcion",
      titulo: "Producto",
      ordenable: true,
      celda: (f) => (
        <span className="celda-con-miniatura">
          {f.portadaId ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={urlImagenAdmin(f.portadaId)} alt="" className="miniatura-web" loading="lazy" />
          ) : (
            <span className="miniatura-web miniatura-vacia" aria-hidden="true" />
          )}
          <span className="celda-producto">
            <strong>{f.nombreWeb ?? f.descripcion}</strong>
            <span className="texto-suave">{f.codigoModelo}</span>
          </span>
        </span>
      ),
    },
    { clave: "categoria", titulo: "Categoría", ordenable: true, prioridad: "secundaria", celda: (f) => f.categoria },
    { clave: "fotos", titulo: "Fotos", alinear: "derecha", celda: (f) => f.fotos },
    { clave: "precio", titulo: "Precio en la web", prioridad: "secundaria", celda: (f) => (f.mostrarPrecio ? "Se muestra" : "A consultar") },
    {
      clave: "publicado",
      titulo: "Estado",
      ordenable: true,
      celda: (f) => <Insignia tono={f.publicado ? "exito" : "neutro"}>{f.publicado ? "Publicado" : "No publicado"}</Insignia>,
    },
    {
      clave: "acciones",
      titulo: "Acciones",
      celda: (f) => (
        <Link href={`/sistema/inventario/productos/${f.id}#web`} className="btn btn-borde btn-compacto">
          {f.publicado ? "Editar publicación" : "Publicar"}
        </Link>
      ),
    },
  ];

  return (
    <>
      <NavWeb subtitulo="Productos del inventario que se muestran en el catálogo de la web. Nunca se publican costos ni stock." />
      <TablaDatos<ProductoPublicacionFila>
        ruta="/web/productos"
        etiqueta="Productos publicados"
        columnas={columnas}
        claveFila={(f) => f.id}
        buscador="Buscar por código o nombre"
        ordenInicial={{ columna: "descripcion", direccion: "asc" }}
        filtros={{ publicacion }}
        filtrosActivos={publicacion !== "publicados" ? 1 : 0}
        panelFiltros={
          <div className="barra-filtros" role="group" aria-label="Filtros">
            <label>
              <span>Publicación</span>
              <select value={publicacion} onChange={(e) => setPublicacion(e.target.value as Filtro)}>
                <option value="publicados">Publicados</option>
                <option value="no_publicados">No publicados</option>
                <option value="todos">Todos</option>
              </select>
            </label>
          </div>
        }
        vacio={{
          titulo: publicacion === "publicados" ? "Todavía no hay productos publicados" : "No hay productos",
          descripcion: "Abre un producto en Inventario y marca «Publicar en la web».",
        }}
      />
    </>
  );
}
