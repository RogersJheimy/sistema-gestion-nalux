"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { SinAcceso } from "@/components/sistema/SinAcceso";
import { useSesion } from "@/components/sistema/SesionProvider";
import { EstadoCarga, EstadoError } from "@/components/ui/Estados";
import { PlantillaOrden } from "@/components/ventas/PlantillaOrden";
import { api, mensajeDeError } from "@/lib/api";
import { PERMISO_VER, type FichaOrden } from "@/lib/ventas";

/**
 * Vista de impresión de la orden de trabajo (A5, provisional, decisión B3). Se imprime desde el
 * navegador; el formato vive en PlantillaOrden para cambiarlo cuando llegue el de la óptica.
 */
export default function ImprimirOrdenPage() {
  const { puede } = useSesion();
  if (!puede(PERMISO_VER)) return <SinAcceso seccion="Órdenes de trabajo" />;
  return <Imprimir />;
}

function Imprimir() {
  const { id } = useParams<{ id: string }>();
  const { sesion } = useSesion();
  const [orden, setOrden] = useState<FichaOrden | null>(null);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(() => {
    setError(null);
    api
      .get<FichaOrden>(`/ordenes/${id}`)
      .then(setOrden)
      .catch((e) => setError(mensajeDeError(e)));
  }, [id]);
  useEffect(cargar, [cargar]);

  if (error) return <EstadoError mensaje={error} alReintentar={cargar} />;
  if (!orden) return <EstadoCarga />;

  return (
    <>
      <style>{"@page { size: A5 portrait; margin: 8mm; }"}</style>
      <div className="pagina-encabezado no-imprimir">
        <div>
          <Link href={`/sistema/ventas-ordenes/${orden.venta.id}#orden`} className="enlace-volver">
            ← Venta {orden.venta.numero}
          </Link>
          <h1>Imprimir orden {orden.numero}</h1>
          <p className="texto-suave" style={{ margin: "6px 0 0", fontSize: 14 }}>
            Formato provisional en A5. Se reemplazará por el de la óptica.
          </p>
        </div>
        <button type="button" className="btn btn-principal" onClick={() => window.print()}>
          Imprimir
        </button>
      </div>
      <div className="zona-impresion">
        <PlantillaOrden orden={orden} optica={sesion.organizacion.nombre} />
      </div>
    </>
  );
}
