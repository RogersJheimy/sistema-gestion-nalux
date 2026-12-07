"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useSesion } from "@/components/sistema/SesionProvider";
import { EstadoCarga, EstadoVacio } from "@/components/ui/Estados";
import { Campo, ErrorFormulario, useFormulario } from "@/components/ui/Formulario";
import { api, type Pagina } from "@/lib/api";
import type { FichaConsulta } from "@/lib/clinica";
import { textoEdad, type PacienteListado } from "@/lib/pacientes";

type Valores = { motivo: string };

/** Nueva consulta: elegir paciente (o venir desde su ficha) y escribir el motivo. Se crea un borrador. */
export default function NuevaConsultaPage() {
  return (
    <Suspense fallback={<EstadoCarga />}>
      <NuevaConsulta />
    </Suspense>
  );
}

function NuevaConsulta() {
  const router = useRouter();
  const parametros = useSearchParams();
  const { puede, sucursalActiva } = useSesion();
  const [paciente, setPaciente] = useState<PacienteListado | null>(null);
  const [busqueda, setBusqueda] = useState("");
  const [resultados, setResultados] = useState<PacienteListado[] | null>(null);
  const [errorPaciente, setErrorPaciente] = useState<string | null>(null);

  // Desde la ficha del paciente: ?paciente=<id>
  const pacienteInicial = parametros.get("paciente");
  useEffect(() => {
    if (!pacienteInicial) return;
    api
      .get<PacienteListado>(`/pacientes/${pacienteInicial}`)
      .then(setPaciente)
      .catch(() => setPaciente(null));
  }, [pacienteInicial]);

  useEffect(() => {
    const texto = busqueda.trim();
    if (texto.length < 2) {
      setResultados(null);
      return;
    }
    const control = new AbortController();
    const espera = window.setTimeout(() => {
      api
        .get<Pagina<PacienteListado>>("/pacientes", { consulta: { busqueda: texto, tamano: 8 }, senal: control.signal })
        .then((r) => setResultados(r.datos))
        .catch(() => undefined);
    }, 250);
    return () => {
      window.clearTimeout(espera);
      control.abort();
    };
  }, [busqueda]);

  const f = useFormulario<Valores>({
    inicial: { motivo: "" },
    validar: (v) => ({ motivo: v.motivo.trim() ? undefined : "El motivo de consulta es obligatorio" }),
    alEnviar: async (v) => {
      if (!paciente) {
        setErrorPaciente("Elige el paciente");
        throw new Error("Elige el paciente");
      }
      const consulta = await api.post<FichaConsulta>("/consultas", { pacienteId: paciente.id, motivo: v.motivo });
      router.push(`/sistema/consulta-clinica/${consulta.id}`);
    },
  });

  if (!puede("clinica.registrar")) {
    return <EstadoVacio icono="candado" titulo="Sin permiso" descripcion="Para registrar consultas necesitas el permiso «Registrar consultas clínicas»." />;
  }

  return (
    <>
      <div className="pagina-encabezado">
        <div>
          <Link href="/sistema/consulta-clinica" className="enlace-volver">
            ← Consulta clínica
          </Link>
          <h1>Nueva consulta</h1>
          <p className="texto-suave" style={{ margin: "6px 0 0", fontSize: 14 }}>
            Se registra en {sucursalActiva ? <strong>{sucursalActiva.nombre}</strong> : "la sucursal activa"}. Los antecedentes y la última refracción
            final del paciente se copian para que solo actualices lo que cambió.
          </p>
        </div>
      </div>

      <form className="tarjeta formulario-grilla" onSubmit={f.enviar} noValidate>
        <div className="campo campo-ancho">
          <span className="campo-etiqueta">
            Paciente <span className="obligatorio" aria-hidden="true">*</span>
          </span>
          {paciente ? (
            <div className="botones-fila" style={{ alignItems: "center" }}>
              <strong>
                {paciente.apellidos}, {paciente.nombres}
              </strong>
              <span className="texto-suave">
                {paciente.ci ? `C.I. ${paciente.ci} · ` : ""}
                {textoEdad(paciente.edad)}
              </span>
              <button type="button" className="btn btn-borde btn-compacto" onClick={() => setPaciente(null)}>
                Cambiar
              </button>
            </div>
          ) : (
            <>
              <input
                type="search"
                className="buscador"
                aria-label="Buscar paciente"
                placeholder="Nombre, apellido o C.I. (al menos 2 letras)"
                value={busqueda}
                onChange={(e) => {
                  setBusqueda(e.target.value);
                  setErrorPaciente(null);
                }}
                aria-invalid={errorPaciente ? true : undefined}
              />
              {resultados && (
                <ul className="lista-notas" aria-label="Pacientes encontrados" style={{ marginTop: 8 }}>
                  {resultados.length === 0 && <li className="texto-suave">Sin resultados. Revisa el nombre o regístralo en Pacientes.</li>}
                  {resultados.map((p) => (
                    <li key={p.id}>
                      <button type="button" className="btn btn-borde btn-compacto" onClick={() => setPaciente(p)}>
                        Elegir
                      </button>{" "}
                      {p.apellidos}, {p.nombres}
                      <span className="texto-suave">
                        {p.ci ? ` · C.I. ${p.ci}` : ""} · {textoEdad(p.edad)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
          {errorPaciente && <span className="campo-error">{errorPaciente}</span>}
        </div>

        <Campo etiqueta="Motivo de consulta" error={f.errores.motivo} requerido className="campo-ancho">
          <textarea value={f.valores.motivo} maxLength={2000} onChange={(e) => f.cambiar("motivo", e.target.value)} />
        </Campo>

        <div className="formulario-pie">
          <ErrorFormulario>{f.errorGeneral}</ErrorFormulario>
          <div className="botones-fila">
            <button type="submit" className="btn btn-principal" disabled={f.enviando}>
              {f.enviando ? "Creando…" : "Empezar consulta"}
            </button>
            <Link href="/sistema/consulta-clinica" className="btn btn-borde">
              Cancelar
            </Link>
          </div>
        </div>
      </form>
    </>
  );
}
