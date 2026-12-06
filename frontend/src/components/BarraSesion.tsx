"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { obtenerSesion, salir, type DatosSesion } from "@/lib/sesion";

/** Barra superior del sistema con la óptica, la sucursal y el usuario de la sesión. */
export function BarraSesion() {
  const router = useRouter();
  const [sesion, setSesion] = useState<DatosSesion | null>(null);

  useEffect(() => {
    let vigente = true;
    obtenerSesion()
      .then((datos) => {
        if (!vigente) return;
        if (datos) setSesion(datos);
        else router.replace("/login");
      })
      .catch(() => vigente && router.replace("/login"));
    return () => {
      vigente = false;
    };
  }, [router]);

  async function cerrarSesion() {
    await salir();
    router.replace("/login");
    router.refresh();
  }

  const sucursales = sesion?.sucursales.map((s) => s.nombre).join(" · ");

  return (
    <header className="barra-superior">
      <span>{sesion ? [sesion.organizacion.nombre, sucursales].filter(Boolean).join(" — ") : "Cargando…"}</span>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <span>{sesion?.usuario.nombreCompleto ?? ""}</span>
        <button type="button" className="btn btn-borde" onClick={cerrarSesion}>
          Salir
        </button>
      </div>
    </header>
  );
}
