"use client";

import Link from "next/link";
import { useState } from "react";
import { useSesion } from "@/components/sistema/SesionProvider";
import { Insignia } from "@/components/ui/Insignia";
import { TablaDatos, type Columna } from "@/components/ui/TablaDatos";
import { NavVentas } from "@/components/ventas/NavVentas";
import { bolivianos } from "@/lib/inventario";
import { fechaHora, PERMISO_REGISTRAR, type VentaListado } from "@/lib/ventas";

const COLUMNAS: Columna<VentaListado>[] = [
  {
    clave: "numero", sinCorte: true,
    titulo: "Número",
    ordenable: true,
    celda: (v) => (
      <Link href={`/sistema/ventas-ordenes/${v.id}`} className="enlace-fila sin-corte">
        {v.numero}
      </Link>
    ),
  },
  { clave: "fecha", titulo: "Fecha", ordenable: true, celda: (v) => <FechaEnDosPartes valor={fechaHora(v.creado_en)} /> },
  { clave: "paciente", sinCorte: true, titulo: "Paciente", ordenable: true, celda: (v) => v.paciente ?? <span className="texto-suave">Sin paciente</span> },
  { clave: "sucursal", prioridad: "terciaria", titulo: "Sucursal", celda: (v) => v.sucursal },
  { clave: "vendedor", prioridad: "secundaria", titulo: "Vendedor", celda: (v) => v.vendedor },
  { clave: "total", titulo: "Total", ordenable: true, alinear: "derecha", celda: (v) => bolivianos(v.total) },
  { clave: "pagado", prioridad: "secundaria", titulo: "Pagado", alinear: "derecha", celda: (v) => bolivianos(v.pagado) },
  {
    clave: "saldo",
    titulo: "Saldo",
    ordenable: true,
    alinear: "derecha",
    celda: (v) => (v.estado === "anulada" ? "—" : v.saldo > 0 ? <strong>{bolivianos(v.saldo)}</strong> : bolivianos(0)),
  },
  {
    clave: "estado",
    titulo: "Estado",
    celda: (v) =>
      v.estado === "anulada" ? (
        <Insignia tono="error">Anulada</Insignia>
      ) : v.saldo > 0 ? (
        <Insignia tono="atencion">Con saldo</Insignia>
      ) : (
        <Insignia tono="exito">Pagada</Insignia>
      ),
  },
];

/**
 * Ventas de la óptica (H8). Quien no es administrador general ve solo las de sus sucursales.
 * Las anuladas siguen en la lista (nada se borra).
 */
export default function VentasPage() {
  const { puede, sesion } = useSesion();
  const [estado, setEstado] = useState<"" | "vigentes" | "anuladas">("");
  const [saldo, setSaldo] = useState<"" | "con_saldo" | "pagadas">("");
  const [sucursalId, setSucursalId] = useState("");
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");

  const filtros = {
    estado: estado || undefined,
    saldo: saldo || undefined,
    sucursalId: sucursalId || undefined,
    desde: desde || undefined,
    hasta: hasta || undefined,
  };

  return (
    <>
      <div className="pagina-encabezado">
        <div>
          <h1>Ventas y órdenes</h1>
          <p className="texto-suave subtitulo-pagina">
            Ventas con su anticipo y saldo. Una venta no se borra: se anula con un motivo y se devuelven el stock y los pagos.
          </p>
        </div>
        {puede(PERMISO_REGISTRAR) && (
          <Link href="/sistema/ventas-ordenes/nueva" className="btn btn-principal">
            Nueva venta
          </Link>
        )}
      </div>
      <NavVentas />

      <TablaDatos<VentaListado>
        panelFiltros={
          <div className="barra-filtros" role="group" aria-label="Filtros del listado">
            <label>
              <span>Estado</span>
              <select value={estado} onChange={(e) => setEstado(e.target.value as typeof estado)}>
                <option value="">Todas</option>
                <option value="vigentes">Vigentes</option>
                <option value="anuladas">Anuladas</option>
              </select>
            </label>
            <label>
              <span>Saldo</span>
              <select value={saldo} onChange={(e) => setSaldo(e.target.value as typeof saldo)}>
                <option value="">Todas</option>
                <option value="con_saldo">Con saldo pendiente</option>
                <option value="pagadas">Pagadas</option>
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
        ruta="/ventas"
        etiqueta="Ventas"
        columnas={COLUMNAS}
        claveFila={(v) => v.id}
        buscador="Número de venta o nombre del paciente"
        ordenInicial={{ columna: "fecha", direccion: "desc" }}
        filtros={filtros}
        filtrosActivos={Object.values(filtros).filter(Boolean).length}
        vacio={{
          titulo: "No hay ventas con estos filtros",
          descripcion: puede(PERMISO_REGISTRAR) ? "Registra una con «Nueva venta» o desde el cotizador." : undefined,
        }}
      />
    </>
  );
}

/** Fecha y hora que, si falta espacio, pasa la hora a la segunda línea sin partir ninguna de las dos. */
function FechaEnDosPartes({ valor }: { valor: string }) {
  const [fecha, ...resto] = valor.split(", ");
  return (
    <>
      <span className="sin-corte">{fecha}{resto.length ? "," : ""}</span> {resto.length ? <span className="sin-corte">{resto.join(", ")}</span> : null}
    </>
  );
}
