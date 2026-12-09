"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { columnasMovimientos, FormularioMovimiento } from "@/components/inventario/Movimientos";
import { PublicacionWeb } from "@/components/inventario/PublicacionWeb";
import { SinAcceso } from "@/components/sistema/SinAcceso";
import { useSesion } from "@/components/sistema/SesionProvider";
import { useAvisos } from "@/components/ui/Avisos";
import { EstadoCarga, EstadoError, EstadoVacio } from "@/components/ui/Estados";
import { Insignia } from "@/components/ui/Insignia";
import { ModalConfirmacion } from "@/components/ui/ModalConfirmacion";
import { TablaDatos } from "@/components/ui/TablaDatos";
import { api, ErrorApi, mensajeDeError } from "@/lib/api";
import {
  bolivianos,
  fechaHora,
  NOMBRE_MOVIMIENTO,
  nombreVariante,
  PERMISO_VER_COSTOS,
  type Movimiento,
  type OpcionesInventario,
  type ProductoFicha,
} from "@/lib/inventario";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";

const COLUMNAS_MOVIMIENTOS = columnasMovimientos(false);

/**
 * Ficha del producto: datos, variantes con su stock por sucursal, registrar un movimiento
 * (en la sucursal activa) e historial de movimientos. Costos solo con inventario.ver_costos.
 */
export default function FichaProductoPage() {
  const { id } = useParams<{ id: string }>();
  const resaltada = useSearchParams().get("variante");
  const { puede } = useSesion();
  const avisos = useAvisos();
  const [producto, setProducto] = useState<ProductoFicha | null>(null);
  const [sucursales, setSucursales] = useState<OpcionesInventario["sucursales"]>([]);
  const [error, setError] = useState<{ estado: number; mensaje: string } | null>(null);
  const [reintento, setReintento] = useState(0);
  const [recargarMovimientos, setRecargarMovimientos] = useState(0);
  const [moviendo, setMoviendo] = useState<string | null>(null);
  const [cambiarEstado, setCambiarEstado] = useState(false);
  const permitido = puede("inventario.ver");
  const costos = puede(PERMISO_VER_COSTOS);

  useEffect(() => {
    if (!permitido) return;
    setError(null);
    api
      .get<ProductoFicha>(`/inventario/productos/${id}`)
      .then(setProducto)
      .catch((e) => setError({ estado: e instanceof ErrorApi ? e.estado : 0, mensaje: mensajeDeError(e) }));
  }, [id, permitido, reintento]);

  useEffect(() => {
    if (!permitido) return;
    api
      .get<OpcionesInventario>("/inventario/opciones")
      .then((o) => setSucursales(o.sucursales))
      .catch(() => setSucursales([]));
  }, [permitido]);

  if (!permitido) return <SinAcceso seccion="Inventario" />;

  if (error) {
    return (
      <>
        <Link href="/sistema/inventario" className="enlace-volver">
          ← Inventario
        </Link>
        <div className="tarjeta">
          {error.estado === 404 ? (
            <EstadoVacio icono="buscar" titulo="Producto no encontrado" descripcion="No existe o no pertenece a tu óptica." />
          ) : (
            <EstadoError mensaje={error.mensaje} alReintentar={() => setReintento((n) => n + 1)} />
          )}
        </div>
      </>
    );
  }
  if (!producto) return <EstadoCarga />;

  const p = producto;
  const puedeEditar = puede("inventario.editar");
  const puedeMover = puedeEditar && p.controla_stock;
  const stockTotal = p.variantes.reduce((s, v) => s + v.stock_total, 0);

  async function trasMovimiento(movimientos: Movimiento[]) {
    setMoviendo(null);
    const m = movimientos[0];
    avisos.mostrar({
      tipo: "exito",
      mensaje:
        movimientos.length > 1
          ? `Traspaso registrado: ${Math.abs(m.cantidad)} de ${m.sucursal} a ${movimientos[1].sucursal}.`
          : `${NOMBRE_MOVIMIENTO[m.tipo]} registrada en ${m.sucursal}. Quedan ${m.stock_resultante}.`,
    });
    setRecargarMovimientos((n) => n + 1);
    setReintento((n) => n + 1);
  }

  return (
    <>
      <EncabezadoPagina
        titulo={p.descripcion}
        migas={[{ texto: "Inicio", href: "/sistema" }, { texto: "Inventario", href: "/sistema/inventario" }, { texto: p.descripcion }]}
        acciones={<><div className="botones-fila">
          {puedeMover && p.activo && (
            <button type="button" className="btn btn-principal" onClick={() => setMoviendo(resaltada ?? p.variantes[0]?.id ?? "")}>
              Registrar movimiento
            </button>
          )}
          {puedeEditar && (
            <Link href={`/sistema/inventario/productos/${p.id}/editar`} className="btn btn-borde">
              Editar
            </Link>
          )}
          <Link href={`/sistema/inventario/etiquetas?producto=${p.id}`} className="btn btn-borde">
            Etiquetas
          </Link>
          {puedeEditar && (
            <button type="button" className="btn btn-borde" onClick={() => setCambiarEstado(true)}>
              {p.activo ? "Desactivar" : "Reactivar"}
            </button>
          )}
        </div></>}
      >
        <div className="ficha-insignias">
            <Insignia tono="dorado">{p.codigo_modelo}</Insignia>
            <Insignia tono={p.controla_stock ? "neutro" : "info"}>{p.controla_stock ? p.categoria : `${p.categoria} · por pedido`}</Insignia>
            <Insignia tono={p.activo ? "exito" : "neutro"}>{p.activo ? "Activo" : "Inactivo"}</Insignia>
          </div>
      </EncabezadoPagina>

      <dl className="tarjeta ficha-resumen" aria-label="Datos del producto">
        <Dato titulo="Tipo de montura">{p.tipo_montura ?? "—"}</Dato>
        <Dato titulo="Material">{p.material ?? "—"}</Dato>
        <Dato titulo="Marca">{p.marca ?? "—"}</Dato>
        <Dato titulo="Proveedor">{p.proveedor ?? "—"}</Dato>
        <Dato titulo="Stock total">{p.controla_stock ? stockTotal : "Por pedido"}</Dato>
        <Dato titulo="Registrado por">
          {p.creado_por ?? "—"} · {fechaHora(p.creado_en)}
        </Dato>
      </dl>

      {moviendo !== null && (
        <section className="tarjeta" aria-label="Registrar movimiento">
          <h2 className="subtitulo-formulario">Registrar movimiento</h2>
          <FormularioMovimiento
            variantes={p.variantes}
            sucursales={sucursales}
            varianteInicial={moviendo}
            alGuardar={trasMovimiento}
            alCancelar={() => setMoviendo(null)}
          />
        </section>
      )}

      <section className="tarjeta" aria-labelledby="titulo-variantes">
        <h2 id="titulo-variantes" className="subtitulo-formulario">
          Variantes
        </h2>
        <div className="tabla-caja">
          <table className="tabla">
            <thead>
              <tr>
                <th scope="col">Código</th>
                <th scope="col">Variante</th>
                <th scope="col">Código de barras</th>
                {costos && (
                  <th scope="col" className="alinear-derecha">
                    Costo
                  </th>
                )}
                <th scope="col" className="alinear-derecha">
                  Precio
                </th>
                {p.controla_stock && (
                  <>
                    <th scope="col" className="alinear-derecha">
                      Mínimo
                    </th>
                    <th scope="col">Stock por sucursal</th>
                    <th scope="col" className="alinear-derecha">
                      Total
                    </th>
                  </>
                )}
                <th scope="col">Estado</th>
                {puedeMover && p.activo && <th scope="col"><span className="solo-lector">Acciones</span></th>}
              </tr>
            </thead>
            <tbody>
              {p.variantes.map((v) => {
                const bajo = v.stock_minimo !== null && v.stock_total <= v.stock_minimo;
                return (
                  <tr key={v.id} className={v.id === resaltada ? "fila-resaltada" : undefined}>
                    <td>
                      <strong className="sin-corte">{v.codigo_interno}</strong>
                    </td>
                    <td>{nombreVariante(v)}</td>
                    <td>{v.codigo_barras ?? "—"}</td>
                    {costos && <td className="alinear-derecha">{bolivianos(v.precio_compra)}</td>}
                    <td className="alinear-derecha">{bolivianos(v.precio_venta)}</td>
                    {p.controla_stock && (
                      <>
                        <td className="alinear-derecha">{v.stock_minimo ?? "—"}</td>
                        <td>
                          {v.stock.filter((s) => s.cantidad !== 0).length === 0 ? (
                            <span className="texto-suave">Sin stock</span>
                          ) : (
                            <ul className="lista-stock">
                              {v.stock
                                .filter((s) => s.cantidad !== 0)
                                .map((s) => (
                                  <li key={s.sucursal_id}>
                                    {s.sucursal}: <strong>{s.cantidad}</strong>
                                  </li>
                                ))}
                            </ul>
                          )}
                        </td>
                        <td className="alinear-derecha">
                          {bajo && <Insignia tono="atencion">Bajo</Insignia>} <strong>{v.stock_total}</strong>
                        </td>
                      </>
                    )}
                    <td>
                      <Insignia tono={v.activo ? "exito" : "neutro"}>{v.activo ? "Activa" : "Inactiva"}</Insignia>
                    </td>
                    {puedeMover && p.activo && (
                      <td>
                        <button type="button" className="btn btn-borde btn-compacto" onClick={() => setMoviendo(v.id)}>
                          Mover
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {puede("web.administrar") && <PublicacionWeb productoId={p.id} />}

      {p.controla_stock && (
        <section aria-labelledby="titulo-movimientos">
          <h2 id="titulo-movimientos" className="subtitulo-formulario">
            Movimientos
          </h2>
          <TablaDatos<Movimiento>
            ruta="/inventario/movimientos"
            etiqueta="Movimientos del producto"
            columnas={COLUMNAS_MOVIMIENTOS}
            claveFila={(m) => m.id}
            ordenInicial={{ columna: "creado_en", direccion: "desc" }}
            tamanoInicial={10}
            filtros={{ productoId: p.id }}
            recargar={recargarMovimientos}
            vacio={{ titulo: "Sin movimientos", descripcion: "Aquí aparecerán las entradas, salidas, ajustes y traspasos." }}
          />
        </section>
      )}

      <ModalConfirmacion
        abierto={cambiarEstado}
        titulo={p.activo ? "¿Desactivar producto?" : "¿Reactivar producto?"}
        textoConfirmar={p.activo ? "Desactivar" : "Reactivar"}
        peligro={p.activo}
        alCancelar={() => setCambiarEstado(false)}
        alConfirmar={async () => {
          const actualizado = await api.patch<ProductoFicha>(`/inventario/productos/${p.id}/estado`, { activo: !p.activo });
          setProducto(actualizado);
          setCambiarEstado(false);
          avisos.mostrar({ tipo: "exito", mensaje: actualizado.activo ? "Producto reactivado." : "Producto desactivado." });
        }}
      >
        <p className="m-0">
          {p.activo
            ? "No se borra: deja de aparecer en el listado de activos y no se le puede dar entrada. Conserva su stock y sus movimientos."
            : "Volverá a aparecer en el listado de productos activos."}
        </p>
      </ModalConfirmacion>
    </>
  );
}

function Dato({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div className="dato">
      <dt>{titulo}</dt>
      <dd>{children}</dd>
    </div>
  );
}
