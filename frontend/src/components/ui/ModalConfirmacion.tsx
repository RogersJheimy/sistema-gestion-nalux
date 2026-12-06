"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { mensajeDeError } from "@/lib/api";

type Props = {
  abierto: boolean;
  titulo: string;
  children?: ReactNode;
  textoConfirmar?: string;
  textoCancelar?: string;
  /** Acción destructiva o sensible (desactivar, anular): botón en rojo. */
  peligro?: boolean;
  /** Puede ser asíncrona: el modal muestra "Procesando…" y, si falla, el error dentro del modal. */
  alConfirmar: () => void | Promise<void>;
  alCancelar: () => void;
};

/**
 * Modal de confirmación accesible sobre <dialog>: atrapa el foco, se cierra con Esc
 * y devuelve el foco al elemento que lo abrió.
 */
export function ModalConfirmacion({
  abierto,
  titulo,
  children,
  textoConfirmar = "Confirmar",
  textoCancelar = "Cancelar",
  peligro = false,
  alConfirmar,
  alCancelar,
}: Props) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const idTitulo = useId();
  const [procesando, setProcesando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const d = dialogo.current;
    if (!d) return;
    if (abierto && !d.open) {
      setError(null);
      d.showModal();
    } else if (!abierto && d.open) {
      d.close();
    }
  }, [abierto]);

  async function confirmar() {
    setProcesando(true);
    setError(null);
    try {
      await alConfirmar();
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setProcesando(false);
    }
  }

  return (
    <dialog
      ref={dialogo}
      className="modal"
      aria-labelledby={idTitulo}
      onCancel={(e) => {
        e.preventDefault();
        if (!procesando) alCancelar();
      }}
      onClick={(e) => {
        // Clic en el fondo (fuera de la caja) = cancelar
        if (e.target === dialogo.current && !procesando) alCancelar();
      }}
    >
      <div className="modal-caja">
        <h2 id={idTitulo}>{titulo}</h2>
        {children && <div className="modal-cuerpo">{children}</div>}
        {error && (
          <p className="mensaje-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-acciones">
          <button type="button" className="btn btn-borde" onClick={alCancelar} disabled={procesando}>
            {textoCancelar}
          </button>
          <button type="button" className={`btn ${peligro ? "btn-peligro" : "btn-principal"}`} onClick={confirmar} disabled={procesando}>
            {procesando ? "Procesando…" : textoConfirmar}
          </button>
        </div>
      </div>
    </dialog>
  );
}
