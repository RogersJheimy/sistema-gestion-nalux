"use client";

import { useState } from "react";
import { useAvisos } from "@/components/ui/Avisos";
import { ModalConfirmacion } from "@/components/ui/ModalConfirmacion";
import { api, ErrorApi, mensajeDeError } from "@/lib/api";
import {
  ANTECEDENTES,
  claveValor,
  FORMATO_CAMPO,
  formatoRefraccion,
  NOMBRE_OJO,
  refraccionATexto,
  TIPOS_REFRACCION,
  type Antecedentes,
  type CampoRefraccion,
  type FichaConsulta,
  type Ojo,
  type RefraccionTexto,
  type SeccionClinica,
  type TipoRefraccion,
} from "@/lib/clinica";
import { Fotos } from "./Fotos";

const PASOS = ["Motivo", "Antecedentes", "Evaluaciones", "Refracción", "Diagnóstico"] as const;

type Estado = {
  motivo: string;
  antecedentes: Record<keyof Antecedentes, string>;
  valores: Record<string, string>;
  refracciones: Record<TipoRefraccion, RefraccionTexto>;
  diagnostico: string;
  tratamiento: string;
  control: string;
};

function desdeFicha(f: FichaConsulta): Estado {
  return {
    motivo: f.motivo,
    antecedentes: {
      oculares: f.antecedentes.oculares ?? "",
      sistemicos: f.antecedentes.sistemicos ?? "",
      farmacologicos: f.antecedentes.farmacologicos ?? "",
      familiares: f.antecedentes.familiares ?? "",
    },
    valores: Object.fromEntries(f.valores.map((v) => [claveValor(v.seccion, v.campo, v.ojo), v.valor])),
    refracciones: {
      anterior: refraccionATexto(f.refracciones.anterior),
      autorrefractometria: refraccionATexto(f.refracciones.autorrefractometria),
      final: refraccionATexto(f.refracciones.final),
    },
    diagnostico: f.diagnostico ?? "",
    tratamiento: f.tratamiento ?? "",
    control: f.control ?? "",
  };
}

/** Lista plana de valores del formulario, en el mismo orden en que se envían (para ubicar errores por índice). */
function valoresAEnviar(secciones: SeccionClinica[], valores: Record<string, string>) {
  const lista: { clave: string; seccion: string; campo: string; ojo: Ojo | null; valor: string }[] = [];
  for (const s of secciones) {
    for (const c of s.campos) {
      for (const ojo of c.ojos ?? [null]) {
        const clave = claveValor(s.clave, c.clave, ojo);
        const valor = valores[clave]?.trim();
        if (valor) lista.push({ clave, seccion: s.clave, campo: c.clave, ojo, valor });
      }
    }
  }
  return lista;
}

const COLUMNAS_OJO: { campo: string; titulo: string; soloFinal?: boolean }[] = [
  { campo: "esfera", titulo: "Esfera" },
  { campo: "cilindro", titulo: "Cilindro" },
  { campo: "eje", titulo: "Eje (°)" },
  { campo: "add", titulo: "ADD", soloFinal: true },
  { campo: "dip", titulo: "DIP (mm)", soloFinal: true },
];

/**
 * Borrador de la consulta en 5 pasos. "Guardar" envía TODO el formulario (el backend reemplaza el
 * borrador); "Cerrar consulta" guarda y cierra: después ya no se edita.
 * Las validaciones son solo de formato, igual que en el backend (sin rangos, C13).
 */
export function FormularioConsulta({ ficha, alCambiar }: { ficha: FichaConsulta; alCambiar: (f: FichaConsulta) => void }) {
  const avisos = useAvisos();
  const [estado, setEstado] = useState<Estado>(() => desdeFicha(ficha));
  const [paso, setPaso] = useState(0);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [cambios, setCambios] = useState(false);
  const [confirmarCierre, setConfirmarCierre] = useState(false);

  const editar = (cambio: (e: Estado) => Estado) => {
    setEstado(cambio);
    setCambios(true);
  };

  /** Valida en el navegador; devuelve los errores por clave del formulario y el paso donde está el primero. */
  function validar(): { errores: Record<string, string>; paso: number | null } {
    const encontrados: Record<string, string> = {};
    let primero: number | null = null;
    const marcar = (clave: string, mensaje: string, enPaso: number) => {
      encontrados[clave] = mensaje;
      if (primero === null || enPaso < primero) primero = enPaso;
    };
    if (!estado.motivo.trim()) marcar("motivo", "El motivo de consulta es obligatorio", 0);
    for (const s of ficha.secciones) {
      for (const c of s.campos) {
        const formato = FORMATO_CAMPO[c.tipo];
        for (const ojo of c.ojos ?? [null]) {
          const clave = claveValor(s.clave, c.clave, ojo);
          const v = estado.valores[clave]?.trim();
          if (v && (v.length > formato.maximo || !formato.patron.test(v))) marcar(clave, formato.mensaje, 2);
        }
      }
    }
    for (const { clave: tipo } of TIPOS_REFRACCION) {
      for (const [campo, valor] of Object.entries(estado.refracciones[tipo]) as [CampoRefraccion, string][]) {
        const v = valor.trim();
        if (v && !formatoRefraccion(campo).patron.test(v)) marcar(`refracciones.${tipo}.${campo}`, formatoRefraccion(campo).mensaje, 3);
      }
    }
    return { errores: encontrados, paso: primero };
  }

  async function guardar(): Promise<boolean> {
    setErrorGeneral(null);
    const local = validar();
    setErrores(local.errores);
    if (local.paso !== null) {
      setPaso(local.paso);
      setErrorGeneral("Revisa los campos marcados.");
      return false;
    }
    const valores = valoresAEnviar(ficha.secciones, estado.valores);
    const refracciones = Object.fromEntries(
      TIPOS_REFRACCION.map(({ clave }) => {
        const r = { ...estado.refracciones[clave] };
        if (clave !== "final") for (const c of ["addOd", "addOi", "dipOd", "dipOi", "dipTotal"] as const) delete (r as Partial<RefraccionTexto>)[c];
        return [clave, r];
      }),
    );
    setGuardando(true);
    try {
      const actualizada = await api.patch<FichaConsulta>(`/consultas/${ficha.id}`, {
        motivo: estado.motivo,
        antecedentes: estado.antecedentes,
        valores: valores.map(({ seccion, campo, ojo, valor }) => ({ seccion, campo, ojo, valor })),
        refracciones,
        diagnostico: estado.diagnostico,
        tratamiento: estado.tratamiento,
        control: estado.control,
      });
      alCambiar(actualizada);
      setCambios(false);
      return true;
    } catch (e) {
      if (e instanceof ErrorApi && e.errores.length > 0) {
        // "valores.3.valor" → clave del campo en el formulario.
        const mapa: Record<string, string> = {};
        let enPaso = 4;
        for (const { campo, mensajes } of e.errores) {
          const indice = /^valores\.(\d+)\./.exec(campo);
          const clave = indice ? (valores[Number(indice[1])]?.clave ?? campo) : campo;
          mapa[clave] = mensajes[0];
          enPaso = Math.min(enPaso, indice ? 2 : campo.startsWith("refracciones") ? 3 : campo.startsWith("antecedentes") ? 1 : campo === "motivo" ? 0 : 4);
        }
        setErrores(mapa);
        setPaso(enPaso);
      }
      setErrorGeneral(mensajeDeError(e));
      return false;
    } finally {
      setGuardando(false);
    }
  }

  const textoArea = (clave: "motivo" | "diagnostico" | "tratamiento" | "control", etiqueta: string, maximo: number, requerido = false) => (
    <div className={`campo campo-ancho${errores[clave] ? " campo-con-error" : ""}`}>
      <label htmlFor={`${ficha.id}-${clave}`}>
        {etiqueta}
        {requerido && (
          <span className="obligatorio" aria-hidden="true">
            {" "}
            *
          </span>
        )}
      </label>
      <textarea
        id={`${ficha.id}-${clave}`}
        value={estado[clave]}
        maxLength={maximo}
        aria-invalid={errores[clave] ? true : undefined}
        onChange={(e) => editar((s) => ({ ...s, [clave]: e.target.value }))}
      />
      {errores[clave] && <span className="campo-error">{errores[clave]}</span>}
    </div>
  );

  return (
    <>
      <nav aria-label="Pasos de la consulta">
        <ol className="pasos">
          {PASOS.map((titulo, i) => (
            <li key={titulo}>
              <button type="button" className="paso" aria-current={paso === i ? "step" : undefined} onClick={() => setPaso(i)}>
                {titulo}
              </button>
            </li>
          ))}
        </ol>
      </nav>

      <section className="tarjeta" aria-label={PASOS[paso]}>
        {paso === 0 && <div className="formulario-grilla">{textoArea("motivo", "Motivo de consulta", 2000, true)}</div>}

        {paso === 1 && (
          <div className="formulario-grilla">
            <p className="texto-suave campo-ancho m-0 fs-md">
              Se copian de la última consulta del paciente: actualiza solo lo que cambió.
            </p>
            {ANTECEDENTES.map(({ clave, titulo }) => (
              <div key={clave} className="campo campo-doble">
                <label htmlFor={`${ficha.id}-ant-${clave}`}>{titulo}</label>
                <textarea
                  id={`${ficha.id}-ant-${clave}`}
                  value={estado.antecedentes[clave]}
                  maxLength={4000}
                  onChange={(e) => editar((s) => ({ ...s, antecedentes: { ...s.antecedentes, [clave]: e.target.value } }))}
                />
              </div>
            ))}
          </div>
        )}

        {paso === 2 &&
          ficha.secciones.map((s) => (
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
                          {c.ayuda && <span className="pie-meta">{c.ayuda}</span>}
                        </td>
                        {(c.ojos ?? [null]).map((ojo) => {
                          const clave = claveValor(s.clave, c.clave, ojo);
                          const etiqueta = `${s.titulo} · ${c.etiqueta}${ojo ? ` ${NOMBRE_OJO[ojo]}` : ""}`;
                          const props = {
                            "aria-label": etiqueta,
                            "aria-invalid": errores[clave] ? true : undefined,
                            value: estado.valores[clave] ?? "",
                            maxLength: FORMATO_CAMPO[c.tipo].maximo,
                            onChange: (e: { target: { value: string } }) => editar((st) => ({ ...st, valores: { ...st.valores, [clave]: e.target.value } })),
                          };
                          return (
                            <td key={ojo ?? "general"} colSpan={ojo === null ? 2 : 1}>
                              {c.tipo === "texto_largo" ? (
                                <textarea {...props} />
                              ) : (
                                <input {...props} inputMode={c.tipo === "decimal" ? "decimal" : c.tipo === "eje" ? "numeric" : undefined} />
                              )}
                              {errores[clave] && <span className="campo-error">{errores[clave]}</span>}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}

        {paso === 3 &&
          TIPOS_REFRACCION.map(({ clave: tipo, titulo }) => {
            const columnas = COLUMNAS_OJO.filter((c) => !c.soloFinal || tipo === "final");
            return (
              <div key={tipo} className="seccion-clinica">
                <h3>{titulo}</h3>
                {tipo === "anterior" && (
                  <p className="texto-suave m-0 fs-sm">
                    Copiada de la refracción final de la última consulta cerrada, si la hay.
                  </p>
                )}
                <div className="tabla-caja">
                  <table className="tabla tabla-ojos">
                    <thead>
                      <tr>
                        <th scope="col">Ojo</th>
                        {columnas.map((c) => (
                          <th key={c.campo} scope="col">
                            {c.titulo}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {(["Od", "Oi"] as const).map((ojo) => (
                        <tr key={ojo}>
                          <td>{ojo.toUpperCase()}</td>
                          {columnas.map((c) => {
                            const campo = `${c.campo}${ojo}` as CampoRefraccion;
                            const clave = `refracciones.${tipo}.${campo}`;
                            return (
                              <td key={campo}>
                                <input
                                  aria-label={`${titulo} · ${c.titulo} ${ojo.toUpperCase()}`}
                                  aria-invalid={errores[clave] ? true : undefined}
                                  inputMode={c.campo === "eje" ? "numeric" : "decimal"}
                                  value={estado.refracciones[tipo][campo]}
                                  onChange={(e) =>
                                    editar((s) => ({ ...s, refracciones: { ...s.refracciones, [tipo]: { ...s.refracciones[tipo], [campo]: e.target.value } } }))
                                  }
                                />
                                {errores[clave] && <span className="campo-error">{errores[clave]}</span>}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {tipo === "final" && (
                  <div className={`campo${errores["refracciones.final.dipTotal"] ? " campo-con-error" : ""}`} style={{ maxWidth: 220 }}>
                    <label htmlFor={`${ficha.id}-dip-total`}>DIP total (mm, opcional)</label>
                    <input
                      id={`${ficha.id}-dip-total`}
                      inputMode="decimal"
                      value={estado.refracciones.final.dipTotal}
                      aria-invalid={errores["refracciones.final.dipTotal"] ? true : undefined}
                      onChange={(e) => editar((s) => ({ ...s, refracciones: { ...s.refracciones, final: { ...s.refracciones.final, dipTotal: e.target.value } } }))}
                    />
                    {errores["refracciones.final.dipTotal"] && <span className="campo-error">{errores["refracciones.final.dipTotal"]}</span>}
                  </div>
                )}
              </div>
            );
          })}

        {paso === 4 && (
          <>
            <div className="formulario-grilla">
              {textoArea("diagnostico", "Diagnóstico", 4000)}
              {textoArea("tratamiento", "Tratamiento", 4000)}
              {textoArea("control", "Control", 2000)}
            </div>
            <div style={{ marginTop: 20 }}>
              <Fotos ficha={ficha} alCambiar={alCambiar} />
            </div>
          </>
        )}

        {errorGeneral && (
          <p className="mensaje-error mt-4" role="alert">
            {errorGeneral}
          </p>
        )}

        <div className="barra-pasos">
          <div className="botones-fila">
            <button type="button" className="btn btn-borde" disabled={paso === 0} onClick={() => setPaso((p) => p - 1)}>
              Anterior
            </button>
            <button type="button" className="btn btn-borde" disabled={paso === PASOS.length - 1} onClick={() => setPaso((p) => p + 1)}>
              Siguiente
            </button>
          </div>
          <div className="botones-fila">
            <button
              type="button"
              className="btn btn-principal"
              disabled={guardando}
              onClick={async () => {
                if (await guardar()) avisos.mostrar({ tipo: "exito", mensaje: "Borrador guardado." });
              }}
            >
              {guardando ? "Guardando…" : cambios ? "Guardar borrador" : "Guardado"}
            </button>
          </div>
        </div>
        <div className="barra-cierre">
          <p className="texto-suave m-0 fs-sm">Al cerrar la consulta se genera la medida y ya no se edita; después solo admite notas.</p>
          <button type="button" className="btn btn-confirmar" disabled={guardando} onClick={() => setConfirmarCierre(true)}>
            Cerrar consulta
          </button>
        </div>
      </section>

      <ModalConfirmacion
        abierto={confirmarCierre}
        titulo="¿Cerrar la consulta?"
        textoConfirmar="Guardar y cerrar"
        alCancelar={() => setConfirmarCierre(false)}
        alConfirmar={async () => {
          if (!(await guardar())) {
            setConfirmarCierre(false);
            return;
          }
          const cerrada = await api.post<FichaConsulta>(`/consultas/${ficha.id}/cerrar`);
          setConfirmarCierre(false);
          alCambiar(cerrada);
          avisos.mostrar({ tipo: "exito", mensaje: cerrada.medida_id ? "Consulta cerrada. La refracción final quedó como medida del paciente." : "Consulta cerrada." });
        }}
      >
        <p className="m-0">
          Se guarda lo que escribiste y la consulta queda cerrada: ya no se podrá editar, solo agregar notas y fotos. Si tiene refracción final, queda como
          medida del paciente.
        </p>
      </ModalConfirmacion>
    </>
  );
}
