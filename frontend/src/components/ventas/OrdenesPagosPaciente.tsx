"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useSesion } from "@/components/sistema/SesionProvider";
import { EstadoCarga, EstadoError, EstadoVacio } from "@/components/ui/Estados";
import { Insignia } from "@/components/ui/Insignia";
import { api, mensajeDeError } from "@/lib/api";
import { bolivianos } from "@/lib/inventario";
import { dioptria, dip, eje, fechaHora, PERMISO_REGISTRAR, type Graduacion, type OrdenPagoPaciente } from "@/lib/ventas";

function ojoTexto(esfera: number | null, cilindro: number | null, ejeValor: number | null, add: number | null): string {
  if (esfera === null && cilindro === null && ejeValor === null && add === null) return "—";
  return [esfera !== null ? dioptria(esfera) : null, cilindro !== null ? dioptria(cilindro) : null, ejeValor !== null ? eje(ejeValor) : null, add !== null ? `ADD ${dioptria(add)}` : null]
    .filter(Boolean)
    .join(" ");
}

function MedidaCorta({ g }: { g: Graduacion }) {
  return (
    <span className="sin-corte" style={{ fontSize: 13 }}>
      OD {ojoTexto(g.esfera_od, g.cilindro_od, g.eje_od, g.add_od)}
      <br />
      OI {ojoTexto(g.esfera_oi, g.cilindro_oi, g.eje_oi, g.add_oi)}
      {g.dip_total !== null && (
        <>
          <br />
          DIP {dip(g.dip_total)}
        </>
      )}
    </span>
  );
}

/**
 * Pestaña "Órdenes y pagos" de la ficha del paciente (P3): cada venta con el tipo de lente, el
 * material, la medida usada en su orden, lo que pagó, el saldo y la etapa de la orden.
 */
export function OrdenesPagosPaciente({ pacienteId, pacienteActivo }: { pacienteId: string; pacienteActivo: boolean }) {
  const { puede } = useSesion();
  const [filas, setFilas] = useState<OrdenPagoPaciente[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(() => {
    setError(null);
    api
      .get<OrdenPagoPaciente[]>(`/pacientes/${pacienteId}/ordenes-pagos`)
      .then(setFilas)
      .catch((e) => setError(mensajeDeError(e)));
  }, [pacienteId]);
  useEffect(cargar, [cargar]);

  if (error) return <EstadoError mensaje={error} alReintentar={cargar} />;
  if (!filas) return <EstadoCarga />;

  const nueva = pacienteActivo && puede(PERMISO_REGISTRAR) && (
    <Link href={`/sistema/ventas-ordenes/nueva?paciente=${pacienteId}`} className="btn btn-principal">
      Nueva venta
    </Link>
  );
  if (!filas.length) {
    return <EstadoVacio icono="ventas" titulo="Todavía no tiene ventas" descripcion="Aquí aparecerán sus compras con el lente, la medida, el material y lo que pagó." accion={nueva || undefined} />;
  }
  const vigentes = filas.filter((f) => f.estado === "vigente");
  const saldo = Math.round(vigentes.reduce((s, f) => s + f.saldo, 0) * 100) / 100;

  return (
    <div className="pila">
      <div className="pagina-encabezado" style={{ margin: 0 }}>
        <p style={{ margin: 0 }}>
          {filas.length} venta(s) · saldo pendiente <strong>{bolivianos(saldo)}</strong>
        </p>
        {nueva}
      </div>
      <div className="tabla-caja">
        <table className="tabla">
          <thead>
            <tr>
              <th scope="col">Fecha</th>
              <th scope="col">Venta</th>
              <th scope="col">Tipo de lente</th>
              <th scope="col">Material</th>
              <th scope="col">Medida</th>
              <th scope="col" style={{ textAlign: "right" }}>
                Total
              </th>
              <th scope="col" style={{ textAlign: "right" }}>
                Pagado
              </th>
              <th scope="col" style={{ textAlign: "right" }}>
                Saldo
              </th>
              <th scope="col">Orden</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => (
              <tr key={f.venta_id}>
                <td className="sin-corte">{fechaHora(f.fecha)}</td>
                <td>
                  <Link href={`/sistema/ventas-ordenes/${f.venta_id}`} className="enlace-fila sin-corte">
                    {f.venta_numero}
                  </Link>
                  {f.otros.length > 0 && (
                    <div className="texto-suave" style={{ fontSize: 13 }}>
                      {f.otros.join(" · ")}
                    </div>
                  )}
                </td>
                <td>{f.tipos_lente.length ? f.tipos_lente.join(", ") : <span className="texto-suave">—</span>}</td>
                <td>{f.materiales.length ? f.materiales.join(", ") : <span className="texto-suave">—</span>}</td>
                <td>{f.graduacion ? <MedidaCorta g={f.graduacion} /> : <span className="texto-suave">—</span>}</td>
                <td style={{ textAlign: "right" }}>{bolivianos(f.total)}</td>
                <td style={{ textAlign: "right" }}>{bolivianos(f.pagado)}</td>
                <td style={{ textAlign: "right" }}>{f.estado === "anulada" ? "—" : f.saldo > 0 ? <strong>{bolivianos(f.saldo)}</strong> : bolivianos(0)}</td>
                <td>
                  {f.estado === "anulada" ? (
                    <Insignia tono="error">Venta anulada</Insignia>
                  ) : f.orden ? (
                    <>
                      <span className="sin-corte">{f.orden.numero}</span>{" "}
                      {f.orden.etapa ? <Insignia tono={f.orden.cierra_orden ? "exito" : "info"}>{f.orden.etapa}</Insignia> : <span className="texto-suave">Sin etapa</span>}
                    </>
                  ) : (
                    <span className="texto-suave">Sin orden</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
