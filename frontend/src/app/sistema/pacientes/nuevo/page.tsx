"use client";

import { useRouter } from "next/navigation";
import { FormularioPaciente } from "@/components/pacientes/FormularioPaciente";
import { SinAcceso } from "@/components/sistema/SinAcceso";
import { useSesion } from "@/components/sistema/SesionProvider";
import { useAvisos } from "@/components/ui/Avisos";
import { DATOS_VACIOS } from "@/lib/pacientes";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";

/** Registrar paciente (pacientes.crear). La sucursal de registro es la sucursal activa. */
export default function NuevoPacientePage() {
  const { puede } = useSesion();
  const router = useRouter();
  const avisos = useAvisos();

  if (!puede("pacientes.crear")) return <SinAcceso seccion="Registrar paciente" />;

  return (
    <>
      <EncabezadoPagina
        titulo="Nuevo paciente"
        migas={[{ texto: "Inicio", href: "/sistema" }, { texto: "Pacientes", href: "/sistema/pacientes" }, { texto: "Nuevo paciente" }]}
      />
      <section className="tarjeta">
        <FormularioPaciente
          inicial={DATOS_VACIOS}
          alCancelar={() => router.push("/sistema/pacientes")}
          alGuardar={(p) => {
            avisos.mostrar({ tipo: "exito", mensaje: `Paciente ${p.nombres} ${p.apellidos} registrado.` });
            router.push(`/sistema/pacientes/${p.id}`);
          }}
        />
      </section>
    </>
  );
}
