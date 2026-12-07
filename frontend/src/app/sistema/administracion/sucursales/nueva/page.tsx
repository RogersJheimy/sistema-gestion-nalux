"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormularioSucursal } from "@/components/administracion/FormularioSucursal";
import { SinAcceso } from "@/components/sistema/SinAcceso";
import { useSesion } from "@/components/sistema/SesionProvider";
import { useAvisos } from "@/components/ui/Avisos";

export default function NuevaSucursalPage() {
  const { puede, recargarSesion } = useSesion();
  const router = useRouter();
  const avisos = useAvisos();
  if (!puede("sucursales.administrar")) return <SinAcceso seccion="Nueva sucursal o campaña" />;

  return (
    <>
      <div className="pagina-encabezado">
        <div>
          <Link href="/sistema/administracion/sucursales" className="enlace-volver">
            ← Sucursales y campañas
          </Link>
          <h1>Nueva sucursal o campaña</h1>
        </div>
      </div>
      <section className="tarjeta">
        <FormularioSucursal
          alCancelar={() => router.push("/sistema/administracion/sucursales")}
          alGuardar={(s) => {
            avisos.mostrar({ tipo: "exito", mensaje: `Se creó ${s.nombre}.` });
            recargarSesion(); // el administrador general la ve en su selector
            router.push("/sistema/administracion/sucursales");
          }}
        />
      </section>
    </>
  );
}
