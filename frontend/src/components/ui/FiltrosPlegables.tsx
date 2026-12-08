"use client";

import { useId, useState, type ReactNode } from "react";
import { Icono } from "@/components/Iconos";

/**
 * Filtros de un listado. En el escritorio siempre visibles; en el celular se pliegan
 * detrás de un botón "Filtros" para que el buscador y los resultados queden arriba.
 */
export function FiltrosPlegables({ children, activos = 0 }: { children: ReactNode; activos?: number }) {
  const id = useId();
  const [abierto, setAbierto] = useState(false);
  return (
    <div className="filtros-plegables" data-abierto={abierto || undefined}>
      <button type="button" className="filtros-boton" aria-expanded={abierto} aria-controls={id} onClick={() => setAbierto((a) => !a)}>
        <Icono nombre="filtro" tamano={18} />
        {abierto ? "Ocultar filtros" : "Filtros"}
        {activos > 0 && <span className="insignia insignia-dorado">{activos}</span>}
      </button>
      <div id={id} className="filtros-cuerpo">
        {children}
      </div>
    </div>
  );
}
