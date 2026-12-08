"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { FormularioRecetaExterna } from "@/components/clinica/FormularioRecetaExterna";
import { useSesion } from "@/components/sistema/SesionProvider";
import { useAvisos } from "@/components/ui/Avisos";
import { ModalConfirmacion } from "@/components/ui/ModalConfirmacion";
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
export function HistoriaClinica({
  pacienteId,
  pacienteActivo,
  pacienteExterno = false,
}: {
  pacienteId: string;
  pacienteActivo: boolean;
  pacienteExterno?: boolean;
}) {
  const { puede } = useSesion();
  const avisos = useAvisos();
  const [registrando, setRegistrando] = useState(false);
  const [anulando, setAnulando] = useState<Medida | null>(null);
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

  const registrar = puede("clinica.registrar") && pacienteActivo;
  const nueva =
    registrar ? (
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

      <div className="pagina-encabezado" style={{ margin: "8px 0 0" }}>
        <h2 className="subtitulo-formulario" style={{ margin: 0 }}>
          Medidas
        </h2>
        {registrar && !registrando && (
          <button type="button" className={`btn ${pacienteExterno ? "btn-principal" : "btn-borde"}`} onClick={() => setRegistrando(true)}>
            Registrar receta externa
          </button>
        )}
      </div>
      <p className="texto-suave" style={{ margin: 0, fontSize: 14 }}>
        Refracciones finales de las consultas cerradas y recetas externas. El cotizador usa la más reciente.
        {pacienteExterno && registrar && " Paciente externo: registra aquí la receta que trajo."}
      </p>
      {registrando && (
        <div className="tarjeta">
          <h3 className="subtitulo-formulario">Receta externa</h3>
          <FormularioRecetaExterna
            pacienteId={pacienteId}
            alCancelar={() => setRegistrando(false)}
            alGuardar={() => {
              setRegistrando(false);
              setReintento((n) => n + 1);
              avisos.mostrar({ tipo: "exito", mensaje: "Receta externa registrada." });
            }}
          />
        </div>
      )}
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
                {puede("clinica.registrar") && <th scope="col">Acciones</th>}
              </tr>
            </thead>
            <tbody>
              {datos.medidas.map((m) => (
                <tr key={m.id}>
                  <td className="sin-corte">{m.fecha_receta ? fechaCorta(m.fecha_receta) : fechaHora(m.fecha)}</td>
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
                      <span title={`Registrada por ${m.creado_por}${m.notas ? ` · ${m.notas}` : ""}`}>
                        Receta externa{m.emitida_por ? ` · ${m.emitida_por}` : ""}
                      </span>
                    )}
                  </td>
                  {puede("clinica.registrar") && (
                    <td>
                      {m.origen === "receta_externa" && (
                        <button type="button" className="btn btn-borde btn-compacto" onClick={() => setAnulando(m)}>
                          Anular
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ModalConfirmacion
        abierto={anulando !== null}
        titulo="¿Anular la receta externa?"
        textoConfirmar="Anular"
        peligro
        alCancelar={() => setAnulando(null)}
        alConfirmar={async () => {
          if (!anulando) return;
          await api.post(`/medidas/${anulando.id}/anular`, {});
          setAnulando(null);
          setReintento((n) => n + 1);
          avisos.mostrar({ tipo: "exito", mensaje: "Receta externa anulada." });
        }}
      >
        <p style={{ margin: 0 }}>
          Dejará de aparecer en la historia y el cotizador ya no la usará. No se borra: queda registrada como anulada. Si tenía un error, regístrala de
          nuevo.
        </p>
      </ModalConfirmacion>
    </div>
  );
}

/** "27/11/2026" a partir de AAAA-MM-DD (sin desfase de zona horaria). */
const fechaCorta = (f: string) => new Date(`${f}T12:00:00Z`).toLocaleDateString("es-BO", { timeZone: "UTC" });
