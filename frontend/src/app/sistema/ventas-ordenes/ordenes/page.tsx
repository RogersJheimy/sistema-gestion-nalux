"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { SinAcceso } from "@/components/sistema/SinAcceso";
import { useSesion } from "@/components/sistema/SesionProvider";
import { Insignia } from "@/components/ui/Insignia";
import { TablaDatos, type Columna } from "@/components/ui/TablaDatos";
import { NavVentas } from "@/components/ventas/NavVentas";
import { api } from "@/lib/api";
import { fechaCorta, fechaHora, PERMISO_VER, type EtapaOpcion, type OrdenListado } from "@/lib/ventas";

const COLUMNAS: Columna<OrdenListado>[] = [
  {
    clave: "numero", sinCorte: true,
    titulo: "Orden",
    ordenable: true,
    celda: (o) => (
      <Link href={`/sistema/ventas-ordenes/${o.venta_id}#orden`} className="enlace-fila sin-corte">
        {o.numero}
      </Link>
    ),
  },
  { clave: "fecha", sinCorte: true, titulo: "Fecha", ordenable: true, celda: (o) => <span className="sin-corte">{fechaHora(o.creado_en)}</span> },
  { clave: "venta", prioridad: "secundaria", sinCorte: true, titulo: "Venta", celda: (o) => <span className="sin-corte">{o.venta_numero}</span> },
  { clave: "paciente", sinCorte: true, titulo: "Paciente", celda: (o) => o.paciente ?? <span className="texto-suave">Sin paciente</span> },
  { clave: "sucursal", prioridad: "terciaria", titulo: "Sucursal", celda: (o) => o.sucursal },
  { clave: "laboratorio", prioridad: "secundaria", titulo: "Laboratorio", celda: (o) => o.laboratorio ?? <span className="texto-suave">—</span> },
  { clave: "prometida", sinCorte: true, titulo: "Prometida", ordenable: true, celda: (o) => <span className="sin-corte">{fechaCorta(o.fecha_prometida)}</span> },
  {
    clave: "etapa",
    titulo: "Etapa",
    ordenable: true,
    celda: (o) =>
      o.venta_estado === "anulada" ? (
        <Insignia tono="error">Venta anulada</Insignia>
      ) : o.etapa ? (
        <Insignia tono={o.cierra_orden ? "exito" : "info"}>{o.etapa}</Insignia>
      ) : (
        <span className="texto-suave">Sin etapa</span>
      ),
  },
];

/**
 * Órdenes de trabajo (H8, parte B). Se crean solas con cada venta que tiene cristales.
 * "Pendientes" son las que no están en una etapa marcada como "cierra la orden".
 */
export default function OrdenesPage() {
  const { puede, sesion } = useSesion();
  const [estado, setEstado] = useState<"pendientes" | "cerradas" | "anuladas" | "todas">("pendientes");
  const [etapaId, setEtapaId] = useState("");
  const [sucursalId, setSucursalId] = useState("");
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [etapas, setEtapas] = useState<EtapaOpcion[]>([]);

  useEffect(() => {
    if (!puede(PERMISO_VER)) return;
    api
      .get<EtapaOpcion[]>("/ordenes/opciones")
      .then(setEtapas)
      .catch(() => setEtapas([]));
  }, [puede]);

  if (!puede(PERMISO_VER)) return <SinAcceso seccion="Órdenes de trabajo" />;

  return (
    <>
      <div className="pagina-encabezado">
        <div>
          <h1>Ventas y órdenes</h1>
          <p className="texto-suave subtitulo-pagina">
            Cada venta con cristales genera su orden de trabajo. Abre la orden para cambiar su etapa o imprimirla.
          </p>
        </div>
      </div>
      <NavVentas />

      <TablaDatos<OrdenListado>
        panelFiltros={
          <div className="barra-filtros" role="group" aria-label="Filtros del listado">
            <label>
              <span>Estado</span>
              <select value={estado} onChange={(e) => setEstado(e.target.value as typeof estado)}>
                <option value="pendientes">Pendientes</option>
                <option value="cerradas">Cerradas</option>
                <option value="anuladas">De ventas anuladas</option>
                <option value="todas">Todas</option>
              </select>
            </label>
            <label>
              <span>Etapa</span>
              <select value={etapaId} onChange={(e) => setEtapaId(e.target.value)}>
                <option value="">Todas</option>
                {etapas.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.nombre}
                    {e.activo ? "" : " (inactiva)"}
                  </option>
                ))}
              </select>
            </label>
            {sesion.sucursales.length > 1 && (
              <label>
                <span>Sucursal</span>
                <select value={sucursalId} onChange={(e) => setSucursalId(e.target.value)}>
                  <option value="">Todas</option>
                  {sesion.sucursales.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nombre}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              <span>Desde</span>
              <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} />
            </label>
            <label>
              <span>Hasta</span>
              <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} />
            </label>
          </div>
        }
        ruta="/ordenes"
        etiqueta="Órdenes de trabajo"
        columnas={COLUMNAS}
        claveFila={(o) => o.id}
        buscador="Número de orden o de venta, o nombre del paciente"
        ordenInicial={{ columna: "fecha", direccion: "desc" }}
        filtros={{ estado, etapaId: etapaId || undefined, sucursalId: sucursalId || undefined, desde: desde || undefined, hasta: hasta || undefined }}
        vacio={{ titulo: "No hay órdenes con estos filtros", descripcion: "Las órdenes se crean al registrar una venta con cristales." }}
      />
    </>
  );
}
