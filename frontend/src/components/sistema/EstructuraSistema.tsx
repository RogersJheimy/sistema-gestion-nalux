"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { BarraSesion } from "@/components/BarraSesion";
import { Sidebar } from "@/components/Sidebar";
import { moduloDeRuta } from "@/lib/modulos";
import { BuscadorGlobal } from "./BuscadorGlobal";
import { useSesion } from "./SesionProvider";
import { SinAcceso } from "./SinAcceso";

/**
 * Menú + barra superior + contenido. Si la ruta pertenece a un módulo que el usuario
 * no tiene permitido, muestra "Sin acceso" en lugar de la página.
 */
export function EstructuraSistema({ children }: { children: ReactNode }) {
  const ruta = usePathname();
  const { puede, sucursalActiva } = useSesion();
  const [menuMovil, setMenuMovil] = useState(false);

  useEffect(() => setMenuMovil(false), [ruta]);

  useEffect(() => {
    if (!menuMovil) return;
    const cerrarEsc = (e: KeyboardEvent) => e.key === "Escape" && setMenuMovil(false);
    document.addEventListener("keydown", cerrarEsc);
    return () => document.removeEventListener("keydown", cerrarEsc);
  }, [menuMovil]);

  const modulo = moduloDeRuta(ruta);
  const permitido = !modulo || puede(...modulo.permisos);

  return (
    <>
      <a href="#contenido" className="saltar-contenido">
        Saltar al contenido
      </a>
      <Sidebar abiertoEnMovil={menuMovil} alCerrar={() => setMenuMovil(false)} />
      {menuMovil && <div className="sidebar-fondo" onClick={() => setMenuMovil(false)} aria-hidden="true" />}
      <div className="contenido">
        <BarraSesion menuAbierto={menuMovil} alAbrirMenu={() => setMenuMovil(true)} />
        {/* key: al cambiar de sucursal la página se vuelve a montar y recarga sus datos */}
        <main id="contenido" className="pagina" key={sucursalActiva?.id ?? "sin-sucursal"} tabIndex={-1}>
          {permitido ? children : <SinAcceso seccion={modulo?.nombre} />}
        </main>
      </div>
      <BuscadorGlobal />
    </>
  );
}
