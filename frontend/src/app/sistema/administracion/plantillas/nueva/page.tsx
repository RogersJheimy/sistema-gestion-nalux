"use client";

import { useRouter } from "next/navigation";
import { FormularioPlantilla } from "@/components/administracion/FormularioPlantilla";
import { SinAcceso } from "@/components/sistema/SinAcceso";
import { useSesion } from "@/components/sistema/SesionProvider";
import { useAvisos } from "@/components/ui/Avisos";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";

export default function NuevaPlantillaPage() {
  const { puede } = useSesion();
  const router = useRouter();
  const avisos = useAvisos();
  if (!puede("usuarios.administrar")) return <SinAcceso seccion="Nueva plantilla" />;

  return (
    <>
      <EncabezadoPagina
        titulo="Nueva plantilla"
        migas={[{ texto: "Inicio", href: "/sistema" }, { texto: "Administración", href: "/sistema/administracion" }, { texto: "Plantillas de rol", href: "/sistema/administracion/plantillas" }, { texto: "Nueva plantilla" }]}
      />
      <section className="tarjeta">
        <FormularioPlantilla
          alCancelar={() => router.push("/sistema/administracion/plantillas")}
          alGuardar={(p) => {
            avisos.mostrar({ tipo: "exito", mensaje: `Plantilla ${p.nombre} creada.` });
            router.push("/sistema/administracion/plantillas");
          }}
        />
      </section>
    </>
  );
}
