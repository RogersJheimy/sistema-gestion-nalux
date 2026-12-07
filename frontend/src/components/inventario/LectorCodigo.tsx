"use client";

import { useId, useState, type FormEvent } from "react";
import { Icono } from "@/components/Iconos";
import { api, ErrorApi, mensajeDeError } from "@/lib/api";

export type CodigoEncontrado = { varianteId: string; productoId: string; codigoInterno: string };

type Props = {
  alEncontrar: (r: CodigoEncontrado) => void;
  etiqueta?: string;
};

/**
 * Campo para el lector de códigos de barras: el lector "escribe" el código y envía Enter.
 * Busca el código interno o el de barras EXACTO (GET /api/inventario/codigo/:codigo).
 * También sirve para escribirlo a mano.
 */
export function LectorCodigo({ alEncontrar, etiqueta = "Escanear o escribir código" }: Props) {
  const id = useId();
  const [codigo, setCodigo] = useState("");
  const [buscando, setBuscando] = useState(false);
  const [mensaje, setMensaje] = useState<string | null>(null);

  async function buscar(e: FormEvent) {
    e.preventDefault();
    const texto = codigo.trim();
    if (!texto) return;
    setBuscando(true);
    setMensaje(null);
    try {
      const r = await api.get<CodigoEncontrado>(`/inventario/codigo/${encodeURIComponent(texto)}`);
      setCodigo("");
      alEncontrar(r);
    } catch (err) {
      setMensaje(err instanceof ErrorApi && err.estado === 404 ? `No hay ningún producto con el código «${texto}».` : mensajeDeError(err));
    } finally {
      setBuscando(false);
    }
  }

  return (
    <form className="lector-codigo" onSubmit={buscar} role="search">
      <label htmlFor={id}>{etiqueta}</label>
      <div className="lector-fila">
        <div className="buscador">
          <Icono nombre="buscar" tamano={18} />
          <input
            id={id}
            value={codigo}
            onChange={(e) => setCodigo(e.target.value)}
            placeholder="Código interno o de barras + Enter"
            maxLength={60}
            autoComplete="off"
            aria-describedby={mensaje ? `${id}-msg` : undefined}
          />
        </div>
        <button type="submit" className="btn btn-borde" disabled={buscando || !codigo.trim()}>
          {buscando ? "Buscando…" : "Buscar"}
        </button>
      </div>
      {mensaje && (
        <span id={`${id}-msg`} className="campo-error" role="alert">
          {mensaje}
        </span>
      )}
    </form>
  );
}
