"use client";

import { useState, type ReactNode } from "react";
import { useSesion } from "@/components/sistema/SesionProvider";
import { useAvisos } from "@/components/ui/Avisos";
import { api, mensajeDeError } from "@/lib/api";
import {
  ANTECEDENTES,
  claveValor,
  conSigno,
  fechaHora,
  hayRefraccion,
  NOMBRE_OJO,
  TIPOS_REFRACCION,
  type FichaConsulta,
  type Refraccion,
} from "@/lib/clinica";
import { Fotos } from "./Fotos";

/** Consulta en solo lectura: cerrada, o borrador de otro profesional. Con notas, fotos y receta. */
export function VistaConsulta({ ficha, alCambiar }: { ficha: FichaConsulta; alCambiar: (f: FichaConsulta) => void }) {
  const { puede } = useSesion();
  const avisos = useAvisos();
  const [nota, setNota] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [errorNota, setErrorNota] = useState<string | null>(null);
  const valores = new Map(ficha.valores.map((v) => [claveValor(v.seccion, v.campo, v.ojo), v.valor]));
  const cerrada = ficha.estado === "cerrada";

  async function agregarNota() {
    setErrorNota(null);
    if (!nota.trim()) return setErrorNota("Escribe la nota");
    setEnviando(true);
    try {
      alCambiar(await api.post<FichaConsulta>(`/consultas/${ficha.id}/notas`, { texto: nota }));
      setNota("");
      avisos.mostrar({ tipo: "exito", mensaje: "Nota agregada." });
    } catch (e) {
      setErrorNota(mensajeDeError(e));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="pila">
      <Bloque titulo="Motivo de consulta">
        <p className="texto-clinico">{ficha.motivo}</p>
      </Bloque>

      <Bloque titulo="Antecedentes">
        <dl className="datos-lista">
          {ANTECEDENTES.map(({ clave, titulo }) => (
            <div key={clave} className="dato">
              <dt>{titulo}</dt>
              <dd className="texto-clinico">{ficha.antecedentes[clave] ?? "—"}</dd>
            </div>
          ))}
        </dl>
      </Bloque>

      <Bloque titulo="Evaluaciones">
        {ficha.secciones
          .filter((s) => s.campos.some((c) => (c.ojos ?? [null]).some((o) => valores.has(claveValor(s.clave, c.clave, o)))))
          .map((s) => (
            <div key={s.clave} className="seccion-clinica">
              <h3>{s.titulo}</h3>
              <div className="tabla-caja">
                <table className="tabla tabla-ojos">
                  <thead>
                    <tr>
                      <th scope="col">Campo</th>
                      <th scope="col">{NOMBRE_OJO.od}</th>
                      <th scope="col">{NOMBRE_OJO.oi}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {s.campos.map((c) => (
                      <tr key={c.clave}>
                        <td>
                          {c.etiqueta}
                          {c.unidad ? ` (${c.unidad})` : ""}
                        </td>
                        {(c.ojos ?? [null]).map((ojo) => (
                          <td key={ojo ?? "general"} colSpan={ojo === null ? 2 : 1} className="texto-clinico">
                            {valores.get(claveValor(s.clave, c.clave, ojo)) ?? "—"}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        {ficha.valores.length === 0 && (
          <p className="texto-suave" style={{ margin: 0 }}>
            Sin evaluaciones registradas.
          </p>
        )}
      </Bloque>

      <Bloque titulo="Refracción">
        {TIPOS_REFRACCION.filter(({ clave }) => hayRefraccion(ficha.refracciones[clave])).map(({ clave, titulo }) => (
          <div key={clave} className="seccion-clinica">
            <h3>{titulo}</h3>
            <TablaRefraccion r={ficha.refracciones[clave]!} final={clave === "final"} />
          </div>
        ))}
        {!TIPOS_REFRACCION.some(({ clave }) => hayRefraccion(ficha.refracciones[clave])) && (
          <p className="texto-suave" style={{ margin: 0 }}>
            Sin refracción registrada.
          </p>
        )}
      </Bloque>

      <Bloque titulo="Diagnóstico, tratamiento y control">
        <dl className="datos-lista">
          <div className="dato">
            <dt>Diagnóstico</dt>
            <dd className="texto-clinico">{ficha.diagnostico ?? "—"}</dd>
          </div>
          <div className="dato">
            <dt>Tratamiento</dt>
            <dd className="texto-clinico">{ficha.tratamiento ?? "—"}</dd>
          </div>
          <div className="dato">
            <dt>Control</dt>
            <dd className="texto-clinico">{ficha.control ?? "—"}</dd>
          </div>
        </dl>
      </Bloque>

      {cerrada && (
        <Bloque titulo="Notas posteriores">
          {ficha.notas.length === 0 ? (
            <p className="texto-suave" style={{ margin: 0 }}>
              Sin notas. La consulta cerrada no se edita: las aclaraciones se agregan como nota.
            </p>
          ) : (
            <ul className="lista-notas">
              {ficha.notas.map((n) => (
                <li key={n.id}>
                  <p className="texto-clinico">{n.texto}</p>
                  <span className="pie-meta">
                    {n.usuario} · {fechaHora(n.creado_en)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {puede("clinica.registrar") && (
            <div className={`campo${errorNota ? " campo-con-error" : ""}`} style={{ marginTop: 12 }}>
              <label htmlFor={`nota-${ficha.id}`}>Nueva nota</label>
              <textarea id={`nota-${ficha.id}`} value={nota} maxLength={4000} onChange={(e) => setNota(e.target.value)} aria-invalid={errorNota ? true : undefined} />
              {errorNota && <span className="campo-error">{errorNota}</span>}
              <div className="botones-fila" style={{ marginTop: 8 }}>
                <button type="button" className="btn btn-borde" onClick={agregarNota} disabled={enviando}>
                  {enviando ? "Agregando…" : "Agregar nota"}
                </button>
              </div>
            </div>
          )}
        </Bloque>
      )}

      <section className="tarjeta">
        <Fotos ficha={ficha} alCambiar={alCambiar} />
      </section>
    </div>
  );
}

function Bloque({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="tarjeta" aria-label={titulo}>
      <h2 className="subtitulo-formulario">{titulo}</h2>
      {children}
    </section>
  );
}

export function TablaRefraccion({ r, final }: { r: Refraccion; final: boolean }) {
  const fila = (ojo: "od" | "oi") => (
    <tr>
      <td>{ojo.toUpperCase()}</td>
      <td>{conSigno(r[`esfera_${ojo}`]) || "—"}</td>
      <td>{conSigno(r[`cilindro_${ojo}`]) || "—"}</td>
      <td>{r[`eje_${ojo}`] !== null ? `${r[`eje_${ojo}`]}°` : "—"}</td>
      {final && <td>{conSigno(r[`add_${ojo}`]) || "—"}</td>}
      {final && <td>{r[`dip_${ojo}`]?.toFixed(1) ?? "—"}</td>}
    </tr>
  );
  return (
    <>
      <div className="tabla-caja">
        <table className="tabla tabla-ojos">
          <thead>
            <tr>
              <th scope="col">Ojo</th>
              <th scope="col">Esfera</th>
              <th scope="col">Cilindro</th>
              <th scope="col">Eje</th>
              {final && <th scope="col">ADD</th>}
              {final && <th scope="col">DIP (mm)</th>}
            </tr>
          </thead>
          <tbody>
            {fila("od")}
            {fila("oi")}
          </tbody>
        </table>
      </div>
      {final && r.dip_total !== null && (
        <p style={{ margin: "8px 0 0" }}>
          <strong>DIP total:</strong> {r.dip_total.toFixed(1)} mm
        </p>
      )}
    </>
  );
}
