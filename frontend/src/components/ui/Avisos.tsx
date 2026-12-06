"use client";

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { Icono } from "@/components/Iconos";

/** Avisos breves (toasts) en la esquina inferior. Se cierran solos a los 5 s (los de error, a los 8 s). */

export type TipoAviso = "exito" | "error" | "info" | "atencion";
type Aviso = { id: number; tipo: TipoAviso; mensaje: string };

type ContextoAvisos = { mostrar: (aviso: { tipo?: TipoAviso; mensaje: string }) => void };

const Contexto = createContext<ContextoAvisos | null>(null);

const ICONO: Record<TipoAviso, "exito" | "alerta" | "info"> = { exito: "exito", error: "alerta", info: "info", atencion: "alerta" };

export function useAvisos(): ContextoAvisos {
  const valor = useContext(Contexto);
  if (!valor) throw new Error("useAvisos debe usarse dentro de <AvisosProvider>");
  return valor;
}

export function AvisosProvider({ children }: { children: ReactNode }) {
  const [avisos, setAvisos] = useState<Aviso[]>([]);
  const siguienteId = useRef(1);

  const cerrar = useCallback((id: number) => setAvisos((lista) => lista.filter((a) => a.id !== id)), []);

  const mostrar = useCallback(
    ({ tipo = "info", mensaje }: { tipo?: TipoAviso; mensaje: string }) => {
      const id = siguienteId.current++;
      setAvisos((lista) => [...lista.slice(-3), { id, tipo, mensaje }]);
      window.setTimeout(() => cerrar(id), tipo === "error" ? 8000 : 5000);
    },
    [cerrar],
  );

  const valor = useMemo(() => ({ mostrar }), [mostrar]);

  return (
    <Contexto.Provider value={valor}>
      {children}
      <div className="avisos" role="region" aria-label="Avisos" aria-live="polite">
        {avisos.map((a) => (
          <div key={a.id} className={`aviso aviso-${a.tipo}`} role={a.tipo === "error" ? "alert" : "status"}>
            <Icono nombre={ICONO[a.tipo]} />
            <span>{a.mensaje}</span>
            <button type="button" className="boton-icono" onClick={() => cerrar(a.id)} aria-label="Cerrar aviso">
              <Icono nombre="cerrar" tamano={16} />
            </button>
          </div>
        ))}
      </div>
    </Contexto.Provider>
  );
}
