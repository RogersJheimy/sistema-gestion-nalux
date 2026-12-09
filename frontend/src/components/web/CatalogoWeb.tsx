"use client";

import { useEffect, useRef, useState } from "react";
import type { FiltrosCatalogo, Opcion, PaginaProductos, ProductoWeb } from "@/lib/web";
import { TarjetaProducto } from "./TarjetaProducto";

type Clave = "categoria" | "tipo" | "material" | "color";
type Seleccion = Partial<Record<Clave, string>>;

const GRUPOS: { clave: Clave; filtro: keyof FiltrosCatalogo; etiqueta: string }[] = [
  { clave: "tipo", filtro: "tipos", etiqueta: "Tipo" },
  { clave: "material", filtro: "materiales", etiqueta: "Material" },
  { clave: "color", filtro: "colores", etiqueta: "Color" },
];

/**
 * Galería del catálogo con filtros como chips. La primera página llega renderizada desde el
 * servidor; los filtros y "Ver más" piden a la API solo lo publicado.
 */
export function CatalogoWeb({ inicial, filtros }: { inicial: PaginaProductos | null; filtros: FiltrosCatalogo }) {
  const [seleccion, setSeleccion] = useState<Seleccion>({});
  const [productos, setProductos] = useState<ProductoWeb[]>(inicial?.datos ?? []);
  const [pagina, setPagina] = useState(inicial?.pagina ?? 1);
  const [paginas, setPaginas] = useState(inicial?.paginas ?? 1);
  const [total, setTotal] = useState(inicial?.total ?? 0);
  const [estado, setEstado] = useState<"listo" | "cargando" | "error">(inicial ? "listo" : "error");
  const primera = useRef(true);

  async function cargar(sel: Seleccion, nuevaPagina: number) {
    setEstado("cargando");
    const q = new URLSearchParams(Object.entries(sel).filter(([, v]) => v) as [string, string][]);
    if (nuevaPagina > 1) q.set("pagina", String(nuevaPagina));
    try {
      const r = await fetch(`/api/web/publico/productos?${q}`);
      if (!r.ok) throw new Error();
      const datos = (await r.json()) as PaginaProductos;
      setProductos((anteriores) => (nuevaPagina > 1 ? [...anteriores, ...datos.datos] : datos.datos));
      setPagina(datos.pagina);
      setPaginas(datos.paginas);
      setTotal(datos.total);
      setEstado("listo");
    } catch {
      setEstado("error");
    }
  }

  useEffect(() => {
    if (primera.current) {
      primera.current = false;
      if (inicial) return;
    }
    void cargar(seleccion, 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seleccion]);

  const elegir = (clave: Clave, id: string | undefined) => setSeleccion((s) => ({ ...s, [clave]: s[clave] === id ? undefined : id }));
  const hayFiltros = Object.values(seleccion).some(Boolean);

  return (
    <>
      <div className="w-filtros">
        <Chips etiqueta="Categoría" opciones={filtros.categorias} elegido={seleccion.categoria} alElegir={(id) => elegir("categoria", id)} todo />
        <div className="w-filtros-secundarios">
          {GRUPOS.filter((g) => filtros[g.filtro].length > 1).map((g) => (
            <Chips key={g.clave} etiqueta={g.etiqueta} opciones={filtros[g.filtro]} elegido={seleccion[g.clave]} alElegir={(id) => elegir(g.clave, id)} pequenos />
          ))}
        </div>
      </div>

      <p className="w-resultados" aria-live="polite">
        {estado === "cargando" ? "Buscando…" : `${total} ${total === 1 ? "producto" : "productos"}`}
        {hayFiltros && (
          <button type="button" className="w-enlace-subrayado" onClick={() => setSeleccion({})}>
            Quitar filtros
          </button>
        )}
      </p>

      {estado === "error" && productos.length === 0 ? (
        <p className="w-vacio">No se pudo cargar el catálogo. Vuelve a intentarlo en un momento.</p>
      ) : productos.length === 0 && estado === "listo" ? (
        <p className="w-vacio">{hayFiltros ? "No hay productos con esos filtros." : "Pronto publicaremos nuestro catálogo."}</p>
      ) : (
        <div className={`w-galeria${estado === "cargando" ? " w-galeria-cargando" : ""}`}>
          {productos.map((p, i) => (
            <TarjetaProducto key={p.id} producto={p} prioridad={i < 2} />
          ))}
        </div>
      )}

      {pagina < paginas && (
        <div className="w-mas">
          <button type="button" className="w-boton w-boton-tinta-borde" disabled={estado === "cargando"} onClick={() => void cargar(seleccion, pagina + 1)}>
            Ver más productos
          </button>
        </div>
      )}
    </>
  );
}

function Chips({ etiqueta, opciones, elegido, alElegir, todo = false, pequenos = false }: {
  etiqueta: string;
  opciones: Opcion[];
  elegido: string | undefined;
  alElegir: (id: string | undefined) => void;
  todo?: boolean;
  pequenos?: boolean;
}) {
  if (opciones.length === 0) return null;
  return (
    <div className={`w-chips${pequenos ? " w-chips-pequenos" : ""}`} role="group" aria-label={`Filtrar por ${etiqueta.toLowerCase()}`}>
      {pequenos && <span className="w-chips-etiqueta">{etiqueta}</span>}
      {todo && (
        <button type="button" className="w-chip" aria-pressed={!elegido} onClick={() => alElegir(undefined)}>
          Todo
        </button>
      )}
      {opciones.map((o) => (
        <button key={o.id} type="button" className="w-chip" aria-pressed={elegido === o.id} onClick={() => alElegir(o.id)}>
          {o.nombre}
        </button>
      ))}
    </div>
  );
}
