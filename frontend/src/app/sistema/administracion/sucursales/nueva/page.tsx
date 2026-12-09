"use client";

import { useRouter } from "next/navigation";
import { FormularioSucursal } from "@/components/administracion/FormularioSucursal";
import { SinAcceso } from "@/components/sistema/SinAcceso";
import { useSesion } from "@/components/sistema/SesionProvider";
import { useAvisos } from "@/components/ui/Avisos";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";

export default function NuevaSucursalPage() {
  const { puede, recargarSesion } = useSesion();
  const router = useRouter();
  const avisos = useAvisos();
  if (!puede("sucursales.administrar")) return <SinAcceso seccion="Nueva sucursal o campaña" />;

  return (
    <>
      <EncabezadoPagina
        titulo="Nueva sucursal o campaña"
        migas={[{ texto: "Inicio", href: "/sistema" }, { texto: "Administración", href: "/sistema/administracion" }, { texto: "Sucursales y campañas", href: "/sistema/administracion/sucursales" }, { texto: "Nueva sucursal o campaña" }]}
      />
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
