"use client";

import Link from "next/link";
import { useState } from "react";
import { useSesion } from "@/components/sistema/SesionProvider";
import { Campo, useFormulario, type Errores } from "@/components/ui/Formulario";
import { Insignia, type TonoInsignia } from "@/components/ui/Insignia";
import type { Columna } from "@/components/ui/TablaDatos";
import { api } from "@/lib/api";
import {
  fechaHora,
  NOMBRE_MOVIMIENTO,
  nombreVariante,
  type Movimiento,
  type OpcionesInventario,
  type TipoMovimiento,
  type TipoMovimientoNuevo,
  type VarianteFicha,
} from "@/lib/inventario";

const TONO: Record<TipoMovimiento, TonoInsignia> = {
  entrada: "exito",
  salida: "error",
  ajuste: "atencion",
  traspaso_salida: "info",
  traspaso_entrada: "info",
};

/** Columnas del historial de movimientos. `conProducto`: en el listado general (no en la ficha). */
export function columnasMovimientos(conProducto: boolean): Columna<Movimiento>[] {
  return [
    { clave: "creado_en", sinCorte: true, titulo: "Fecha", ordenable: true, celda: (m) => fechaHora(m.creado_en) },
    { clave: "tipo", titulo: "Tipo", ordenable: true, celda: (m) => <Insignia tono={TONO[m.tipo]}>{NOMBRE_MOVIMIENTO[m.tipo]}</Insignia> },
    {
      clave: "codigo_interno", sinCorte: true,
      titulo: conProducto ? "Producto" : "Variante",
      ordenable: true,
      celda: (m) =>
        conProducto ? (
          <span className="celda-producto">
            <Link href={`/sistema/inventario/productos/${m.producto_id}`} className="enlace-fila">
              {m.codigo_interno}
            </Link>
            <span className="texto-suave">
              {m.descripcion} · {nombreVariante(m)}
            </span>
          </span>
        ) : (
          `${m.codigo_interno} · ${nombreVariante(m)}`
        ),
    },
    { clave: "sucursal", prioridad: "terciaria", titulo: "Sucursal", ordenable: true },
    {
      clave: "cantidad",
      titulo: "Cantidad",
      alinear: "derecha",
      celda: (m) => <span className={m.cantidad < 0 ? "cantidad-negativa" : "cantidad-positiva"}>{m.cantidad > 0 ? `+${m.cantidad}` : m.cantidad}</span>,
    },
    { clave: "stock_resultante", prioridad: "secundaria", titulo: "Queda", alinear: "derecha", celda: (m) => m.stock_resultante ?? "—" },
    { clave: "motivo", prioridad: "secundaria", titulo: "Motivo", celda: (m) => m.motivo ?? "—" },
    { clave: "usuario", prioridad: "secundaria", titulo: "Usuario" },
  ];
}

type Datos = { tipo: TipoMovimientoNuevo; varianteId: string; cantidad: string; motivo: string; sucursalDestinoId: string };

const AYUDA: Record<TipoMovimientoNuevo, string> = {
  entrada: "Unidades que llegan (compra, devolución de un cliente…).",
  salida: "Unidades que salen sin venta (falla, rotura, regalo…). No puede pasar del stock.",
  ajuste: "Escribe la cantidad CONTADA: el sistema registra la diferencia con el stock actual.",
  traspaso: "Las unidades salen de la sucursal activa y entran en la de destino.",
};

type Props = {
  variantes: VarianteFicha[];
  sucursales: OpcionesInventario["sucursales"];
  varianteInicial?: string;
  alGuardar: (movimientos: Movimiento[]) => void;
  alCancelar: () => void;
};

/**
 * Registrar un movimiento en la sucursal ACTIVA (entrada, salida, ajuste o traspaso).
 * Muestra el stock que hay ahí de la variante elegida; el servidor vuelve a comprobarlo con bloqueo.
 */
export function FormularioMovimiento({ variantes, sucursales, varianteInicial, alGuardar, alCancelar }: Props) {
  const { sucursalActiva } = useSesion();
  const [inicial] = useState<Datos>({
    tipo: "entrada",
    varianteId: varianteInicial && variantes.some((v) => v.id === varianteInicial) ? varianteInicial : (variantes[0]?.id ?? ""),
    cantidad: "",
    motivo: "",
    sucursalDestinoId: "",
  });
  const f = useFormulario<Datos>({
    inicial,
    validar: (v) => {
      const e: Errores<Datos> = {};
      if (!v.varianteId) e.varianteId = "Elige la variante";
      if (!/^\d{1,6}$/.test(v.cantidad.trim())) e.cantidad = "Escribe un número entero";
      else if (v.tipo !== "ajuste" && Number(v.cantidad) < 1) e.cantidad = "Debe ser 1 o más";
      if ((v.tipo === "salida" || v.tipo === "ajuste") && !v.motivo.trim()) e.motivo = "Indica el motivo";
      if (v.tipo === "traspaso" && !v.sucursalDestinoId) e.sucursalDestinoId = "Elige el destino";
      return e;
    },
    alEnviar: async (v) => {
      const r = await api.post<{ movimientos: Movimiento[] }>("/inventario/movimientos", {
        tipo: v.tipo,
        varianteId: v.varianteId,
        cantidad: Number(v.cantidad),
        motivo: v.motivo.trim() || undefined,
        sucursalDestinoId: v.tipo === "traspaso" ? v.sucursalDestinoId : undefined,
      });
      alGuardar(r.movimientos);
    },
  });
  const v = f.valores;

  if (!sucursalActiva) {
    return <p className="mensaje-error">Elige la sucursal activa (arriba) para registrar movimientos: el movimiento se hace en ella.</p>;
  }
  const variante = variantes.find((x) => x.id === v.varianteId);
  const aqui = variante?.stock.find((s) => s.sucursal_id === sucursalActiva.id)?.cantidad ?? 0;
  const destinos = sucursales.filter((s) => s.activo && s.id !== sucursalActiva.id);

  return (
    <form className="formulario-grilla" onSubmit={f.enviar} noValidate>
      <Campo etiqueta="Tipo de movimiento" requerido ayuda={AYUDA[v.tipo]} className="campo-doble">
        <select value={v.tipo} onChange={(e) => f.cambiar("tipo", e.target.value as TipoMovimientoNuevo)}>
          <option value="entrada">Entrada</option>
          <option value="salida">Salida</option>
          <option value="ajuste">Ajuste por conteo</option>
          <option value="traspaso">Traspaso a otra sucursal</option>
        </select>
      </Campo>
      <Campo etiqueta="Variante" error={f.errores.varianteId} requerido ayuda={`En ${sucursalActiva.nombre} hay ${aqui}.`}>
        <select value={v.varianteId} onChange={(e) => f.cambiar("varianteId", e.target.value)}>
          {variantes.map((x) => (
            <option key={x.id} value={x.id}>
              {x.codigo_interno} · {nombreVariante(x)}
              {!x.activo ? " (inactiva)" : ""}
            </option>
          ))}
        </select>
      </Campo>
      <Campo etiqueta={v.tipo === "ajuste" ? "Cantidad contada" : "Cantidad"} error={f.errores.cantidad} requerido>
        <input inputMode="numeric" value={v.cantidad} onChange={(e) => f.cambiar("cantidad", e.target.value)} maxLength={6} />
      </Campo>
      {v.tipo === "traspaso" && (
        <Campo etiqueta="Destino" error={f.errores.sucursalDestinoId} requerido>
          <select value={v.sucursalDestinoId} onChange={(e) => f.cambiar("sucursalDestinoId", e.target.value)}>
            <option value="">Elige…</option>
            {destinos.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nombre}
                {s.tipo === "campana" ? " (campaña)" : ""}
              </option>
            ))}
          </select>
        </Campo>
      )}
      <Campo
        etiqueta="Motivo"
        error={f.errores.motivo}
        requerido={v.tipo === "salida" || v.tipo === "ajuste"}
        className={v.tipo === "traspaso" ? "campo-ancho" : "campo-doble"}
      >
        <input value={v.motivo} onChange={(e) => f.cambiar("motivo", e.target.value)} maxLength={300} />
      </Campo>
      <div className="formulario-pie">
        {f.errorGeneral && (
          <p className="mensaje-error" role="alert">
            {f.errorGeneral}
          </p>
        )}
        <div className="botones-fila">
          <button type="submit" className="btn btn-principal" disabled={f.enviando}>
            {f.enviando ? "Registrando…" : "Registrar movimiento"}
          </button>
          <button type="button" className="btn btn-borde" onClick={alCancelar} disabled={f.enviando}>
            Cancelar
          </button>
        </div>
      </div>
    </form>
  );
}
