"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { SinAcceso } from "@/components/sistema/SinAcceso";
import { useSesion } from "@/components/sistema/SesionProvider";
import { useAvisos } from "@/components/ui/Avisos";
import { EstadoCarga, EstadoError } from "@/components/ui/Estados";
import { Insignia } from "@/components/ui/Insignia";
import { ModalConfirmacion } from "@/components/ui/ModalConfirmacion";
import { BloqueOrden } from "@/components/ventas/BloqueOrden";
import { api, ErrorApi, mensajeDeError } from "@/lib/api";
import { bolivianos } from "@/lib/inventario";
import {
  fechaHora,
  medidaTexto,
  NOMBRE_TIPO_LINEA,
  PERMISO_ANULAR,
  PERMISO_REGISTRAR,
  PERMISO_VER,
  type FichaVenta,
  type OpcionesVenta,
} from "@/lib/ventas";

const FORMATO_MONTO = /^\d{1,8}([.,]\d{1,2})?$/;

/**
 * Ficha de una venta (H8): líneas, orden de trabajo (si tiene cristales), pagos (con sus reversiones
 * si se anuló), cobro del saldo y anulación.
 * Nada se borra: anular devuelve el stock y agrega una reversión por cada pago.
 */
export default function VentaPage() {
  const { puede } = useSesion();
  if (!puede(PERMISO_VER)) return <SinAcceso seccion="Ventas" />;
  return <Ficha />;
}

function Ficha() {
  const { id } = useParams<{ id: string }>();
  const { puede } = useSesion();
  const avisos = useAvisos();
  const [venta, setVenta] = useState<FichaVenta | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [anulando, setAnulando] = useState(false);
  const [motivo, setMotivo] = useState("");

  const cargar = useCallback(() => {
    setError(null);
    api
      .get<FichaVenta>(`/ventas/${id}`)
      .then(setVenta)
      .catch((e) => setError(mensajeDeError(e)));
  }, [id]);

  useEffect(cargar, [cargar]);

  if (error) return <EstadoError mensaje={error} alReintentar={cargar} />;
  if (!venta) return <EstadoCarga />;

  const vigente = venta.estado === "vigente";
  const productosConStock = venta.lineas.filter((l) => l.tipo === "producto").reduce((s, l) => s + l.cantidad, 0);
  const pagosActivos = venta.pagos.filter((p) => p.tipo === "pago" && !venta.pagos.some((r) => r.pago_revertido_id === p.id));

  return (
    <>
      <Link href="/sistema/ventas-ordenes" className="enlace-volver">
        ← Ventas
      </Link>
      <div className="pagina-encabezado">
        <div>
          <h1>
            Venta {venta.numero}{" "}
            {vigente ? (
              venta.saldo > 0 ? (
                <Insignia tono="atencion">Con saldo</Insignia>
              ) : (
                <Insignia tono="exito">Pagada</Insignia>
              )
            ) : (
              <Insignia tono="error">Anulada</Insignia>
            )}
          </h1>
          <p className="texto-suave" style={{ margin: "6px 0 0", fontSize: 14 }}>
            {fechaHora(venta.creado_en)} · {venta.sucursal.nombre} · vendió {venta.vendedor.nombre}
          </p>
        </div>
        {vigente && puede(PERMISO_ANULAR) && (
          <button type="button" className="btn btn-borde" onClick={() => setAnulando(true)}>
            Anular venta
          </button>
        )}
      </div>

      {venta.anulacion && (
        <p className="aviso-carga aviso-carga-atencion" role="status">
          Anulada el {fechaHora(venta.anulacion.en)} por {venta.anulacion.por}. Motivo: {venta.anulacion.motivo}
        </p>
      )}

      <section className="tarjeta pila" aria-labelledby="venta-resumen">
        <h2 id="venta-resumen" className="subtitulo-formulario">
          Resumen
        </h2>
        <dl className="ficha-resumen">
          <div className="dato">
            <dt>Paciente</dt>
            <dd>
              {venta.paciente ? (
                puede("pacientes.ver") ? (
                  <Link href={`/sistema/pacientes/${venta.paciente.id}`}>{venta.paciente.nombre}</Link>
                ) : (
                  venta.paciente.nombre
                )
              ) : (
                <span className="texto-suave">Sin paciente</span>
              )}
            </dd>
          </div>
          <div className="dato">
            <dt>Total</dt>
            <dd>{bolivianos(venta.total)}</dd>
          </div>
          <div className="dato">
            <dt>Pagado</dt>
            <dd>{bolivianos(venta.pagado)}</dd>
          </div>
          <div className="dato">
            <dt>Saldo</dt>
            <dd>
              <strong>{vigente ? bolivianos(venta.saldo) : "—"}</strong>
            </dd>
          </div>
        </dl>
      </section>

      <section className="tarjeta pila" aria-labelledby="venta-lineas">
        <h2 id="venta-lineas" className="subtitulo-formulario">
          Detalle
        </h2>
        <div className="tabla-caja">
          <table className="tabla">
            <thead>
              <tr>
                <th scope="col">Detalle</th>
                <th scope="col">Tipo</th>
                <th scope="col" style={{ textAlign: "right" }}>
                  Cantidad
                </th>
                <th scope="col" style={{ textAlign: "right" }}>
                  Precio
                </th>
                <th scope="col" style={{ textAlign: "right" }}>
                  Subtotal
                </th>
              </tr>
            </thead>
            <tbody>
              {venta.lineas.map((l) => (
                <tr key={l.id}>
                  <td>
                    {l.descripcion}
                    {l.tipo === "cristal" && (
                      <div className="texto-suave" style={{ fontSize: 13 }}>
                        {medidaTexto(l.esfera, l.cilindro, l.eje)}
                        {l.medida_id && " · medida del paciente"}
                      </div>
                    )}
                  </td>
                  <td>{l.tipo === "por_pedido" ? <Insignia tono="info">Por pedido</Insignia> : NOMBRE_TIPO_LINEA[l.tipo]}</td>
                  <td style={{ textAlign: "right" }}>{l.cantidad}</td>
                  <td style={{ textAlign: "right" }}>{bolivianos(l.precio_unitario)}</td>
                  <td style={{ textAlign: "right", fontWeight: 600 }}>{bolivianos(l.subtotal)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" colSpan={4}>
                  Total
                </th>
                <td style={{ textAlign: "right", fontWeight: 700 }}>{bolivianos(venta.total)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      {venta.orden && <BloqueOrden key={`${venta.orden.id}-${venta.estado}`} ordenId={venta.orden.id} />}

      <section className="tarjeta pila" aria-labelledby="venta-pagos">
        <h2 id="venta-pagos" className="subtitulo-formulario">
          Pagos
        </h2>
        {venta.pagos.length === 0 ? (
          <p className="texto-suave" style={{ margin: 0 }}>
            Todavía no hay pagos.
          </p>
        ) : (
          <div className="tabla-caja">
            <table className="tabla">
              <thead>
                <tr>
                  <th scope="col">Fecha</th>
                  <th scope="col">Tipo</th>
                  <th scope="col">Medio</th>
                  <th scope="col">Sucursal</th>
                  <th scope="col">Registró</th>
                  <th scope="col" style={{ textAlign: "right" }}>
                    Monto
                  </th>
                </tr>
              </thead>
              <tbody>
                {venta.pagos.map((p) => (
                  <tr key={p.id}>
                    <td className="sin-corte">{fechaHora(p.creado_en)}</td>
                    <td>{p.tipo === "reversion" ? <Insignia tono="error">Reversión</Insignia> : "Pago"}</td>
                    <td>{p.medio_pago}</td>
                    <td>{p.sucursal}</td>
                    <td>{p.usuario}</td>
                    <td style={{ textAlign: "right", fontWeight: 600 }}>{bolivianos(p.monto)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {vigente && venta.saldo > 0 && puede(PERMISO_REGISTRAR) && <RegistrarPago venta={venta} alGuardar={setVenta} />}
      </section>

      <ModalConfirmacion
        abierto={anulando}
        titulo={`¿Anular la venta ${venta.numero}?`}
        textoConfirmar="Anular venta"
        peligro
        alCancelar={() => {
          setAnulando(false);
          setMotivo("");
        }}
        alConfirmar={async () => {
          if (motivo.trim().length < 3) throw new Error("Escribe el motivo de la anulación");
          const r = await api.post<FichaVenta>(`/ventas/${venta.id}/anular`, { motivo: motivo.trim() });
          setVenta(r);
          setAnulando(false);
          setMotivo("");
          avisos.mostrar({ tipo: "exito", mensaje: `Venta ${r.numero} anulada.` });
        }}
      >
        <div className="pila">
          <p style={{ margin: 0 }}>
            No se puede deshacer. La venta queda registrada como anulada:
            {productosConStock > 0 ? ` se devuelven ${productosConStock} unidad(es) al stock de ${venta.sucursal.nombre}` : " no hay productos con stock que devolver"}
            {pagosActivos.length > 0
              ? ` y se revierten ${pagosActivos.length} pago(s) por ${bolivianos(pagosActivos.reduce((s, p) => s + p.monto, 0))}.`
              : " y no hay pagos que revertir."}
          </p>
          <div className="campo">
            <label htmlFor="anular-motivo">
              Motivo <span className="obligatorio" aria-hidden="true">*</span>
            </label>
            <textarea id="anular-motivo" rows={2} maxLength={300} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
          </div>
        </div>
      </ModalConfirmacion>
    </>
  );
}

/** Cobro del saldo (o de una parte): nunca más que el saldo. Se registra en la sucursal activa. */
function RegistrarPago({ venta, alGuardar }: { venta: FichaVenta; alGuardar: (v: FichaVenta) => void }) {
  const avisos = useAvisos();
  const { sucursalActiva } = useSesion();
  const [opciones, setOpciones] = useState<OpcionesVenta | null>(null);
  const [medioPagoId, setMedioPagoId] = useState("");
  const [monto, setMonto] = useState(venta.saldo.toFixed(2));
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    api
      .get<OpcionesVenta>("/ventas/opciones")
      .then(setOpciones)
      .catch((e) => setErrorGeneral(mensajeDeError(e)));
  }, []);

  async function enviar(ev: FormEvent) {
    ev.preventDefault();
    const e: Record<string, string> = {};
    if (!medioPagoId) e.medioPagoId = "Elige el medio de pago";
    if (!FORMATO_MONTO.test(monto.trim())) e.monto = "Monto con hasta 2 decimales";
    else if (Number(monto.replace(",", ".")) <= 0) e.monto = "Debe ser mayor que cero";
    else if (Number(monto.replace(",", ".")) > venta.saldo) e.monto = `No puede superar el saldo (${bolivianos(venta.saldo)})`;
    setErrores(e);
    setErrorGeneral(null);
    if (Object.keys(e).length) return;
    setEnviando(true);
    try {
      const r = await api.post<FichaVenta>(`/ventas/${venta.id}/pagos`, { medioPagoId, monto: monto.trim() });
      alGuardar(r);
      setMonto(r.saldo.toFixed(2));
      avisos.mostrar({ tipo: "exito", mensaje: r.saldo > 0 ? `Pago registrado. Saldo: ${bolivianos(r.saldo)}.` : "Pago registrado. La venta quedó pagada." });
    } catch (err) {
      if (err instanceof ErrorApi && err.errores.length) setErrores(err.porCampo());
      setErrorGeneral(mensajeDeError(err));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className="pila" onSubmit={enviar} noValidate style={{ borderTop: "1px solid var(--borde, #e5e5e5)", paddingTop: 12 }}>
      <h3 className="subtitulo-formulario" style={{ margin: 0 }}>
        Registrar pago {sucursalActiva ? `en ${sucursalActiva.nombre}` : ""}
      </h3>
      <div className="formulario-grilla">
        <div className="campo">
          <label htmlFor="pago-medio">Medio de pago</label>
          <select id="pago-medio" value={medioPagoId} onChange={(e) => setMedioPagoId(e.target.value)} aria-invalid={errores.medioPagoId ? true : undefined}>
            <option value="">Elegir…</option>
            {opciones?.mediosPago.map((m) => (
              <option key={m.id} value={m.id}>
                {m.nombre}
              </option>
            ))}
          </select>
          {errores.medioPagoId && <span className="campo-error">{errores.medioPagoId}</span>}
        </div>
        <div className="campo">
          <label htmlFor="pago-monto">Monto (Bs)</label>
          <input id="pago-monto" inputMode="decimal" value={monto} maxLength={11} onChange={(e) => setMonto(e.target.value)} aria-invalid={errores.monto ? true : undefined} />
          {errores.monto && <span className="campo-error">{errores.monto}</span>}
        </div>
      </div>
      {errorGeneral && (
        <p className="mensaje-error" role="alert">
          {errorGeneral}
        </p>
      )}
      <div className="botones-fila">
        <button type="submit" className="btn btn-principal" disabled={enviando || !sucursalActiva}>
          {enviando ? "Registrando…" : "Registrar pago"}
        </button>
      </div>
    </form>
  );
}
