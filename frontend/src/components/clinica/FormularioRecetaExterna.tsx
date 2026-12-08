"use client";

import { useState, type FormEvent } from "react";
import { api, ErrorApi, mensajeDeError } from "@/lib/api";

type Ojo = { esfera: string; cilindro: string; eje: string; add: string; dip: string };
const OJO: Ojo = { esfera: "", cilindro: "", eje: "", add: "", dip: "" };
const FORMATO_DIOPTRIAS = /^[+-]?\d{1,3}([.,]\d{1,2})?$/;
const FORMATO_EJE = /^\d{1,3}$/;
const FORMATO_DIP = /^\d{1,3}([.,]\d)?$/;

/** Fecha de hoy en La Paz (AAAA-MM-DD) para el máximo del selector. */
const hoyLaPaz = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" }).format(new Date());

/**
 * Receta externa (H7, P3): la medida que trae un paciente de otro profesional. Se guarda como medida
 * con origen "receta externa": aparece en la historia clínica y el cotizador la puede usar. No se edita:
 * si se cargó mal, se anula y se registra de nuevo. Solo validación de formato (sin rangos, C13).
 */
export function FormularioRecetaExterna({ pacienteId, alGuardar, alCancelar }: { pacienteId: string; alGuardar: () => void; alCancelar: () => void }) {
  const [od, setOd] = useState<Ojo>(OJO);
  const [oi, setOi] = useState<Ojo>(OJO);
  const [dipTotal, setDipTotal] = useState("");
  const [fechaReceta, setFechaReceta] = useState("");
  const [emitidaPor, setEmitidaPor] = useState("");
  const [notas, setNotas] = useState("");
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const hoy = hoyLaPaz();

  function cambiar(lado: "od" | "oi", campo: keyof Ojo, valor: string) {
    (lado === "od" ? setOd : setOi)((o) => ({ ...o, [campo]: valor }));
    const clave = `${campo === "add" ? "add" : campo === "dip" ? "dip" : campo}${lado === "od" ? "Od" : "Oi"}`;
    setErrores((e) => ({ ...e, [clave]: "" }));
  }

  function validar() {
    const e: Record<string, string> = {};
    if (!fechaReceta) e.fechaReceta = "La fecha de la receta es obligatoria";
    else if (fechaReceta > hoy) e.fechaReceta = "No puede ser futura";
    for (const [sufijo, o] of [
      ["Od", od],
      ["Oi", oi],
    ] as const) {
      if (o.esfera.trim() && !FORMATO_DIOPTRIAS.test(o.esfera.trim())) e[`esfera${sufijo}`] = "Ej. -1.25";
      if (o.cilindro.trim() && !FORMATO_DIOPTRIAS.test(o.cilindro.trim())) e[`cilindro${sufijo}`] = "Ej. -0.75";
      if (o.eje.trim() && !FORMATO_EJE.test(o.eje.trim())) e[`eje${sufijo}`] = "Entero";
      if (o.add.trim() && !FORMATO_DIOPTRIAS.test(o.add.trim())) e[`add${sufijo}`] = "Ej. +2.00";
      if (o.dip.trim() && !FORMATO_DIP.test(o.dip.trim())) e[`dip${sufijo}`] = "Ej. 31.5";
    }
    if (dipTotal.trim() && !FORMATO_DIP.test(dipTotal.trim())) e.dipTotal = "Ej. 62.5";
    const algun = [od, oi].some((o) => Object.values(o).some((v) => v.trim())) || dipTotal.trim();
    if (!algun) e.esferaOd = "Ingresa al menos un valor de la receta";
    return e;
  }

  async function enviar(ev: FormEvent) {
    ev.preventDefault();
    const e = validar();
    setErrores(e);
    setErrorGeneral(Object.keys(e).length ? "Revisa los campos marcados." : null);
    if (Object.keys(e).length) return;
    setEnviando(true);
    try {
      const t = (v: string) => v.trim() || null;
      await api.post(`/pacientes/${pacienteId}/medidas`, {
        fechaReceta,
        emitidaPor: t(emitidaPor),
        notas: t(notas),
        esferaOd: t(od.esfera),
        cilindroOd: t(od.cilindro),
        ejeOd: t(od.eje),
        addOd: t(od.add),
        dipOd: t(od.dip),
        esferaOi: t(oi.esfera),
        cilindroOi: t(oi.cilindro),
        ejeOi: t(oi.eje),
        addOi: t(oi.add),
        dipOi: t(oi.dip),
        dipTotal: t(dipTotal),
      });
      alGuardar();
    } catch (err) {
      if (err instanceof ErrorApi && err.errores.length) setErrores(err.porCampo());
      setErrorGeneral(mensajeDeError(err));
    } finally {
      setEnviando(false);
    }
  }

  const celda = (lado: "od" | "oi", campo: keyof Ojo, etiqueta: string) => {
    const valor = (lado === "od" ? od : oi)[campo];
    const error = errores[`${campo}${lado === "od" ? "Od" : "Oi"}`];
    return (
      <td>
        <input
          aria-label={`${etiqueta} ${lado.toUpperCase()}`}
          inputMode={campo === "eje" ? "numeric" : "decimal"}
          value={valor}
          maxLength={campo === "eje" ? 3 : 7}
          onChange={(e) => cambiar(lado, campo, e.target.value)}
          aria-invalid={error ? true : undefined}
        />
        {error && <span className="campo-error">{error}</span>}
      </td>
    );
  };

  return (
    <form className="pila" onSubmit={enviar} noValidate>
      <div className="formulario-grilla">
        <div className="campo">
          <label htmlFor="receta-fecha">
            Fecha de la receta <span className="obligatorio" aria-hidden="true">*</span>
          </label>
          <input
            id="receta-fecha"
            type="date"
            value={fechaReceta}
            max={hoy}
            onChange={(e) => {
              setFechaReceta(e.target.value);
              setErrores((x) => ({ ...x, fechaReceta: "" }));
            }}
            aria-invalid={errores.fechaReceta ? true : undefined}
          />
          {errores.fechaReceta && <span className="campo-error">{errores.fechaReceta}</span>}
        </div>
        <div className="campo campo-doble">
          <label htmlFor="receta-emitida">Emitida por (opcional)</label>
          <input id="receta-emitida" value={emitidaPor} maxLength={150} placeholder="Profesional o consultorio" onChange={(e) => setEmitidaPor(e.target.value)} />
          {errores.emitidaPor && <span className="campo-error">{errores.emitidaPor}</span>}
        </div>
      </div>
      <div className="tabla-caja">
        <table className="tabla tabla-ojos">
          <caption className="solo-lector">Valores de la receta por ojo</caption>
          <thead>
            <tr>
              <th scope="col">Ojo</th>
              <th scope="col">Esfera</th>
              <th scope="col">Cilindro</th>
              <th scope="col">Eje</th>
              <th scope="col">ADD</th>
              <th scope="col">DIP</th>
            </tr>
          </thead>
          <tbody>
            {(["od", "oi"] as const).map((lado) => (
              <tr key={lado}>
                <th scope="row">{lado === "od" ? "OD" : "OI"}</th>
                {celda(lado, "esfera", "Esfera")}
                {celda(lado, "cilindro", "Cilindro")}
                {celda(lado, "eje", "Eje")}
                {celda(lado, "add", "ADD")}
                {celda(lado, "dip", "DIP")}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="formulario-grilla">
        <div className="campo">
          <label htmlFor="receta-dip">DIP total (opcional)</label>
          <input
            id="receta-dip"
            inputMode="decimal"
            value={dipTotal}
            maxLength={5}
            onChange={(e) => setDipTotal(e.target.value)}
            aria-invalid={errores.dipTotal ? true : undefined}
          />
          {errores.dipTotal && <span className="campo-error">{errores.dipTotal}</span>}
        </div>
        <div className="campo campo-doble">
          <label htmlFor="receta-notas">Notas (opcional)</label>
          <textarea id="receta-notas" value={notas} maxLength={2000} rows={2} onChange={(e) => setNotas(e.target.value)} />
        </div>
      </div>
      {errorGeneral && (
        <p className="mensaje-error" role="alert">
          {errorGeneral}
        </p>
      )}
      <div className="botones-fila">
        <button type="submit" className="btn btn-principal" disabled={enviando}>
          {enviando ? "Guardando…" : "Guardar receta"}
        </button>
        <button type="button" className="btn btn-borde" onClick={alCancelar} disabled={enviando}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
