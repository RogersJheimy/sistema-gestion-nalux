"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormularioPlantilla } from "@/components/administracion/FormularioPlantilla";
import { SinAcceso } from "@/components/sistema/SinAcceso";
import { useSesion } from "@/components/sistema/SesionProvider";
import { useAvisos } from "@/components/ui/Avisos";

export default function NuevaPlantillaPage() {
  const { puede } = useSesion();
  const router = useRouter();
  const avisos = useAvisos();
  if (!puede("usuarios.administrar")) return <SinAcceso seccion="Nueva plantilla" />;

  return (
    <>
      <div className="pagina-encabezado">
        <div>
          <Link href="/sistema/administracion/plantillas" className="enlace-volver">
            ← Plantillas de rol
          </Link>
          <h1>Nueva plantilla</h1>
        </div>
      </div>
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
