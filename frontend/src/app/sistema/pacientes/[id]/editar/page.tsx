"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { FormularioPaciente } from "@/components/pacientes/FormularioPaciente";
import { SinAcceso } from "@/components/sistema/SinAcceso";
import { useSesion } from "@/components/sistema/SesionProvider";
import { useAvisos } from "@/components/ui/Avisos";
import { EstadoCarga, EstadoError } from "@/components/ui/Estados";
import { api, mensajeDeError } from "@/lib/api";
import { datosDesdeFicha, type PacienteFicha } from "@/lib/pacientes";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";

/** Editar datos del paciente (pacientes.editar). Se envían todos los datos; la API audita solo lo que cambió. */
export default function EditarPacientePage() {
  const { id } = useParams<{ id: string }>();
  const { puede } = useSesion();
  const router = useRouter();
  const avisos = useAvisos();
  const [paciente, setPaciente] = useState<PacienteFicha | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reintento, setReintento] = useState(0);
  const permitido = puede("pacientes.editar");

  useEffect(() => {
    if (!permitido) return;
    setError(null);
    api
      .get<PacienteFicha>(`/pacientes/${id}`)
      .then(setPaciente)
      .catch((e) => setError(mensajeDeError(e)));
  }, [id, permitido, reintento]);

  if (!permitido) return <SinAcceso seccion="Editar paciente" />;

  return (
    <>
      <EncabezadoPagina
        titulo="Editar paciente"
        migas={[{ texto: "Inicio", href: "/sistema" }, { texto: "Pacientes", href: "/sistema/pacientes" }, { texto: "Ficha del paciente", href: `/sistema/pacientes/${id}` }, { texto: "Editar paciente" }]}
      />
      <section className="tarjeta">
        {error ? (
          <EstadoError mensaje={error} alReintentar={() => setReintento((n) => n + 1)} />
        ) : !paciente ? (
          <EstadoCarga />
        ) : (
          <FormularioPaciente
            idPaciente={paciente.id}
            inicial={datosDesdeFicha(paciente)}
            alCancelar={() => router.push(`/sistema/pacientes/${id}`)}
            alGuardar={() => {
              avisos.mostrar({ tipo: "exito", mensaje: "Datos del paciente guardados." });
              router.push(`/sistema/pacientes/${id}`);
            }}
          />
        )}
      </section>
    </>
  );
}
