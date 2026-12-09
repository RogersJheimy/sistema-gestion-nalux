"use client";

import { useEffect, useState, type ReactNode } from "react";
import { GraficoBarras } from "@/components/reportes/GraficoBarras";
import { SinAcceso } from "@/components/sistema/SinAcceso";
import { useSesion } from "@/components/sistema/SesionProvider";
import { BotonExportar } from "@/components/ui/BotonExportar";
import { EstadoCarga, EstadoError, EstadoVacio } from "@/components/ui/Estados";
import { api, mensajeDeError } from "@/lib/api";
import { bolivianos } from "@/lib/inventario";
import {
  atajoFechas,
  etiquetaPeriodo,
  PERMISO_REPORTES,
  type Agrupacion,
  type FilaProducto,
  type OpcionesReportes,
  type ReportePacientes,
  type ReporteProductos,
  type ReporteStock,
  type ReporteUsuarios,
  type ReporteVentas,
} from "@/lib/reportes";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";

type Pestana = "ventas" | "usuarios" | "productos" | "pacientes" | "stock-valorizado";
type Atajo = "hoy" | "mes" | "mes_pasado" | "anio";

const PESTANAS: { id: Pestana; titulo: string }[] = [
  { id: "ventas", titulo: "Ventas" },
  { id: "usuarios", titulo: "Por usuario" },
  { id: "productos", titulo: "Productos" },
  { id: "pacientes", titulo: "Pacientes nuevos" },
  { id: "stock-valorizado", titulo: "Stock valorizado" },
];

const ATAJOS: { id: Atajo; titulo: string }[] = [
  { id: "hoy", titulo: "Hoy" },
  { id: "mes", titulo: "Este mes" },
  { id: "mes_pasado", titulo: "Mes pasado" },
  { id: "anio", titulo: "Este año" },
];

const NOMBRE_TIPO: Record<string, string> = { producto: "Productos", por_pedido: "Por pedido", cristal: "Cristales", servicio: "Servicios" };

/**
 * Reportes (H10, reportes.ver). Filtros combinables (R1): sucursal o campaña (R2), usuario y fechas.
 * Los totales cuadran con ventas y caja (E1). Sin comisiones: la regla está pendiente de la dueña.
 */
export default function ReportesPage() {
  const { puede } = useSesion();
  const permitido = puede(PERMISO_REPORTES);
  const [opciones, setOpciones] = useState<OpcionesReportes | null>(null);
  const [errorOpciones, setErrorOpciones] = useState<string | null>(null);
  const [pestana, setPestana] = useState<Pestana>("ventas");
  const [atajo, setAtajo] = useState<Atajo | null>("mes");
  const [fechas, setFechas] = useState(() => atajoFechas("mes"));
  const [sucursalId, setSucursalId] = useState("");
  const [usuarioId, setUsuarioId] = useState("");
  const [categoriaId, setCategoriaId] = useState("");
  const [agrupacion, setAgrupacion] = useState<Agrupacion>("dia");
  const [datos, setDatos] = useState<unknown>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reintento, setReintento] = useState(0);

  useEffect(() => {
    if (!permitido) return;
    api
      .get<OpcionesReportes>("/reportes/opciones")
      .then(setOpciones)
      .catch((e) => setErrorOpciones(mensajeDeError(e)));
  }, [permitido]);

  const conFechas = pestana !== "stock-valorizado";
  const conUsuario = pestana !== "stock-valorizado";
  const conAgrupacion = pestana === "ventas" || pestana === "pacientes";
  const conCategoria = pestana === "productos" || pestana === "stock-valorizado";
  const filtros: Record<string, string | undefined> = {
    desde: conFechas ? fechas.desde || undefined : undefined,
    hasta: conFechas ? fechas.hasta || undefined : undefined,
    sucursalId: sucursalId || undefined,
    usuarioId: conUsuario ? usuarioId || undefined : undefined,
    categoriaId: conCategoria ? categoriaId || undefined : undefined,
    agrupacion: conAgrupacion ? agrupacion : undefined,
  };
  const claveFiltros = JSON.stringify(filtros);

  useEffect(() => {
    if (!permitido || !opciones) return;
    let vigente = true;
    setCargando(true);
    setError(null);
    api
      .get(`/reportes/${pestana}`, { consulta: JSON.parse(claveFiltros) })
      .then((r) => vigente && setDatos(r))
      .catch((e) => vigente && setError(mensajeDeError(e)))
      .finally(() => vigente && setCargando(false));
    return () => {
      vigente = false;
    };
  }, [permitido, opciones, pestana, claveFiltros, reintento]);

  if (!permitido) return <SinAcceso seccion="Reportes" />;

  const pestanas = PESTANAS.filter((p) => p.id !== "stock-valorizado" || opciones?.verCostos);
  const elegirAtajo = (a: Atajo) => {
    setAtajo(a);
    setFechas(atajoFechas(a));
    if (a === "anio" && agrupacion === "dia") setAgrupacion("mes");
    if (a !== "anio" && agrupacion !== "dia") setAgrupacion("dia");
  };
  const cambiarPestana = (p: Pestana) => {
    setDatos(null);
    setPestana(p);
  };

  return (
    <>
      <EncabezadoPagina
        titulo="Reportes"
        editorial
        migas={[{ texto: "Inicio", href: "/sistema" }, { texto: "Reportes" }]}
        descripcion={<>Ventas, rendimiento por persona, productos, pacientes y stock. Las ventas cuentan por su fecha; lo cobrado, por la fecha del cobro, igual que en la
            caja. Sin comisiones: su regla está pendiente.</>}
      />

      <div className="pestanas" role="tablist" aria-label="Reportes">
        {pestanas.map((p) => (
          <button key={p.id} type="button" role="tab" className="pestana" aria-selected={pestana === p.id} onClick={() => cambiarPestana(p.id)}>
            {p.titulo}
          </button>
        ))}
      </div>

      {errorOpciones ? (
        <div className="tarjeta">
          <EstadoError mensaje={errorOpciones} />
        </div>
      ) : !opciones ? (
        <EstadoCarga />
      ) : (
        <>
          <div className="pila">
            {conFechas && (
              <div className="atajos-fecha" role="group" aria-label="Periodo">
                {ATAJOS.map((a) => (
                  <button key={a.id} type="button" className="btn btn-borde btn-compacto" aria-pressed={atajo === a.id} onClick={() => elegirAtajo(a.id)}>
                    {a.titulo}
                  </button>
                ))}
              </div>
            )}
            <div className="barra-filtros" role="group" aria-label="Filtros del reporte">
              {conFechas && (
                <>
                  <label>
                    <span>Desde</span>
                    <input
                      type="date"
                      value={fechas.desde}
                      onChange={(e) => {
                        setAtajo(null);
                        setFechas((f) => ({ ...f, desde: e.target.value }));
                      }}
                    />
                  </label>
                  <label>
                    <span>Hasta</span>
                    <input
                      type="date"
                      value={fechas.hasta}
                      onChange={(e) => {
                        setAtajo(null);
                        setFechas((f) => ({ ...f, hasta: e.target.value }));
                      }}
                    />
                  </label>
                </>
              )}
              {conAgrupacion && (
                <label>
                  <span>Agrupar por</span>
                  <select value={agrupacion} onChange={(e) => setAgrupacion(e.target.value as Agrupacion)}>
                    <option value="dia">Día</option>
                    <option value="mes">Mes</option>
                    <option value="anio">Año</option>
                  </select>
                </label>
              )}
              {opciones.sucursales.length > 1 && (
                <label>
                  <span>Sucursal o campaña</span>
                  <select value={sucursalId} onChange={(e) => setSucursalId(e.target.value)}>
                    <option value="">Todas</option>
                    <optgroup label="Sucursales">
                      {opciones.sucursales
                        .filter((s) => s.tipo === "sucursal")
                        .map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.nombre}
                          </option>
                        ))}
                    </optgroup>
                    {opciones.sucursales.some((s) => s.tipo === "campana") && (
                      <optgroup label="Campañas">
                        {opciones.sucursales
                          .filter((s) => s.tipo === "campana")
                          .map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.nombre}
                            </option>
                          ))}
                      </optgroup>
                    )}
                  </select>
                </label>
              )}
              {conUsuario && (
                <label>
                  <span>{pestana === "pacientes" ? "Registrado por" : "Vendedor"}</span>
                  <select value={usuarioId} onChange={(e) => setUsuarioId(e.target.value)}>
                    <option value="">Todos</option>
                    {opciones.usuarios.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.nombre}
                        {u.activo ? "" : " (inactivo)"}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {conCategoria && (
                <label>
                  <span>Categoría</span>
                  <select value={categoriaId} onChange={(e) => setCategoriaId(e.target.value)}>
                    <option value="">Todas</option>
                    {opciones.categorias.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nombre}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <div style={{ marginLeft: "auto" }}>
                <BotonExportar alExportar={(formato) => api.descargar(`/reportes/${pestana}/exportar`, { formato, ...filtros })} />
              </div>
            </div>
          </div>

          <div aria-busy={cargando} style={{ opacity: cargando && datos ? 0.6 : 1, transition: "opacity 0.15s" }}>
            {error ? (
              <div className="tarjeta">
                <EstadoError mensaje={error} alReintentar={() => setReintento((n) => n + 1)} />
              </div>
            ) : !datos ? (
              <EstadoCarga />
            ) : pestana === "ventas" ? (
              <Ventas r={datos as ReporteVentas} />
            ) : pestana === "usuarios" ? (
              <Usuarios r={datos as ReporteUsuarios} />
            ) : pestana === "productos" ? (
              <Productos r={datos as ReporteProductos} />
            ) : pestana === "pacientes" ? (
              <Pacientes r={datos as ReportePacientes} />
            ) : (
              <Stock r={datos as ReporteStock} />
            )}
          </div>
        </>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Piezas comunes
// ---------------------------------------------------------------------------

function Cifras({ items }: { items: { titulo: string; valor: string; destacada?: boolean }[] }) {
  return (
    <div className="grilla-cifras">
      {items.map((i) => (
        <div key={i.titulo} className={`tarjeta cifra${i.destacada ? " cifra-destacada" : ""}`}>
          <span className="texto-suave">{i.titulo}</span>
          <strong>{i.valor}</strong>
        </div>
      ))}
    </div>
  );
}

function Tarjeta({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="tarjeta">
      <h2 className="subtitulo-formulario">{titulo}</h2>
      {children}
    </section>
  );
}

type ColumnaSimple<T> = { titulo: string; valor: (f: T) => ReactNode; numero?: boolean };

function TablaSimple<T>({ filas, columnas, clave, pie, vacio = "Sin datos en el periodo." }: { filas: T[]; columnas: ColumnaSimple<T>[]; clave: (f: T, i: number) => string; pie?: ReactNode[]; vacio?: string }) {
  if (filas.length === 0) {
    return (
      <p className="texto-suave m-0 fs-md">
        {vacio}
      </p>
    );
  }
  return (
    <div className="envoltura-totales">
      <table className="tabla-simple">
        <thead>
          <tr>
            {columnas.map((c) => (
              <th key={c.titulo} scope="col" className={c.numero ? "numero" : undefined}>
                {c.titulo}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {filas.map((f, i) => (
            <tr key={clave(f, i)}>
              {columnas.map((c) => (
                <td key={c.titulo} className={c.numero ? "numero" : undefined}>
                  {c.valor(f)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {pie && (
          <tfoot>
            <tr>
              {pie.map((p, i) => (
                <td key={i} className={columnas[i]?.numero ? "numero" : undefined}>
                  {p}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Reportes
// ---------------------------------------------------------------------------

function Ventas({ r }: { r: ReporteVentas }) {
  const t = r.totales;
  const conDatos = r.filas.filter((f) => f.ventas || f.anuladas || f.cobrado);
  return (
    <div className="pila">
      <Cifras
        items={[
          { titulo: "Total vendido", valor: bolivianos(t.total), destacada: true },
          { titulo: "Ventas", valor: String(t.ventas) },
          { titulo: "Ticket promedio", valor: bolivianos(t.ticketPromedio) },
          { titulo: "Cobrado (pagos − reversiones)", valor: bolivianos(t.cobrado) },
          { titulo: "Anuladas", valor: `${t.anuladas} · ${bolivianos(t.montoAnulado)}` },
        ]}
      />
      <Tarjeta titulo="Ventas por periodo">
        {t.ventas === 0 ? (
          <EstadoVacio titulo="No hay ventas en este periodo" descripcion="Cambia las fechas o los filtros." />
        ) : (
          <GraficoBarras titulo="Ventas por periodo" puntos={r.filas.map((f) => ({ etiqueta: etiquetaPeriodo(f.periodo, r.agrupacion), valor: f.total }))} formato={bolivianos} />
        )}
      </Tarjeta>
      <Tarjeta titulo="Detalle (solo periodos con movimiento)">
        <TablaSimple
          filas={conDatos}
          clave={(f) => f.periodo}
          columnas={[
            { titulo: "Periodo", valor: (f) => etiquetaPeriodo(f.periodo, r.agrupacion) },
            { titulo: "Ventas", valor: (f) => f.ventas, numero: true },
            { titulo: "Total", valor: (f) => bolivianos(f.total), numero: true },
            { titulo: "Cobrado", valor: (f) => bolivianos(f.cobrado), numero: true },
            { titulo: "Anuladas", valor: (f) => (f.anuladas ? `${f.anuladas} · ${bolivianos(f.monto_anulado)}` : "—"), numero: true },
          ]}
          pie={["Total", t.ventas, bolivianos(t.total), bolivianos(t.cobrado), t.anuladas ? `${t.anuladas} · ${bolivianos(t.montoAnulado)}` : "—"]}
        />
      </Tarjeta>
    </div>
  );
}

function Usuarios({ r }: { r: ReporteUsuarios }) {
  return (
    <div className="pila">
      <Cifras
        items={[
          { titulo: "Total vendido", valor: bolivianos(r.totales.total), destacada: true },
          { titulo: "Ventas", valor: String(r.totales.ventas) },
          { titulo: "Cobrado de esas ventas", valor: bolivianos(r.totales.cobrado) },
          { titulo: "Anuladas", valor: String(r.totales.anuladas) },
        ]}
      />
      <Tarjeta titulo="Rendimiento por vendedor">
        <p className="texto-suave" style={{ margin: "0 0 10px", fontSize: 13 }}>
          Cada venta cuenta para quien la registró como vendedor; lo cobrado de sus ventas también. Las comisiones no se calculan (regla pendiente).
        </p>
        {r.filas.length > 0 && (
          <GraficoBarras titulo="Total vendido por usuario" puntos={r.filas.map((f) => ({ etiqueta: f.nombre.split(" ")[0], valor: f.total }))} formato={bolivianos} />
        )}
        <TablaSimple
          filas={r.filas}
          clave={(f) => f.id}
          vacio="Nadie registró ventas en este periodo."
          columnas={[
            { titulo: "Usuario", valor: (f) => <strong>{f.nombre}</strong> },
            { titulo: "Ventas", valor: (f) => f.ventas, numero: true },
            { titulo: "Total", valor: (f) => bolivianos(f.total), numero: true },
            { titulo: "Ticket promedio", valor: (f) => bolivianos(f.ticket_promedio), numero: true },
            { titulo: "Cobrado", valor: (f) => bolivianos(f.cobrado), numero: true },
            { titulo: "Anuladas", valor: (f) => (f.anuladas ? `${f.anuladas} · ${bolivianos(f.monto_anulado)}` : "—"), numero: true },
          ]}
          pie={["Total", r.totales.ventas, bolivianos(r.totales.total), "", bolivianos(r.totales.cobrado), r.totales.anuladas || "—"]}
        />
      </Tarjeta>
    </div>
  );
}

const columnasProducto: ColumnaSimple<FilaProducto>[] = [
  { titulo: "Código", valor: (f) => f.codigo },
  { titulo: "Descripción", valor: (f) => f.descripcion },
  { titulo: "Categoría", valor: (f) => f.categoria },
  { titulo: "Unidades", valor: (f) => f.unidades, numero: true },
  { titulo: "Monto", valor: (f) => bolivianos(f.monto), numero: true },
];

function Productos({ r }: { r: ReporteProductos }) {
  return (
    <div className="pila">
      <Cifras
        items={[
          { titulo: "Total vendido", valor: bolivianos(r.total), destacada: true },
          ...r.porTipo.map((t) => ({ titulo: NOMBRE_TIPO[t.tipo] ?? t.tipo, valor: `${bolivianos(t.monto)} · ${t.unidades} u.` })),
          ...(r.monturas ? [{ titulo: `${r.monturas.categoria} vendidas`, valor: String(r.monturas.unidades) }] : []),
        ]}
      />
      <div className="grilla-secciones">
        <Tarjeta titulo="Más vendidos">
          <TablaSimple filas={r.masVendidos} clave={(f) => f.id} columnas={columnasProducto} vacio="No se vendieron productos en este periodo." />
        </Tarjeta>
        <Tarjeta titulo="Menos vendidos (incluye los que no se vendieron)">
          <TablaSimple filas={r.menosVendidos} clave={(f) => f.id} columnas={columnasProducto} vacio="No hay productos activos." />
        </Tarjeta>
      </div>
      <div className="grilla-secciones">
        <Tarjeta titulo="Cristales por material">
          <TablaSimple filas={r.cristales} clave={(f) => f.id} columnas={columnasProducto.filter((c) => c.titulo !== "Categoría")} vacio="No se vendieron cristales en este periodo." />
        </Tarjeta>
        <Tarjeta titulo="Productos por categoría">
          <TablaSimple
            filas={r.porCategoria}
            clave={(f) => f.id}
            vacio="No se vendieron productos en este periodo."
            columnas={[
              { titulo: "Categoría", valor: (f) => f.nombre },
              { titulo: "Unidades", valor: (f) => f.unidades, numero: true },
              { titulo: "Monto", valor: (f) => bolivianos(f.monto), numero: true },
            ]}
          />
        </Tarjeta>
      </div>
    </div>
  );
}

function Pacientes({ r }: { r: ReportePacientes }) {
  return (
    <div className="pila">
      <Cifras
        items={[
          { titulo: "Pacientes nuevos", valor: String(r.total), destacada: true },
          ...r.porTipo.map((t) => ({ titulo: t.tipo === "propio" ? "Propios" : "Externos", valor: String(t.pacientes) })),
        ]}
      />
      <Tarjeta titulo="Pacientes nuevos por periodo">
        {r.total === 0 ? (
          <EstadoVacio titulo="No se registraron pacientes en este periodo" />
        ) : (
          <GraficoBarras titulo="Pacientes nuevos" puntos={r.filas.map((f) => ({ etiqueta: etiquetaPeriodo(f.periodo, r.agrupacion), valor: f.pacientes }))} formato={(n) => String(n)} />
        )}
      </Tarjeta>
      <Tarjeta titulo="Por sucursal de registro">
        <TablaSimple
          filas={r.porSucursal}
          clave={(f, i) => f.id ?? `sin-${i}`}
          columnas={[
            { titulo: "Sucursal", valor: (f) => f.nombre },
            { titulo: "Pacientes", valor: (f) => f.pacientes, numero: true },
          ]}
          pie={["Total", r.total]}
        />
      </Tarjeta>
    </div>
  );
}

function Stock({ r }: { r: ReporteStock }) {
  const t = r.totales;
  return (
    <div className="pila">
      <Cifras
        items={[
          { titulo: "Valor al costo", valor: bolivianos(t.valorCosto), destacada: true },
          { titulo: "Valor a precio de venta", valor: bolivianos(t.valorVenta) },
          { titulo: "Unidades en stock", valor: String(t.unidades) },
          { titulo: "Unidades sin precio de compra", valor: String(t.unidadesSinCosto) },
        ]}
      />
      <Tarjeta titulo="Stock actual por sucursal y categoría">
        <p className="texto-suave" style={{ margin: "0 0 10px", fontSize: 13 }}>
          Es el stock de hoy (no depende de las fechas). Las unidades sin precio de compra no suman al costo.
        </p>
        <TablaSimple
          filas={r.filas}
          clave={(f) => `${f.sucursal_id}-${f.categoria_id}`}
          vacio="No hay stock con estos filtros."
          columnas={[
            { titulo: "Sucursal", valor: (f) => f.sucursal },
            { titulo: "Categoría", valor: (f) => f.categoria },
            { titulo: "Unidades", valor: (f) => f.unidades, numero: true },
            { titulo: "Valor al costo", valor: (f) => bolivianos(f.valor_costo), numero: true },
            { titulo: "Valor de venta", valor: (f) => bolivianos(f.valor_venta), numero: true },
            { titulo: "Sin costo", valor: (f) => f.unidades_sin_costo || "—", numero: true },
          ]}
          pie={["Total", "", t.unidades, bolivianos(t.valorCosto), bolivianos(t.valorVenta), t.unidadesSinCosto || "—"]}
        />
      </Tarjeta>
    </div>
  );
}
