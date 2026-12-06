"use client";

import { useEffect, useRef, useState } from "react";
import { Icono } from "@/components/Iconos";
import { mensajeDeError } from "@/lib/api";
import { useAvisos } from "./Avisos";

export type FormatoExportacion = "xlsx" | "pdf";

const NOMBRES: Record<FormatoExportacion, string> = { xlsx: "Excel (.xlsx)", pdf: "PDF" };

type Props = {
  /**
   * Genera y descarga el archivo del listado FILTRADO (lo implementa cada módulo: H3 pacientes, H5 inventario…).
   * La exportación debe respetar los mismos permisos que el listado (ej. costos solo con inventario.ver_costos).
   */
  alExportar: (formato: FormatoExportacion) => Promise<void>;
  formatos?: FormatoExportacion[];
  deshabilitado?: boolean;
};

/** Botón "Exportar" con menú de formatos. Muestra "Generando…" mientras trabaja y avisa si falla. */
export function BotonExportar({ alExportar, formatos = ["xlsx", "pdf"], deshabilitado }: Props) {
  const avisos = useAvisos();
  const [abierto, setAbierto] = useState(false);
  const [generando, setGenerando] = useState<FormatoExportacion | null>(null);
  const caja = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!abierto) return;
    const cerrarFuera = (e: MouseEvent) => {
      if (caja.current && !caja.current.contains(e.target as Node)) setAbierto(false);
    };
    const cerrarEsc = (e: KeyboardEvent) => e.key === "Escape" && setAbierto(false);
    document.addEventListener("mousedown", cerrarFuera);
    document.addEventListener("keydown", cerrarEsc);
    return () => {
      document.removeEventListener("mousedown", cerrarFuera);
      document.removeEventListener("keydown", cerrarEsc);
    };
  }, [abierto]);

  async function exportar(formato: FormatoExportacion) {
    setAbierto(false);
    setGenerando(formato);
    try {
      await alExportar(formato);
      avisos.mostrar({ tipo: "exito", mensaje: `Archivo ${NOMBRES[formato]} generado.` });
    } catch (e) {
      avisos.mostrar({ tipo: "error", mensaje: `No se pudo exportar. ${mensajeDeError(e)}` });
    } finally {
      setGenerando(null);
    }
  }

  return (
    <div className="menu-desplegable" ref={caja}>
      <button
        type="button"
        className="btn btn-borde"
        onClick={() => setAbierto((a) => !a)}
        aria-haspopup="menu"
        aria-expanded={abierto}
        disabled={deshabilitado || generando !== null}
      >
        <Icono nombre="descargar" tamano={18} />
        {generando ? "Generando…" : "Exportar"}
      </button>
      {abierto && (
        <div className="menu-opciones" role="menu">
          {formatos.map((f) => (
            <button key={f} type="button" role="menuitem" onClick={() => exportar(f)}>
              {NOMBRES[f]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
