"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormularioProducto } from "@/components/inventario/FormularioProducto";
import { SinAcceso } from "@/components/sistema/SinAcceso";
import { useSesion } from "@/components/sistema/SesionProvider";
import { useAvisos } from "@/components/ui/Avisos";

/** Nuevo producto con sus variantes (inventario.editar). El stock inicial entra en la sucursal activa. */
export default function NuevoProductoPage() {
  const { puede } = useSesion();
  const router = useRouter();
  const avisos = useAvisos();

  if (!puede("inventario.editar")) return <SinAcceso seccion="Nuevo producto" />;

  return (
    <>
      <div className="pagina-encabezado">
        <div>
          <Link href="/sistema/inventario" className="enlace-volver">
            ← Inventario
          </Link>
          <h1>Nuevo producto</h1>
        </div>
      </div>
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
