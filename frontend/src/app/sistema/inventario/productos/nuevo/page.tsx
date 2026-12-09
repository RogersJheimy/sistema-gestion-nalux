"use client";

import { useRouter } from "next/navigation";
import { FormularioProducto } from "@/components/inventario/FormularioProducto";
import { SinAcceso } from "@/components/sistema/SinAcceso";
import { useSesion } from "@/components/sistema/SesionProvider";
import { useAvisos } from "@/components/ui/Avisos";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";

/** Nuevo producto con sus variantes (inventario.editar). El stock inicial entra en la sucursal activa. */
export default function NuevoProductoPage() {
  const { puede } = useSesion();
  const router = useRouter();
  const avisos = useAvisos();

  if (!puede("inventario.editar")) return <SinAcceso seccion="Nuevo producto" />;

  return (
    <>
      <EncabezadoPagina
        titulo="Nuevo producto"
        migas={[{ texto: "Inicio", href: "/sistema" }, { texto: "Inventario", href: "/sistema/inventario" }, { texto: "Nuevo producto" }]}
      />
      <section className="tarjeta">
        <FormularioProducto
          alCancelar={() => router.push("/sistema/inventario")}
          alGuardar={(p) => {
            avisos.mostrar({ tipo: "exito", mensaje: `Producto ${p.codigo_modelo} creado con ${p.variantes.length} variante(s).` });
            router.push(`/sistema/inventario/productos/${p.id}`);
          }}
        />
      </section>
    </>
  );
}
