"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { FormularioProducto } from "@/components/inventario/FormularioProducto";
import { SinAcceso } from "@/components/sistema/SinAcceso";
import { useSesion } from "@/components/sistema/SesionProvider";
import { useAvisos } from "@/components/ui/Avisos";
import { EstadoCarga, EstadoError } from "@/components/ui/Estados";
import { api, mensajeDeError } from "@/lib/api";
import type { ProductoFicha } from "@/lib/inventario";

/** Editar producto y variantes (inventario.editar). El stock no se edita aquí: se cambia con movimientos. */
export default function EditarProductoPage() {
  const { id } = useParams<{ id: string }>();
  const { puede } = useSesion();
  const router = useRouter();
  const avisos = useAvisos();
  const [producto, setProducto] = useState<ProductoFicha | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reintento, setReintento] = useState(0);
  const permitido = puede("inventario.editar");

  useEffect(() => {
    if (!permitido) return;
    setError(null);
    api
      .get<ProductoFicha>(`/inventario/productos/${id}`)
      .then(setProducto)
      .catch((e) => setError(mensajeDeError(e)));
  }, [id, permitido, reintento]);

  if (!permitido) return <SinAcceso seccion="Editar producto" />;

  return (
    <>
      <div className="pagina-encabezado">
        <div>
          <Link href={`/sistema/inventario/productos/${id}`} className="enlace-volver">
            ← Ficha del producto
          </Link>
          <h1>Editar producto</h1>
        </div>
      </div>
      <section className="tarjeta">
        {error ? (
          <EstadoError mensaje={error} alReintentar={() => setReintento((n) => n + 1)} />
        ) : !producto ? (
          <EstadoCarga />
        ) : (
          <FormularioProducto
            producto={producto}
            alCancelar={() => router.push(`/sistema/inventario/productos/${id}`)}
            alGuardar={() => {
              avisos.mostrar({ tipo: "exito", mensaje: "Producto guardado." });
              router.push(`/sistema/inventario/productos/${id}`);
            }}
          />
        )}
      </section>
    </>
  );
}
