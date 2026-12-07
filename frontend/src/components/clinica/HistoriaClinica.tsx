"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useSesion } from "@/components/sistema/SesionProvider";
import { EstadoCarga, EstadoError, EstadoVacio } from "@/components/ui/Estados";
import { Insignia } from "@/components/ui/Insignia";
import { api, mensajeDeError } from "@/lib/api";
import { conSigno, fechaHora, NOMBRE_ESTADO, type ConsultaHistorial, type Medida } from "@/lib/clinica";

const eje = (v: number | null) => (v === null ? "" : ` × ${v}°`);
const ojo = (esfera: number | null, cilindro: number | null, e: number | null) =>
  esfera === null && cilindro === null && e === null ? "—" : `${conSigno(esfera) || "0.00"} ${conSigno(cilindro)}${eje(e)}`.trim();

/**
 * Pestaña "Historia clínica" de la ficha del paciente (solo con clinica.ver).
 * Se carga al abrir la pestaña: queda en la auditoría como ver_historia del paciente.
 */
export function HistoriaClinica({ pacienteId, pacienteActivo }: { pacienteId: string; pacienteActivo: boolean }) {
  const { puede } = useSesion();
  const [datos, setDatos] = useState<{ consultas: ConsultaHistorial[]; medidas: Medida[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reintento, setReintento] = useState(0);

  useEffect(() => {
    setError(null);
    api
      .get<{ consultas: ConsultaHistorial[]; medidas: Medida[] }>(`/pacientes/${pacienteId}/historia`)
      .then(setDatos)
      .catch((e) => setError(mensajeDeError(e)));
  }, [pacienteId, reintento]);

  if (error) return <EstadoError mensaje={error} alReintentar={() => setReintento((n) => n + 1)} />;
  if (!datos) return <EstadoCarga compacto />;

  const nueva =
    puede("clinica.registrar") && pacienteActivo ? (
      <Link href={`/sistema/consulta-clinica/nueva?paciente=${pacienteId}`} className="btn btn-principal">
        Nueva consulta
      </Link>
    ) : null;

  return (
    <div className="pila">
      <div className="pagina-encabezado" style={{ margin: 0 }}>
        <h2 className="subtitulo-formulario" style={{ margin: 0 }}>
          Consultas
        </h2>
        {nueva}
      </div>
      {datos.consultas.length === 0 ? (
        <EstadoVacio icono="clinica" titulo="Sin consultas" descripcion={nueva ? "Registra la primera con «Nueva consulta»." : undefined} />
      ) : (
        <div className="tabla-caja">
          <table className="tabla">
            <thead>
              <tr>
                <th scope="col">Fecha</th>
                <th scope="col">Motivo</th>
                <th scope="col">Diagnóstico</th>
                <th scope="col">Profesional</th>
                <th scope="col">Estado</th>
              </tr>
            </thead>
            <tbody>
              {datos.consultas.map((c) => (
                <tr key={c.id}>
                  <td className="sin-corte">
                    <Link href={`/sistema/consulta-clinica/${c.id}`} className="enlace-fila">
                      {fechaHora(c.fecha_hora)}
                    </Link>
                  </td>
                  <td>{c.motivo}</td>
                  <td>{c.diagnostico ?? "—"}</td>
                  <td>{c.profesional}</td>
                  <td>
                    <Insignia tono={c.estado === "cerrada" ? "exito" : "atencion"}>{NOMBRE_ESTADO[c.estado]}</Insignia>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2 className="subtitulo-formulario" style={{ margin: "8px 0 0" }}>
        Medidas
      </h2>
      <p className="texto-suave" style={{ margin: 0, fontSize: 14 }}>
        Refracciones finales de las consultas cerradas (las usará el cotizador y la orden).
      </p>
      {datos.medidas.length === 0 ? (
        <EstadoVacio titulo="Sin medidas" />
      ) : (
        <div className="tabla-caja">
          <table className="tabla">
            <thead>
              <tr>
                <th scope="col">Fecha</th>
                <th scope="col">OD</th>
                <th scope="col">OI</th>
                <th scope="col">ADD</th>
                <th scope="col">DIP</th>
                <th scope="col">Origen</th>
              </tr>
            </thead>
            <tbody>
              {datos.medidas.map((m) => (
                <tr key={m.id}>
                  <td className="sin-corte">{fechaHora(m.fecha)}</td>
                  <td className="sin-corte">{ojo(m.esfera_od, m.cilindro_od, m.eje_od)}</td>
                  <td className="sin-corte">{ojo(m.esfera_oi, m.cilindro_oi, m.eje_oi)}</td>
                  <td className="sin-corte">{[conSigno(m.add_od), conSigno(m.add_oi)].filter(Boolean).join(" / ") || "—"}</td>
                  <td className="sin-corte">
                    {m.dip_total !== null ? `${m.dip_total.toFixed(1)}` : [m.dip_od, m.dip_oi].filter((v) => v !== null).map((v) => v!.toFixed(1)).join(" / ") || "—"}
                  </td>
                  <td>
                    {m.consulta_id ? (
                      <Link href={`/sistema/consulta-clinica/${m.consulta_id}`} className="enlace-fila">
                        Consulta
                      </Link>
                    ) : (
                      "Receta externa"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
