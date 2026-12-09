"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { LectorCodigo } from "@/components/inventario/LectorCodigo";
import { NavInventario } from "@/components/inventario/NavInventario";
import { SinAcceso } from "@/components/sistema/SinAcceso";
import { useSesion } from "@/components/sistema/SesionProvider";
import { BotonExportar } from "@/components/ui/BotonExportar";
import { Insignia } from "@/components/ui/Insignia";
import { TablaDatos, type Columna } from "@/components/ui/TablaDatos";
import { api } from "@/lib/api";
import { bolivianos, nombreVariante, PERMISO_VER_COSTOS, type OpcionesInventario, type VarianteListado } from "@/lib/inventario";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";
import { GrupoChips } from "@/components/ui/Chips";

type EstadoFiltro = "activos" | "inactivos" | "todos";

function columnas(costos: boolean): Columna<VarianteListado>[] {
  return [
    {
      clave: "codigo_interno", sinCorte: true,
      titulo: "Código",
      ordenable: true,
      celda: (v) => (
        <Link href={`/sistema/inventario/productos/${v.producto_id}`} className="enlace-fila sin-corte">
          {v.codigo_interno}
        </Link>
      ),
    },
    {
      clave: "descripcion",
      titulo: "Producto",
      ordenable: true,
      celda: (v) => (
        <span className="celda-producto">
          <strong>{v.descripcion}</strong>
          <span className="texto-suave">
            {v.codigo_modelo}
            {v.marca ? ` · ${v.marca}` : ""}
          </span>
        </span>
      ),
    },
    { clave: "categoria", prioridad: "secundaria" as const, titulo: "Categoría", ordenable: true },
    { clave: "color", titulo: "Variante", ordenable: true, celda: (v) => nombreVariante(v) },
    ...(costos
      ? [{ clave: "precio_compra", prioridad: "terciaria" as const, titulo: "Costo", ordenable: true, alinear: "derecha" as const, celda: (v: VarianteListado) => bolivianos(v.precio_compra) }]
      : []),
    { clave: "precio_venta", titulo: "Precio", ordenable: true, alinear: "derecha", celda: (v) => bolivianos(v.precio_venta) },
    {
      clave: "stock",
      titulo: "Stock",
      ordenable: true,
      alinear: "derecha",
      celda: (v) =>
        v.stock === null ? (
          <Insignia tono="info">Por pedido</Insignia>
        ) : v.stock_bajo ? (
          <span className="stock-bajo" title={`Mínimo: ${v.stock_minimo}`}>
            <Insignia tono="atencion">Bajo</Insignia> {v.stock}
          </span>
        ) : (
          v.stock
        ),
    },
    {
      clave: "estado",
      prioridad: "secundaria" as const,
      titulo: "Estado",
      celda: (v) => <Insignia tono={v.activo ? "exito" : "neutro"}>{v.activo ? "Activo" : "Inactivo"}</Insignia>,
    },
  ];
}

/**
 * Inventario: una fila por variante (color/talla) con su stock (total o de una sucursal).
 * Búsqueda por texto, lector de códigos (abre el producto), filtros por catálogo y stock bajo,
 * y exportación con los mismos filtros. El costo solo aparece con inventario.ver_costos.
 */
export default function InventarioPage() {
  const router = useRouter();
  const { puede } = useSesion();
  const [opciones, setOpciones] = useState<OpcionesInventario | null>(null);
  const [filtro, setFiltro] = useState({
    categoriaId: "",
    tipoMonturaId: "",
    materialId: "",
    colorId: "",
    marcaId: "",
    sucursalId: "",
  });
  const [estado, setEstado] = useState<EstadoFiltro>("activos");
  const [stockBajo, setStockBajo] = useState(false);
  const [busqueda, setBusqueda] = useState("");
  const costos = puede(PERMISO_VER_COSTOS);
  const cols = useMemo(() => columnas(costos), [costos]);

  useEffect(() => {
    if (!puede("inventario.ver")) return;
    api
      .get<OpcionesInventario>("/inventario/opciones")
      .then(setOpciones)
      .catch(() => setOpciones(null)); // sin opciones, los filtros quedan en "Todos"
  }, [puede]);

  if (!puede("inventario.ver")) {
    if (puede("inventario.carga_masiva")) {
      return (
        <>
          <EncabezadoPagina titulo="Inventario" editorial migas={[{ texto: "Inicio", href: "/sistema" }, { texto: "Inventario" }]} />
          <NavInventario />
          <div className="tarjeta">
            <p className="m-0">
              Tienes permiso solo para la <Link href="/sistema/inventario/carga">carga masiva</Link> de productos.
            </p>
          </div>
        </>
      );
    }
    return <SinAcceso seccion="Inventario" />;
  }

  const filtros = {
    ...Object.fromEntries(Object.entries(filtro).map(([k, v]) => [k, v || undefined])),
    estado,
    stockBajo: stockBajo || undefined,
  };
  const cambiar = (campo: keyof typeof filtro) => (e: { target: { value: string } }) => setFiltro((f) => ({ ...f, [campo]: e.target.value }));
  const selectorValores = (campo: keyof typeof filtro, titulo: string, lista: { id: string; nombre: string; activo: boolean }[] | undefined) => (
    <label>
      <span>{titulo}</span>
      <select value={filtro[campo]} onChange={cambiar(campo)}>
        <option value="">Todos</option>
        {(lista ?? []).map((o) => (
          <option key={o.id} value={o.id}>
            {o.nombre}
            {!o.activo ? " (inactivo)" : ""}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <>
      <EncabezadoPagina
        titulo="Inventario"
        editorial
        migas={[{ texto: "Inicio", href: "/sistema" }, { texto: "Inventario" }]}
        descripcion={<>Productos y sus variantes, con el stock de cada sucursal. El stock solo cambia con movimientos.</>}
        acciones={<>{puede("inventario.editar") && (
          <Link href="/sistema/inventario/productos/nuevo" className="btn btn-principal">
            Nuevo producto
          </Link>
        )}</>}
      />

      <NavInventario />

      <LectorCodigo alEncontrar={(r) => router.push(`/sistema/inventario/productos/${r.productoId}?variante=${r.varianteId}`)} />

      <TablaDatos<VarianteListado>
        panelFiltros={
          <div className="barra-filtros barra-chips" role="group" aria-label="Filtros del listado">
            <label>
              <span>Categoría</span>
              <select value={filtro.categoriaId} onChange={cambiar("categoriaId")}>
                <option value="">Todas</option>
                {(opciones?.categorias ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                    {!c.controla_stock ? " (por pedido)" : ""}
                    {!c.activo ? " (inactiva)" : ""}
                  </option>
                ))}
              </select>
            </label>
            {selectorValores("tipoMonturaId", "Tipo de montura", opciones?.valores.tipo_montura)}
            {selectorValores("materialId", "Material", opciones?.valores.material)}
            {selectorValores("colorId", "Color", opciones?.valores.color)}
            {selectorValores("marcaId", "Marca", opciones?.valores.marca)}
            <label>
              <span>Stock de</span>
              <select value={filtro.sucursalId} onChange={cambiar("sucursalId")}>
                <option value="">Todas las sucursales</option>
                {(opciones?.sucursales ?? []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nombre}
                    {s.tipo === "campana" ? " (campaña)" : ""}
                    {!s.activo ? " (inactiva)" : ""}
                  </option>
                ))}
              </select>
            </label>
            <GrupoChips etiqueta="Estado" valor={estado} alCambiar={(x) => setEstado(x as typeof estado)} opciones={[{ valor: "activos", texto: "Activos" }, { valor: "inactivos", texto: "Inactivos" }, { valor: "todos", texto: "Todos" }]} />
            <label className="casilla filtro-casilla">
              <input type="checkbox" checked={stockBajo} onChange={(e) => setStockBajo(e.target.checked)} />
              Solo stock bajo
            </label>
          </div>
        }
        ruta="/inventario"
        etiqueta="Inventario"
        columnas={cols}
        claveFila={(v) => v.id}
        buscador="Código, modelo, descripción, marca o color"
        alBuscar={setBusqueda}
        ordenInicial={{ columna: "codigo_modelo", direccion: "asc" }}
        filtros={filtros}
        filtrosActivos={Object.values({ ...filtros, estado: estado !== "activos" }).filter(Boolean).length}
        vacio={{
          titulo: stockBajo ? "Ningún producto tiene stock bajo" : "No hay productos con estos filtros",
          descripcion: puede("inventario.editar") ? "Registra uno con «Nuevo producto» o usa la carga masiva." : undefined,
        }}
        acciones={
          <BotonExportar alExportar={(formato) => api.descargar("/inventario/exportar", { formato, busqueda: busqueda || undefined, ...filtros })} />
        }
      />
    </>
  );
}
