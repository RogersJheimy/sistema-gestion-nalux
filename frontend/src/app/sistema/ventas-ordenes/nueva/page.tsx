"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { SinAcceso } from "@/components/sistema/SinAcceso";
import { useSesion } from "@/components/sistema/SesionProvider";
import { useAvisos } from "@/components/ui/Avisos";
import { Avatar } from "@/components/ui/Avatar";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";
import { Insignia } from "@/components/ui/Insignia";
import { CamposLaboratorio } from "@/components/ventas/BloqueOrden";
import { api, ErrorApi, mensajeDeError, type Pagina } from "@/lib/api";
import { comoCampo, type Cotizacion, type MaterialListado, type MedidaParaCotizar } from "@/lib/cotizador";
import { bolivianos } from "@/lib/inventario";
import type { PacienteListado } from "@/lib/pacientes";
import {
  CLAVE_DESDE_COTIZADOR,
  NOMBRE_TIPO_LINEA,
  PERMISO_REGISTRAR,
  type CristalDesdeCotizador,
  type FichaVenta,
  type OjoTexto,
  type OpcionesVenta,
  type ProductoVenta,
} from "@/lib/ventas";

const OJO_VACIO: OjoTexto = { esfera: "", cilindro: "", eje: "" };
const FORMATO_DIOPTRIAS = /^[+-]?\d{1,3}([.,]\d{1,2})?$/;
const FORMATO_EJE = /^\d{1,3}$/;
const FORMATO_MONTO = /^\d{1,8}([.,]\d{1,2})?$/;
const FORMATO_CANTIDAD = /^\d{1,3}$/;
const FORMATO_DIP = /^\d{1,3}([.,]\d)?$/;

/** Datos de la orden de trabajo que se crea con los cristales (B1). ADD y DIP solo sin medida del paciente (B4). */
type OrdenBorrador = {
  laboratorio: string;
  montura: string;
  fechaPrometida: string;
  indicaciones: string;
  addOd: string;
  addOi: string;
  dipOd: string;
  dipOi: string;
  dipTotal: string;
};
const ORDEN_VACIA: OrdenBorrador = { laboratorio: "", montura: "", fechaPrometida: "", indicaciones: "", addOd: "", addOi: "", dipOd: "", dipOi: "", dipTotal: "" };

type PacienteElegido = { id: string; nombre: string };

/** Líneas del borrador. El precio que se muestra es orientativo: el servidor vuelve a calcularlo. */
type Linea =
  | { clave: number; tipo: "producto"; producto: ProductoVenta; cantidad: string }
  | {
      clave: number;
      tipo: "cristal";
      material: { id: string; codigo: string; nombre: string };
      od: OjoTexto;
      oi: OjoTexto;
      medidaId: string | null;
      precios: { od: number | null; oi: number | null };
    }
  | { clave: number; tipo: "servicio"; descripcion: string; cantidad: string; precio: string };

type PagoBorrador = { medioPagoId: string; monto: string };

const aNumero = (t: string) => Number(t.replace(",", "."));
const vacio = (o: OjoTexto) => !o.esfera.trim() && !o.cilindro.trim() && !o.eje.trim();
const cuerpoOjo = (o: OjoTexto) => (vacio(o) ? undefined : { esfera: o.esfera.trim() || null, cilindro: o.cilindro.trim() || null, eje: o.eje.trim() || null });

function subtotal(l: Linea): number {
  if (l.tipo === "producto") return (l.producto.precio_venta ?? 0) * (aNumero(l.cantidad) || 0);
  if (l.tipo === "cristal") return (l.precios.od ?? 0) + (l.precios.oi ?? 0);
  return (aNumero(l.precio) || 0) * (aNumero(l.cantidad) || 0);
}

/**
 * Nueva venta (H8) en una sola pantalla: paciente opcional; productos (con stock o por pedido),
 * cristales (precio de la tarifa por ojo) y servicios; y el anticipo, si lo hay, en uno o varios medios.
 * El precio de productos y cristales lo pone el servidor (sin descuentos, decisión D1).
 */
export default function NuevaVentaPage() {
  const { puede } = useSesion();
  if (!puede(PERMISO_REGISTRAR)) return <SinAcceso seccion="Nueva venta" />;
  return <NuevaVenta />;
}

function NuevaVenta() {
  const { puede, sucursalActiva } = useSesion();
  const router = useRouter();
  const avisos = useAvisos();
  const contador = useRef(0);
  const [paciente, setPaciente] = useState<PacienteElegido | null>(null);
  const [lineas, setLineas] = useState<Linea[]>([]);
  const [agregando, setAgregando] = useState<"producto" | "cristal" | "servicio" | null>("producto");
  const [opciones, setOpciones] = useState<OpcionesVenta | null>(null);
  const [pagos, setPagos] = useState<PagoBorrador[]>([{ medioPagoId: "", monto: "" }]);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [orden, setOrden] = useState<OrdenBorrador>(ORDEN_VACIA);

  const nuevaClave = () => ++contador.current;

  useEffect(() => {
    api
      .get<OpcionesVenta>("/ventas/opciones")
      .then(setOpciones)
      .catch((e) => setErrorGeneral(mensajeDeError(e)));
  }, []);

  // "Convertir en venta" desde el cotizador, o ?paciente=<id> desde la ficha del paciente.
  useEffect(() => {
    const guardado = window.sessionStorage.getItem(CLAVE_DESDE_COTIZADOR);
    if (guardado) {
      window.sessionStorage.removeItem(CLAVE_DESDE_COTIZADOR);
      try {
        const c = JSON.parse(guardado) as CristalDesdeCotizador;
        if (c.paciente) setPaciente(c.paciente);
        cotizarCristal(c.material, c.od, c.oi, c.medidaId)
          .then((linea) => {
            setLineas([linea]);
            setAgregando(null);
            setAviso(`Se trajo el cristal ${c.material.codigo} del cotizador. Agrega la montura u otros productos si hace falta.`);
          })
          .catch((e) => setErrorGeneral(mensajeDeError(e)));
      } catch {
        /* datos viejos o dañados: se ignoran */
      }
      return;
    }
    const id = new URLSearchParams(window.location.search).get("paciente");
    if (id && puede("pacientes.ver")) {
      api
        .get<PacienteListado>(`/pacientes/${id}`)
        .then((p) => setPaciente({ id: p.id, nombre: `${p.apellidos}, ${p.nombres}` }))
        .catch(() => undefined);
    }
    // Solo al abrir la pantalla.
  }, []);

  async function cotizarCristal(material: { id: string; codigo: string; nombre: string }, od: OjoTexto, oi: OjoTexto, medidaId: string | null): Promise<Linea> {
    const r = await api.post<Cotizacion>("/cotizador/cotizar", { materialId: material.id, od: cuerpoOjo(od), oi: cuerpoOjo(oi) });
    const sinTarifa = [r.od, r.oi].find((o) => o && o.precio === null);
    if (sinTarifa) throw new Error(sinTarifa.mensaje ?? "No hay tarifa vigente para esta medida");
    return {
      clave: nuevaClave(),
      tipo: "cristal",
      material,
      od: r.od ? od : OJO_VACIO,
      oi: r.oi ? oi : OJO_VACIO,
      medidaId,
      precios: { od: r.od?.precio ?? null, oi: r.oi?.precio ?? null },
    };
  }

  function agregar(linea: Linea) {
    setLineas((ls) => [...ls, linea]);
    setErrores((e) => ({ ...e, lineas: "" }));
    setErrorGeneral(null);
  }

  function agregarProducto(p: ProductoVenta) {
    // El mismo producto otra vez suma una unidad a su línea.
    const existente = lineas.find((l) => l.tipo === "producto" && l.producto.id === p.id);
    if (existente && existente.tipo === "producto") {
      cambiarLinea(existente.clave, { cantidad: String((aNumero(existente.cantidad) || 0) + 1) });
      return;
    }
    agregar({ clave: nuevaClave(), tipo: "producto", producto: p, cantidad: "1" });
  }

  function cambiarLinea(clave: number, cambios: Record<string, string>) {
    setLineas((ls) => ls.map((l) => (l.clave === clave ? ({ ...l, ...cambios } as Linea) : l)));
  }

  function quitarLinea(clave: number) {
    setLineas((ls) => ls.filter((l) => l.clave !== clave));
    setErrores({});
  }

  const total = Math.round(lineas.reduce((s, l) => s + subtotal(l), 0) * 100) / 100;
  const anticipo = Math.round(pagos.reduce((s, p) => s + (FORMATO_MONTO.test(p.monto.trim()) ? aNumero(p.monto) : 0), 0) * 100) / 100;

  const hayCristales = lineas.some((l) => l.tipo === "cristal");
  const conMedida = lineas.some((l) => l.tipo === "cristal" && l.medidaId);
  const cambiarOrden = (campo: keyof OrdenBorrador, valor: string) => {
    setOrden((o) => ({ ...o, [campo]: valor }));
    setErrores((e) => (e[`orden.${campo}`] ? { ...e, [`orden.${campo}`]: "" } : e));
  };

  function validar(): Record<string, string> {
    const e: Record<string, string> = {};
    if (!lineas.length) e.lineas = "Agrega al menos un producto, cristal o servicio";
    lineas.forEach((l, i) => {
      if (l.tipo !== "cristal" && (!FORMATO_CANTIDAD.test(l.cantidad.trim()) || aNumero(l.cantidad) < 1)) e[`lineas.${i}.cantidad`] = "Entero de 1 a 999";
      if (l.tipo === "producto" && !l.producto.por_pedido && l.producto.stock !== null && aNumero(l.cantidad) > l.producto.stock) {
        e[`lineas.${i}.cantidad`] = `Solo hay ${l.producto.stock} en esta sucursal`;
      }
      if (l.tipo === "servicio") {
        if (!l.descripcion.trim()) e[`lineas.${i}.descripcion`] = "Describe el servicio";
        if (!FORMATO_MONTO.test(l.precio.trim())) e[`lineas.${i}.precio`] = "Monto con hasta 2 decimales";
      }
    });
    pagos.forEach((p, i) => {
      const conMonto = p.monto.trim() !== "";
      if (conMonto && !FORMATO_MONTO.test(p.monto.trim())) e[`pagos.${i}.monto`] = "Monto con hasta 2 decimales";
      else if (conMonto && aNumero(p.monto) <= 0) e[`pagos.${i}.monto`] = "Debe ser mayor que cero";
      if (conMonto && !p.medioPagoId) e[`pagos.${i}.medioPagoId`] = "Elige el medio de pago";
    });
    if (anticipo > total) e.pagos = `El pago no puede superar el total (${bolivianos(total)})`;
    if (hayCristales && !conMedida) {
      for (const c of ["addOd", "addOi"] as const) if (orden[c].trim() && !FORMATO_DIOPTRIAS.test(orden[c].trim())) e[`orden.${c}`] = "Número con hasta 2 decimales (ej. +2.00)";
      for (const c of ["dipOd", "dipOi", "dipTotal"] as const) if (orden[c].trim() && !FORMATO_DIP.test(orden[c].trim())) e[`orden.${c}`] = "Número con hasta 1 decimal (ej. 31.5)";
    }
    return e;
  }

  async function registrar(ev: FormEvent) {
    ev.preventDefault();
    const e = validar();
    setErrores(e);
    setErrorGeneral(Object.keys(e).length ? "Revisa los datos marcados." : null);
    if (Object.keys(e).length) return;
    setEnviando(true);
    try {
      const cuerpo = {
        pacienteId: paciente?.id ?? null,
        lineas: lineas.map((l) =>
          l.tipo === "producto"
            ? { tipo: "producto", varianteId: l.producto.id, cantidad: Number(l.cantidad) }
            : l.tipo === "cristal"
              ? { tipo: "cristal", materialId: l.material.id, od: cuerpoOjo(l.od), oi: cuerpoOjo(l.oi), medidaId: l.medidaId }
              : { tipo: "servicio", descripcion: l.descripcion, cantidad: Number(l.cantidad), precio: l.precio.trim() },
        ),
        pagos: pagos.filter((p) => p.monto.trim() !== "").map((p) => ({ medioPagoId: p.medioPagoId, monto: p.monto.trim() })),
        orden: hayCristales ? cuerpoOrden(orden, conMedida) : undefined,
      };
      const venta = await api.post<FichaVenta>("/ventas", cuerpo);
      avisos.mostrar({ tipo: "exito", mensaje: `Venta ${venta.numero} registrada.` });
      router.push(`/sistema/ventas-ordenes/${venta.id}`);
    } catch (err) {
      if (err instanceof ErrorApi && err.errores.length) setErrores(Object.fromEntries(err.errores.map((x) => [x.campo, x.mensajes[0]])));
      setErrorGeneral(mensajeDeError(err));
      setEnviando(false);
    }
  }

  /** Errores del servidor o locales de una línea (cualquier campo lineas.i.*). */
  const errorDeLinea = (i: number) =>
    Object.entries(errores)
      .filter(([c, m]) => m && c.startsWith(`lineas.${i}.`))
      .map(([, m]) => m)
      .join(" · ");

  return (
    <>
      <EncabezadoPagina
        migas={[{ texto: "Inicio", href: "/sistema" }, { texto: "Ventas y órdenes", href: "/sistema/ventas-ordenes" }, { texto: "Nueva venta" }]}
        titulo="Nueva venta"
        descripcion={
          <>
            Se registra en <strong>{sucursalActiva?.nombre ?? "—"}</strong> a tu nombre. Los precios de productos y cristales salen del inventario y de las
            tarifas; no se editan.
          </>
        }
      />

      {aviso && (
        <p className="aviso-carga aviso-carga-info" role="status">
          {aviso}
        </p>
      )}

      <form className="venta-distribucion" onSubmit={registrar} noValidate>
        <div className="venta-columna">
        <section className="tarjeta pila seccion-formulario" aria-labelledby="venta-paciente">
          <h2 id="venta-paciente" className="titulo-paso">
            <span className="numero-paso" aria-hidden="true">1</span>
            Paciente <span className="etiqueta-opcional">Opcional</span>
          </h2>
          {paciente ? (
            <div className="paciente-elegido">
              <Avatar nombre={paciente.nombre} />
              <strong>{paciente.nombre}</strong>
              <button
                type="button"
                className="btn btn-borde btn-compacto"
                onClick={() => {
                  setPaciente(null);
                  // Las medidas del paciente ya no corresponden: los cristales se quedan, sin medida vinculada.
                  setLineas((ls) => ls.map((l) => (l.tipo === "cristal" ? { ...l, medidaId: null } : l)));
                }}
              >
                Quitar
              </button>
            </div>
          ) : puede("pacientes.ver") ? (
            <BuscarPaciente alElegir={(p) => setPaciente({ id: p.id, nombre: `${p.apellidos}, ${p.nombres}` })} />
          ) : (
            <p className="texto-suave m-0">
              Venta sin paciente (no tienes permiso para buscar pacientes).
            </p>
          )}
          {errores.pacienteId && <span className="campo-error">{errores.pacienteId}</span>}
        </section>

        <section className="tarjeta pila seccion-formulario" aria-labelledby="venta-agregar">
          <h2 id="venta-agregar" className="titulo-paso">
            <span className="numero-paso" aria-hidden="true">2</span>
            Qué se vende
          </h2>
          <div className="selector-segmentos" role="group" aria-label="Tipo de línea">
            <button type="button" className="segmento" aria-pressed={agregando === "producto"} onClick={() => setAgregando("producto")}>
              Producto
            </button>
            {puede("cotizador.usar") && (
              <button type="button" className="segmento" aria-pressed={agregando === "cristal"} onClick={() => setAgregando("cristal")}>
                Cristal
              </button>
            )}
            <button type="button" className="segmento" aria-pressed={agregando === "servicio"} onClick={() => setAgregando("servicio")}>
              Servicio
            </button>
          </div>
          {agregando === "producto" && <AgregarProducto alElegir={agregarProducto} />}
          {agregando === "cristal" && (
            <AgregarCristal
              paciente={paciente}
              cotizar={cotizarCristal}
              alAgregar={(l) => {
                agregar(l);
                setAgregando(null);
              }}
              alCancelar={() => setAgregando(null)}
            />
          )}
          {agregando === "servicio" && (
            <AgregarServicio
              alAgregar={(descripcion, cantidad, precio) => {
                agregar({ clave: nuevaClave(), tipo: "servicio", descripcion, cantidad, precio });
                setAgregando(null);
              }}
              alCancelar={() => setAgregando(null)}
            />
          )}

          <div className="tabla-caja">
            <table className="tabla">
              <caption className="solo-lector">Líneas de la venta</caption>
              <thead>
                <tr>
                  <th scope="col">Detalle</th>
                  <th scope="col">Tipo</th>
                  <th scope="col" style={{ width: 110 }}>
                    Cantidad
                  </th>
                  <th scope="col" className="num">
                    Precio
                  </th>
                  <th scope="col" className="num">
                    Subtotal
                  </th>
                  <th scope="col">
                    <span className="solo-lector">Quitar</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {lineas.length === 0 && (
                  <tr>
                    <td colSpan={6} className="texto-suave">
                      Todavía no hay líneas.
                    </td>
                  </tr>
                )}
                {lineas.map((l, i) => {
                  const error = errorDeLinea(i);
                  return (
                    <tr key={l.clave}>
                      <td>
                        {l.tipo === "producto" && (
                          <>
                            <strong>{l.producto.codigo_interno}</strong> · {l.producto.producto}
                            <span className="texto-suave">{[l.producto.color, l.producto.talla].filter(Boolean).map((t) => ` · ${t}`)}</span>
                          </>
                        )}
                        {l.tipo === "cristal" && (
                          <>
                            <strong>Cristal {l.material.codigo}</strong> · {l.material.nombre}
                            <div className="texto-suave fs-sm">
                              {!vacio(l.od) && `OD ${resumenOjo(l.od)} (${bolivianos(l.precios.od)})`}
                              {!vacio(l.od) && !vacio(l.oi) && " · "}
                              {!vacio(l.oi) && `OI ${resumenOjo(l.oi)} (${bolivianos(l.precios.oi)})`}
                              {l.medidaId && " · medida del paciente"}
                            </div>
                          </>
                        )}
                        {l.tipo === "servicio" && (
                          <input
                            aria-label="Descripción del servicio"
                            value={l.descripcion}
                            maxLength={200}
                            onChange={(e) => cambiarLinea(l.clave, { descripcion: e.target.value })}
                          />
                        )}
                        {error && <span className="campo-error">{error}</span>}
                      </td>
                      <td>
                        {l.tipo === "producto" && l.producto.por_pedido ? (
                          <Insignia tono="info">Por pedido</Insignia>
                        ) : (
                          NOMBRE_TIPO_LINEA[l.tipo]
                        )}
                        {l.tipo === "producto" && !l.producto.por_pedido && <div className="texto-suave" style={{ fontSize: 12 }}>Stock: {l.producto.stock}</div>}
                      </td>
                      <td>
                        {l.tipo === "cristal" ? (
                          <span className="texto-suave">{[l.od, l.oi].filter((o) => !vacio(o)).length} ojo(s)</span>
                        ) : (
                          <input
                            aria-label="Cantidad"
                            inputMode="numeric"
                            value={l.cantidad}
                            maxLength={3}
                            onChange={(e) => cambiarLinea(l.clave, { cantidad: e.target.value })}
                          />
                        )}
                      </td>
                      <td className="num">
                        {l.tipo === "producto" && bolivianos(l.producto.precio_venta)}
                        {l.tipo === "cristal" && <span className="texto-suave">por ojo</span>}
                        {l.tipo === "servicio" && (
                          <input
                            aria-label="Precio del servicio"
                            inputMode="decimal"
                            value={l.precio}
                            maxLength={11}
                            style={{ textAlign: "right", maxWidth: 110 }}
                            onChange={(e) => cambiarLinea(l.clave, { precio: e.target.value })}
                          />
                        )}
                      </td>
                      <td className="num fw-600">{bolivianos(subtotal(l))}</td>
                      <td>
                        <button type="button" className="btn btn-borde btn-compacto" onClick={() => quitarLinea(l.clave)} aria-label={`Quitar línea ${i + 1}`}>
                          Quitar
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row" colSpan={4}>
                    Total
                  </th>
                  <td className="num fw-700">{bolivianos(total)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
          {(errores.lineas || errores["lineas"]) && <span className="campo-error">{errores.lineas}</span>}
        </section>

        {hayCristales && (
          <section className="tarjeta pila seccion-formulario" aria-labelledby="venta-orden">
            <h2 id="venta-orden" className="titulo-paso">
              <span className="numero-paso" aria-hidden="true">3</span>
              Orden de trabajo
            </h2>
            <p className="texto-suave m-0 fs-md">
              Se crea con la venta porque lleva cristales. La graduación se copia de los cristales y ya no se edita; los datos del laboratorio se pueden
              completar después.
            </p>
            <div className="formulario-grilla">
              <CamposLaboratorio
                valores={orden}
                errores={Object.fromEntries(Object.entries(errores).filter(([c]) => c.startsWith("orden.")).map(([c, m]) => [c.slice(6), m]))}
                cambiar={cambiarOrden}
              />
            </div>
            {conMedida ? (
              <p className="texto-suave m-0 fs-md">
                ADD y DIP se copian de la medida del paciente.
              </p>
            ) : (
              <div className="formulario-grilla">
                {(
                  [
                    ["addOd", "ADD OD", "+2.00"],
                    ["addOi", "ADD OI", "+2.00"],
                    ["dipOd", "DIP OD", "31.5"],
                    ["dipOi", "DIP OI", "31.5"],
                    ["dipTotal", "DIP total", "63"],
                  ] as const
                ).map(([campo, etiqueta, ejemplo]) => (
                  <div className="campo" key={campo}>
                    <label htmlFor={`orden-${campo}`}>{etiqueta}</label>
                    <input
                      id={`orden-${campo}`}
                      inputMode="decimal"
                      maxLength={7}
                      placeholder={ejemplo}
                      value={orden[campo]}
                      onChange={(e) => cambiarOrden(campo, e.target.value)}
                      aria-invalid={errores[`orden.${campo}`] ? true : undefined}
                    />
                    {errores[`orden.${campo}`] && <span className="campo-error">{errores[`orden.${campo}`]}</span>}
                  </div>
                ))}
              </div>
            )}
            {errores.orden && <span className="campo-error">{errores.orden}</span>}
          </section>
        )}

        <section className="tarjeta pila seccion-formulario" aria-labelledby="venta-pago">
          <h2 id="venta-pago" className="titulo-paso">
            <span className="numero-paso" aria-hidden="true">{hayCristales ? 4 : 3}</span>
            Anticipo o pago <span className="etiqueta-opcional">Opcional</span>
          </h2>
          {opciones && opciones.mediosPago.length === 0 && (
            <p className="aviso-carga aviso-carga-atencion m-0">
              No hay medios de pago activos: la administradora los crea en Administración → Medios de pago. La venta se puede registrar sin pago.
            </p>
          )}
          {pagos.map((p, i) => (
            <div key={i} className="formulario-grilla">
              <div className="campo">
                <label htmlFor={`pago-medio-${i}`}>Medio de pago</label>
                <select
                  id={`pago-medio-${i}`}
                  value={p.medioPagoId}
                  onChange={(e) => setPagos((ps) => ps.map((x, j) => (j === i ? { ...x, medioPagoId: e.target.value } : x)))}
                  aria-invalid={errores[`pagos.${i}.medioPagoId`] ? true : undefined}
                >
                  <option value="">Elegir…</option>
                  {opciones?.mediosPago.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.nombre}
                    </option>
                  ))}
                </select>
                {errores[`pagos.${i}.medioPagoId`] && <span className="campo-error">{errores[`pagos.${i}.medioPagoId`]}</span>}
              </div>
              <div className="campo">
                <label htmlFor={`pago-monto-${i}`}>Monto (Bs)</label>
                <input
                  id={`pago-monto-${i}`}
                  inputMode="decimal"
                  value={p.monto}
                  maxLength={11}
                  placeholder="0.00"
                  onChange={(e) => setPagos((ps) => ps.map((x, j) => (j === i ? { ...x, monto: e.target.value } : x)))}
                  aria-invalid={errores[`pagos.${i}.monto`] ? true : undefined}
                />
                {errores[`pagos.${i}.monto`] && <span className="campo-error">{errores[`pagos.${i}.monto`]}</span>}
              </div>
              {pagos.length > 1 && (
                <div className="campo self-fin">
                  <button type="button" className="btn btn-borde btn-compacto" onClick={() => setPagos((ps) => ps.filter((_, j) => j !== i))}>
                    Quitar medio
                  </button>
                </div>
              )}
            </div>
          ))}
          <div className="botones-fila items-centro">
            {pagos.length < 5 && (
              <button type="button" className="btn btn-borde btn-compacto" onClick={() => setPagos((ps) => [...ps, { medioPagoId: "", monto: "" }])}>
                Agregar otro medio
              </button>
            )}
            <button type="button" className="btn btn-borde btn-compacto" disabled={total <= 0} onClick={() => setPagos([{ medioPagoId: pagos[0]?.medioPagoId ?? "", monto: total.toFixed(2) }])}>
              Pago completo
            </button>
          </div>
          {errores.pagos && <span className="campo-error">{errores.pagos}</span>}
          <p className="texto-suave m-0 fs-sm">
            El anticipo mínimo no está definido: se puede registrar la venta sin pago y cobrar el saldo después.
          </p>
        </section>

        {errorGeneral && (
          <p className="mensaje-error" role="alert">
            {errorGeneral}
          </p>
        )}
        </div>

        {/* Resumen siempre a la vista: a la derecha en el escritorio, fijo abajo en el celular. */}
        <aside className="tarjeta resumen-venta" aria-label="Resumen de la venta">
          <h2>Resumen de la venta</h2>
          <p className="texto-suave m-0 fs-sm resumen-detalle">
            {lineas.length === 0 ? "Todavía no hay líneas." : `${lineas.length} línea${lineas.length === 1 ? "" : "s"}`}
          </p>
          <dl aria-live="polite">
            <dt>Total</dt>
            <dd className="resumen-total">{bolivianos(total)}</dd>
            <dt className="resumen-detalle">Paga ahora</dt>
            <dd className="resumen-detalle">{bolivianos(anticipo)}</dd>
            <dt>Saldo</dt>
            <dd>{bolivianos(Math.max(0, Math.round((total - anticipo) * 100) / 100))}</dd>
          </dl>
          <button type="submit" className="btn btn-principal btn-confirmar-venta" disabled={enviando || !sucursalActiva}>
            {enviando ? "Registrando…" : "Registrar venta"}
          </button>
          <Link href="/sistema/ventas-ordenes" className="btn btn-borde resumen-detalle">
            Cancelar
          </Link>
        </aside>
      </form>
    </>
  );
}

function cuerpoOrden(o: OrdenBorrador, conMedida: boolean) {
  const t = (v: string) => v.trim() || null;
  return {
    laboratorio: t(o.laboratorio),
    montura: t(o.montura),
    fechaPrometida: o.fechaPrometida || null,
    indicaciones: t(o.indicaciones),
    ...(conMedida ? {} : { addOd: t(o.addOd), addOi: t(o.addOi), dipOd: t(o.dipOd), dipOi: t(o.dipOi), dipTotal: t(o.dipTotal) }),
  };
}

function resumenOjo(o: OjoTexto): string {
  return [o.esfera && `Esf. ${o.esfera}`, o.cilindro && `Cil. ${o.cilindro}`, o.eje && `Eje ${o.eje}°`].filter(Boolean).join(" ");
}

/** Busca pacientes activos (al menos 2 letras). */
function BuscarPaciente({ alElegir }: { alElegir: (p: PacienteListado) => void }) {
  const id = useId();
  const [busqueda, setBusqueda] = useState("");
  const [resultados, setResultados] = useState<PacienteListado[] | null>(null);

  useEffect(() => {
    const texto = busqueda.trim();
    if (texto.length < 2) {
      setResultados(null);
      return;
    }
    const control = new AbortController();
    const espera = window.setTimeout(() => {
      api
        .get<Pagina<PacienteListado>>("/pacientes", { consulta: { busqueda: texto, tamano: 8 }, senal: control.signal })
        .then((r) => setResultados(r.datos))
        .catch(() => undefined);
    }, 250);
    return () => {
      window.clearTimeout(espera);
      control.abort();
    };
  }, [busqueda]);

  return (
    <div className="campo campo-ancho">
      <label htmlFor={id}>Buscar paciente</label>
      <input id={id} type="search" placeholder="Nombre, apellido o C.I." value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
      {resultados && (
        <ul className="lista-notas mt-2" aria-label="Pacientes encontrados">
          {resultados.length === 0 && <li className="texto-suave">Sin resultados.</li>}
          {resultados.map((p) => (
            <li key={p.id}>
              <button type="button" className="btn btn-borde btn-compacto" onClick={() => alElegir(p)}>
                Elegir
              </button>{" "}
              {p.apellidos}, {p.nombres}
              <span className="texto-suave">
                {p.ci ? ` · C.I. ${p.ci}` : ""}
                {p.tipo === "externo" ? " · externo" : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Buscador de productos (también lector de códigos: Enter con un código exacto lo agrega). */
function AgregarProducto({ alElegir }: { alElegir: (p: ProductoVenta) => void }) {
  const id = useId();
  const [busqueda, setBusqueda] = useState("");
  const [resultados, setResultados] = useState<ProductoVenta[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const texto = busqueda.trim();
    if (!texto) {
      setResultados(null);
      return;
    }
    const control = new AbortController();
    const espera = window.setTimeout(() => {
      api
        .get<ProductoVenta[]>("/ventas/productos", { consulta: { busqueda: texto }, senal: control.signal })
        .then(setResultados)
        .catch((e) => {
          if (!control.signal.aborted) setError(mensajeDeError(e));
        });
    }, 200);
    return () => {
      window.clearTimeout(espera);
      control.abort();
    };
  }, [busqueda]);

  function elegir(p: ProductoVenta) {
    if (p.precio_venta === null) {
      setError(`${p.codigo_interno} no tiene precio de venta: complétalo en Inventario.`);
      return;
    }
    setError(null);
    alElegir(p);
    setBusqueda("");
    setResultados(null);
  }

  async function alPresionar(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const texto = busqueda.trim();
    if (!texto) return;
    try {
      const r = await api.get<ProductoVenta[]>("/ventas/productos", { consulta: { busqueda: texto } });
      const exacto = r.find((p) => p.codigo_interno.toUpperCase() === texto.toUpperCase() || p.codigo_barras === texto);
      if (exacto) elegir(exacto);
      else setResultados(r);
    } catch (err) {
      setError(mensajeDeError(err));
    }
  }

  return (
    <div className="campo campo-ancho">
      <label htmlFor={id}>Buscar producto o escanear su código</label>
      <input
        id={id}
        type="search"
       
        placeholder="Código, nombre, color o marca"
        value={busqueda}
        autoFocus
        onChange={(e) => {
          setBusqueda(e.target.value);
          setError(null);
        }}
        onKeyDown={alPresionar}
      />
      {error && <span className="campo-error">{error}</span>}
      {resultados && (
        <ul className="lista-notas mt-2" aria-label="Productos encontrados">
          {resultados.length === 0 && <li className="texto-suave">Sin resultados.</li>}
          {resultados.map((p) => {
            const sinStock = !p.por_pedido && (p.stock ?? 0) <= 0;
            return (
              <li key={p.id}>
                <button type="button" className="btn btn-borde btn-compacto" onClick={() => elegir(p)} disabled={sinStock}>
                  Agregar
                </button>{" "}
                <strong>{p.codigo_interno}</strong> · {p.producto}
                <span className="texto-suave">
                  {[p.color, p.talla].filter(Boolean).map((t) => ` · ${t}`)} · {bolivianos(p.precio_venta)} ·{" "}
                  {p.por_pedido ? "por pedido" : sinStock ? "sin stock en esta sucursal" : `stock ${p.stock}`}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Cristal: material, medida por ojo (o la del paciente) y precio de la tarifa vigente. */
function AgregarCristal({
  paciente,
  cotizar,
  alAgregar,
  alCancelar,
}: {
  paciente: PacienteElegido | null;
  cotizar: (material: { id: string; codigo: string; nombre: string }, od: OjoTexto, oi: OjoTexto, medidaId: string | null) => Promise<Linea>;
  alAgregar: (l: Linea) => void;
  alCancelar: () => void;
}) {
  const { puede } = useSesion();
  const id = useId();
  const [material, setMaterial] = useState<MaterialListado | null>(null);
  const [busqueda, setBusqueda] = useState("");
  const [materiales, setMateriales] = useState<MaterialListado[] | null>(null);
  const [od, setOd] = useState<OjoTexto>(OJO_VACIO);
  const [oi, setOi] = useState<OjoTexto>(OJO_VACIO);
  const [medida, setMedida] = useState<MedidaParaCotizar | null>(null);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [trabajando, setTrabajando] = useState(false);

  useEffect(() => {
    const texto = busqueda.trim();
    if (!texto) {
      setMateriales(null);
      return;
    }
    const control = new AbortController();
    const espera = window.setTimeout(() => {
      api
        .get<Pagina<MaterialListado>>("/cotizador/materiales", { consulta: { busqueda: texto, tamano: 10 }, senal: control.signal })
        .then((r) => setMateriales(r.datos))
        .catch(() => undefined);
    }, 200);
    return () => {
      window.clearTimeout(espera);
      control.abort();
    };
  }, [busqueda]);

  async function usarMedida() {
    if (!paciente) return;
    setTrabajando(true);
    setError(null);
    try {
      const r = await api.get<{ medida: MedidaParaCotizar | null }>(`/cotizador/medida-paciente/${paciente.id}`);
      if (!r.medida) {
        setError("El paciente no tiene medidas registradas: escribe la medida a mano.");
        return;
      }
      const m = r.medida;
      setMedida(m);
      setOd({ esfera: comoCampo(m.esfera_od), cilindro: comoCampo(m.cilindro_od), eje: comoCampo(m.eje_od, 0) });
      setOi({ esfera: comoCampo(m.esfera_oi), cilindro: comoCampo(m.cilindro_oi), eje: comoCampo(m.eje_oi, 0) });
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setTrabajando(false);
    }
  }

  function cambiar(lado: "od" | "oi", campo: keyof OjoTexto, valor: string) {
    (lado === "od" ? setOd : setOi)((o) => ({ ...o, [campo]: valor }));
    // Si se corrige a mano, deja de ser "la medida del paciente".
    setMedida(null);
  }

  async function agregar() {
    const e: Record<string, string> = {};
    if (!material) e.material = "Elige el material";
    for (const [lado, ojo] of [
      ["od", od],
      ["oi", oi],
    ] as const) {
      if (ojo.esfera.trim() && !FORMATO_DIOPTRIAS.test(ojo.esfera.trim())) e[`${lado}.esfera`] = "Ej. -1.25";
      if (ojo.cilindro.trim() && !FORMATO_DIOPTRIAS.test(ojo.cilindro.trim())) e[`${lado}.cilindro`] = "Ej. -0.75";
      if (ojo.eje.trim() && !FORMATO_EJE.test(ojo.eje.trim())) e[`${lado}.eje`] = "Entero";
    }
    if (vacio(od) && vacio(oi)) e["od.esfera"] = "Ingresa la medida de al menos un ojo";
    setErrores(e);
    setError(null);
    if (Object.keys(e).length) return;
    setTrabajando(true);
    try {
      alAgregar(await cotizar(material!, od, oi, medida?.id ?? null));
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setTrabajando(false);
    }
  }

  return (
    <div className="pila" style={{ borderLeft: "3px solid var(--dorado, #D0AD5C)", paddingLeft: 12 }}>
      {material ? (
        <div className="botones-fila items-centro">
          <strong>
            Cristal {material.codigo} · {material.nombre}
          </strong>
          {material.tarifas_vigentes === 0 && <Insignia tono="atencion">Sin precios vigentes</Insignia>}
          <button type="button" className="btn btn-borde btn-compacto" onClick={() => setMaterial(null)}>
            Cambiar
          </button>
        </div>
      ) : (
        <div className="campo">
          <label htmlFor={id}>Material (código o nombre)</label>
          <input id={id} type="search" placeholder="Ej. 101" value={busqueda} autoFocus onChange={(e) => setBusqueda(e.target.value)} />
          {errores.material && <span className="campo-error">{errores.material}</span>}
          {materiales && (
            <ul className="lista-notas mt-2" aria-label="Materiales encontrados">
              {materiales.length === 0 && <li className="texto-suave">Sin resultados.</li>}
              {materiales.map((m) => (
                <li key={m.id}>
                  <button
                    type="button"
                    className="btn btn-borde btn-compacto"
                    onClick={() => {
                      setMaterial(m);
                      setBusqueda("");
                      setErrores((x) => ({ ...x, material: "" }));
                    }}
                  >
                    Elegir
                  </button>{" "}
                  <strong>{m.codigo}</strong> · {m.nombre}
                  <span className="texto-suave">{m.tarifas_vigentes === 0 ? " · sin precios vigentes" : ""}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <div className="botones-fila items-centro">
        {paciente && puede("pacientes.ver") && (
          <button type="button" className="btn btn-borde btn-compacto" onClick={usarMedida} disabled={trabajando}>
            Usar la última medida de {paciente.nombre}
          </button>
        )}
        {medida && (
          <span className="texto-suave fs-sm">
            {medida.origen === "receta_externa" ? "Receta externa" : "Consulta"} del {new Date(medida.fecha).toLocaleDateString("es-BO", { timeZone: "America/La_Paz" })}
          </span>
        )}
      </div>
      <div className="tabla-caja">
        <table className="tabla tabla-ojos">
          <caption className="solo-lector">Medida por ojo</caption>
          <thead>
            <tr>
              <th scope="col">Ojo</th>
              <th scope="col">Esfera</th>
              <th scope="col">Cilindro</th>
              <th scope="col">Eje</th>
            </tr>
          </thead>
          <tbody>
            {(
              [
                ["od", "OD", od],
                ["oi", "OI", oi],
              ] as const
            ).map(([lado, nombre, ojo]) => (
              <tr key={lado}>
                <th scope="row">{nombre}</th>
                {(["esfera", "cilindro", "eje"] as const).map((campo) => {
                  const err = errores[`${lado}.${campo}`];
                  return (
                    <td key={campo}>
                      <input
                        inputMode={campo === "eje" ? "numeric" : "decimal"}
                        aria-label={`${campo[0].toUpperCase()}${campo.slice(1)} ${nombre}`}
                        value={ojo[campo]}
                        maxLength={campo === "eje" ? 3 : 7}
                        onChange={(e) => cambiar(lado, campo, e.target.value)}
                        aria-invalid={err ? true : undefined}
                      />
                      {err && <span className="campo-error">{err}</span>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="texto-suave m-0 fs-sm">
        Un ojo vacío no se vende. Sin esfera o sin cilindro se cotiza con 0.00; el eje no cambia el precio.
      </p>
      {error && (
        <p className="mensaje-error" role="alert">
          {error}
        </p>
      )}
      <div className="botones-fila">
        <button type="button" className="btn btn-principal btn-compacto" onClick={agregar} disabled={trabajando}>
          {trabajando ? "Calculando…" : "Agregar cristal"}
        </button>
        <button type="button" className="btn btn-borde btn-compacto" onClick={alCancelar}>
          Cancelar
        </button>
      </div>
    </div>
  );
}

/** Servicio con descripción y precio libres (único precio que se escribe a mano). */
function AgregarServicio({ alAgregar, alCancelar }: { alAgregar: (descripcion: string, cantidad: string, precio: string) => void; alCancelar: () => void }) {
  const [descripcion, setDescripcion] = useState("");
  const [cantidad, setCantidad] = useState("1");
  const [precio, setPrecio] = useState("");
  const [errores, setErrores] = useState<Record<string, string>>({});

  function agregar() {
    const e: Record<string, string> = {};
    if (!descripcion.trim()) e.descripcion = "Describe el servicio";
    if (!FORMATO_CANTIDAD.test(cantidad.trim()) || aNumero(cantidad) < 1) e.cantidad = "Entero de 1 a 999";
    if (!FORMATO_MONTO.test(precio.trim())) e.precio = "Monto con hasta 2 decimales";
    setErrores(e);
    if (!Object.keys(e).length) alAgregar(descripcion.trim(), cantidad.trim(), precio.trim());
  }

  return (
    <div className="formulario-grilla">
      <div className="campo campo-doble">
        <label htmlFor="servicio-descripcion">Descripción</label>
        <input id="servicio-descripcion" value={descripcion} maxLength={200} autoFocus onChange={(e) => setDescripcion(e.target.value)} placeholder="Ej. Ajuste de montura" />
        {errores.descripcion && <span className="campo-error">{errores.descripcion}</span>}
      </div>
      <div className="campo">
        <label htmlFor="servicio-cantidad">Cantidad</label>
        <input id="servicio-cantidad" inputMode="numeric" value={cantidad} maxLength={3} onChange={(e) => setCantidad(e.target.value)} />
        {errores.cantidad && <span className="campo-error">{errores.cantidad}</span>}
      </div>
      <div className="campo">
        <label htmlFor="servicio-precio">Precio unitario (Bs)</label>
        <input id="servicio-precio" inputMode="decimal" value={precio} maxLength={11} onChange={(e) => setPrecio(e.target.value)} />
        {errores.precio && <span className="campo-error">{errores.precio}</span>}
      </div>
      <div className="formulario-pie">
        <div className="botones-fila">
          <button type="button" className="btn btn-principal btn-compacto" onClick={agregar}>
            Agregar servicio
          </button>
          <button type="button" className="btn btn-borde btn-compacto" onClick={alCancelar}>
            Cancelar
          </button>
        </div>
      </div>
    </div>
  );
}
