"use client";

import { useEffect, useState } from "react";
import { columnasMovimientos } from "@/components/inventario/Movimientos";
import { NavInventario } from "@/components/inventario/NavInventario";
import { SinAcceso } from "@/components/sistema/SinAcceso";
import { useSesion } from "@/components/sistema/SesionProvider";
import { TablaDatos } from "@/components/ui/TablaDatos";
import { api } from "@/lib/api";
import { NOMBRE_MOVIMIENTO, type Movimiento, type OpcionesInventario, type TipoMovimiento } from "@/lib/inventario";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";

const COLUMNAS = columnasMovimientos(true);

/** Historial de movimientos de stock de toda la óptica, con filtros. Los movimientos no se editan ni se borran. */
export default function MovimientosPage() {
  const { puede } = useSesion();
  const [sucursales, setSucursales] = useState<OpcionesInventario["sucursales"]>([]);
  const [tipo, setTipo] = useState<TipoMovimiento | "">("");
  const [sucursalId, setSucursalId] = useState("");
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const permitido = puede("inventario.ver");

  useEffect(() => {
    if (!permitido) return;
    api
      .get<OpcionesInventario>("/inventario/opciones")
      .then((o) => setSucursales(o.sucursales))
      .catch(() => setSucursales([]));
  }, [permitido]);

  if (!permitido) return <SinAcceso seccion="Movimientos de inventario" />;

  return (
    <>
      <EncabezadoPagina
        titulo="Movimientos de inventario"
        migas={[{ texto: "Inicio", href: "/sistema" }, { texto: "Inventario", href: "/sistema/inventario" }, { texto: "Movimientos de inventario" }]}
        descripcion={<>Entradas, salidas, ajustes y traspasos. No se editan ni se borran: un error se corrige con otro movimiento.</>}
      />
      <NavInventario />
      <TablaDatos<Movimiento>
        panelFiltros={
          <div className="barra-filtros" role="group" aria-label="Filtros del listado">
            <label>
              <span>Tipo</span>
              <select value={tipo} onChange={(e) => setTipo(e.target.value as TipoMovimiento | "")}>
                <option value="">Todos</option>
                {(Object.keys(NOMBRE_MOVIMIENTO) as TipoMovimiento[]).map((t) => (
                  <option key={t} value={t}>
                    {NOMBRE_MOVIMIENTO[t]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Sucursal</span>
              <select value={sucursalId} onChange={(e) => setSucursalId(e.target.value)}>
                <option value="">Todas</option>
                {sucursales.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nombre}
                    {s.tipo === "campana" ? " (campaña)" : ""}
                    {!s.activo ? " (inactiva)" : ""}
                  </option>
                ))}
              </select>
            </label>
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
        ruta="/inventario/movimientos"
        etiqueta="Movimientos de inventario"
        columnas={COLUMNAS}
        claveFila={(m) => m.id}
        buscador="Código, modelo, descripción o motivo"
        ordenInicial={{ columna: "creado_en", direccion: "desc" }}
        filtros={{ tipo: tipo || undefined, sucursalId: sucursalId || undefined, desde: desde || undefined, hasta: hasta || undefined }}
        vacio={{ titulo: "No hay movimientos con estos filtros" }}
      />
    </>
  );
}
