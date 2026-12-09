"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { SinAcceso } from "@/components/sistema/SinAcceso";
import { useSesion } from "@/components/sistema/SesionProvider";
import { useAvisos } from "@/components/ui/Avisos";
import { BotonExportar } from "@/components/ui/BotonExportar";
import { EstadoError } from "@/components/ui/Estados";
import { Campo, useFormulario, type Errores } from "@/components/ui/Formulario";
import { Insignia } from "@/components/ui/Insignia";
import { ModalConfirmacion } from "@/components/ui/ModalConfirmacion";
import { TablaDatos, type Columna } from "@/components/ui/TablaDatos";
import { api, mensajeDeError } from "@/lib/api";
import {
  hoyLaPaz,
  PERMISO_REGISTRAR_EGRESO,
  PERMISO_VER_PROPIA,
  PERMISO_VER_SUCURSAL,
  type AlcanceCaja,
  type MovimientoCaja,
  type OpcionesCaja,
  type ResumenCaja,
  type TotalesAgrupados,
} from "@/lib/caja";
import { bolivianos } from "@/lib/inventario";
import { fechaHora } from "@/lib/ventas";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";

const MAX_BYTES = 5 * 1024 * 1024;

/**
 * Caja (H9). Los ingresos de los pagos y los egresos de las reversiones (al anular una venta)
 * los registra la venta en la misma operación; aquí se consultan, se registran egresos manuales
 * y se anulan los mal registrados (K6). Apertura, cierre y arqueo: pendientes de la dueña.
 */
export default function CajaPage() {
  const { puede, sesion, sucursalActiva } = useSesion();
  const avisos = useAvisos();
  const vePropia = puede(PERMISO_VER_PROPIA);
  const veSucursal = puede(PERMISO_VER_SUCURSAL);
  const registraEgreso = puede(PERMISO_REGISTRAR_EGRESO);
  const [alcance, setAlcance] = useState<AlcanceCaja>(vePropia ? "propia" : "sucursal");
  const [desde, setDesde] = useState(hoyLaPaz);
  const [hasta, setHasta] = useState(hoyLaPaz);
  const [sucursalId, setSucursalId] = useState("");
  const [usuarioId, setUsuarioId] = useState("");
  const [medioPagoId, setMedioPagoId] = useState("");
  const [tipo, setTipo] = useState<"" | "ingreso" | "egreso">("");
  const [busqueda, setBusqueda] = useState("");
  const [opciones, setOpciones] = useState<OpcionesCaja | null>(null);
  const [resumen, setResumen] = useState<ResumenCaja | null>(null);
  const [errorResumen, setErrorResumen] = useState<string | null>(null);
  const [recargar, setRecargar] = useState(0);
  const [registrando, setRegistrando] = useState(false);
  const [anulando, setAnulando] = useState<MovimientoCaja | null>(null);
  const [motivo, setMotivo] = useState("");

  const filtros = {
    alcance,
    desde: desde || undefined,
    hasta: hasta || undefined,
    sucursalId: alcance === "sucursal" ? sucursalId || undefined : undefined,
    usuarioId: alcance === "sucursal" ? usuarioId || undefined : undefined,
    medioPagoId: medioPagoId || undefined,
    tipo: tipo || undefined,
  };
  const claveFiltros = JSON.stringify(filtros);

  useEffect(() => {
    if (!vePropia && !veSucursal) return;
    api
      .get<OpcionesCaja>("/caja/opciones")
      .then(setOpciones)
      .catch(() => setOpciones({ mediosPago: [], tiposEgreso: [], usuarios: [] }));
  }, [vePropia, veSucursal, recargar]);

  useEffect(() => {
    if (!vePropia && !veSucursal) return;
    let vigente = true;
    setErrorResumen(null);
    api
      .get<ResumenCaja>("/caja/resumen", { consulta: { ...JSON.parse(claveFiltros), busqueda: busqueda || undefined } })
      .then((r) => vigente && setResumen(r))
      .catch((e) => vigente && setErrorResumen(mensajeDeError(e)));
    return () => {
      vigente = false;
    };
  }, [claveFiltros, busqueda, recargar, vePropia, veSucursal]);

  if (!vePropia && !veSucursal) return <SinAcceso seccion="Caja" />;

  const puedeAnular = (m: MovimientoCaja) =>
    registraEgreso && m.origen === "egreso_manual" && !m.anulado && (m.usuario_id === sesion.usuario.id || veSucursal);

  const columnas: Columna<MovimientoCaja>[] = [
    { clave: "fecha", sinCorte: true, titulo: "Fecha", ordenable: true, celda: (m) => <span className="sin-corte">{fechaHora(m.creado_en)}</span> },
    {
      clave: "concepto",
      titulo: "Concepto",
      celda: (m) => (
        <div>
          {m.venta_id ? (
            <Link href={`/sistema/ventas-ordenes/${m.venta_id}`} className="enlace-fila">
              {m.origen === "pago" ? "Pago" : "Reversión"} · venta {m.venta_numero}
            </Link>
          ) : (
            <strong>{m.tipo_egreso}</strong>
          )}
          {m.descripcion && <div className="texto-suave fs-sm">{m.descripcion}</div>}
          {m.anulado && (
            <div className="texto-suave fs-sm">
              Anulado por {m.anulado_por}: {m.motivo_anulacion}
            </div>
          )}
        </div>
      ),
    },
    { clave: "medio", prioridad: "secundaria" as const, titulo: "Medio", celda: (m) => m.medio_pago },
    ...(alcance === "sucursal"
      ? [
          { clave: "sucursal", prioridad: "terciaria" as const, titulo: "Sucursal", celda: (m: MovimientoCaja) => m.sucursal },
          { clave: "usuario", prioridad: "secundaria" as const, titulo: "Usuario", celda: (m: MovimientoCaja) => m.usuario },
        ]
      : []),
    {
      clave: "comprobante", prioridad: "terciaria" as const,
      titulo: "Comprobante",
      celda: (m) =>
        m.tiene_comprobante ? (
          <a href={`/api/caja/movimientos/${m.id}/comprobante`} target="_blank" rel="noopener noreferrer" className="enlace-fila">
            {m.comprobante_numero ?? "Ver archivo"}
          </a>
        ) : (
          (m.comprobante_numero ?? <span className="texto-suave">—</span>)
        ),
    },
    {
      clave: "monto",
      titulo: "Monto",
      ordenable: true,
      alinear: "derecha",
      celda: (m) => (
        <span className="sin-corte" style={{ textDecoration: m.anulado ? "line-through" : undefined }}>
          {m.tipo === "ingreso" ? "+" : "−"} {bolivianos(m.monto)}
        </span>
      ),
    },
    {
      clave: "estado",
      titulo: "Tipo",
      celda: (m) =>
        m.anulado ? (
          <Insignia tono="neutro">Anulado</Insignia>
        ) : m.tipo === "ingreso" ? (
          <Insignia tono="exito">Ingreso</Insignia>
        ) : (
          <Insignia tono="atencion">Egreso</Insignia>
        ),
    },
    ...(registraEgreso
      ? [
          {
            clave: "acciones",
            titulo: "Acciones",
            celda: (m: MovimientoCaja) =>
              puedeAnular(m) ? (
                <button type="button" className="btn btn-borde btn-compacto" onClick={() => setAnulando(m)}>
                  Anular
                </button>
              ) : null,
          },
        ]
      : []),
  ];

  return (
    <>
      <EncabezadoPagina
        titulo="Caja"
        editorial
        migas={[{ texto: "Inicio", href: "/sistema" }, { texto: "Caja" }]}
        descripcion={<>Cada pago de una venta entra solo como ingreso; al anular una venta, sus pagos salen como egreso. Los egresos manuales se anulan con un
            motivo, no se borran.</>}
        acciones={<>{registraEgreso && !registrando && (
          <button type="button" className="btn btn-principal" onClick={() => setRegistrando(true)}>
            Registrar egreso
          </button>
        )}</>}
      />

      {vePropia && veSucursal && (
        <div className="pestanas" role="tablist" aria-label="Vista de la caja">
          {(
            [
              ["propia", "Mi caja"],
              ["sucursal", "Caja de la sucursal"],
            ] as const
          ).map(([valor, titulo]) => (
            <button key={valor} type="button" className="pestana" role="tab" aria-selected={alcance === valor} onClick={() => setAlcance(valor)}>
              {titulo}
            </button>
          ))}
        </div>
      )}

      {registrando && (
        <div className="tarjeta">
          <h2 className="subtitulo-formulario">Registrar egreso{sucursalActiva ? ` en ${sucursalActiva.nombre}` : ""}</h2>
          {sucursalActiva ? (
            <FormularioEgreso
              opciones={opciones}
              alCancelar={() => setRegistrando(false)}
              alGuardar={(m) => {
                setRegistrando(false);
                setRecargar((n) => n + 1);
                avisos.mostrar({ tipo: "exito", mensaje: `Egreso de ${bolivianos(m.monto)} registrado.` });
              }}
            />
          ) : (
            <p className="mensaje-error">Elige la sucursal activa en la parte superior para registrar el egreso.</p>
          )}
        </div>
      )}

      <div className="barra-filtros" role="group" aria-label="Filtros de la caja">
        <label>
          <span>Desde</span>
          <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} />
        </label>
        <label>
          <span>Hasta</span>
          <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} />
        </label>
        {alcance === "sucursal" && sesion.sucursales.length > 1 && (
          <label>
            <span>Sucursal</span>
            <select value={sucursalId} onChange={(e) => setSucursalId(e.target.value)}>
              <option value="">Todas</option>
              {sesion.sucursales.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nombre}
                </option>
              ))}
            </select>
          </label>
        )}
        {alcance === "sucursal" && (
          <label>
            <span>Usuario</span>
            <select value={usuarioId} onChange={(e) => setUsuarioId(e.target.value)}>
              <option value="">Todos</option>
              {opciones?.usuarios.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.nombre}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          <span>Medio de pago</span>
          <select value={medioPagoId} onChange={(e) => setMedioPagoId(e.target.value)}>
            <option value="">Todos</option>
            {opciones?.mediosPago.map((m) => (
              <option key={m.id} value={m.id}>
                {m.nombre}
                {m.activo ? "" : " (inactivo)"}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Tipo</span>
          <select value={tipo} onChange={(e) => setTipo(e.target.value as typeof tipo)}>
            <option value="">Ingresos y egresos</option>
            <option value="ingreso">Ingresos</option>
            <option value="egreso">Egresos</option>
          </select>
        </label>
      </div>

      {errorResumen ? (
        <EstadoError mensaje={errorResumen} />
      ) : (
        resumen && <Resumen resumen={resumen} alcance={alcance} />
      )}

      <TablaDatos<MovimientoCaja>
        ruta="/caja/movimientos"
        etiqueta="Movimientos de caja"
        columnas={columnas}
        claveFila={(m) => m.id}
        buscador="Número de venta, descripción o comprobante"
        alBuscar={setBusqueda}
        ordenInicial={{ columna: "fecha", direccion: "desc" }}
        filtros={filtros}
        recargar={recargar}
        vacio={{ titulo: "No hay movimientos con estos filtros", descripcion: "Cambia las fechas para ver otros días." }}
        acciones={<BotonExportar alExportar={(formato) => api.descargar("/caja/exportar", { formato, busqueda: busqueda || undefined, ...filtros })} />}
      />

      <ModalConfirmacion
        abierto={anulando !== null}
        titulo="¿Anular este egreso?"
        textoConfirmar="Anular egreso"
        peligro
        alCancelar={() => {
          setAnulando(null);
          setMotivo("");
        }}
        alConfirmar={async () => {
          if (!anulando) return;
          if (motivo.trim().length < 3) throw new Error("Escribe el motivo de la anulación");
          await api.post(`/caja/movimientos/${anulando.id}/anular`, { motivo: motivo.trim() });
          avisos.mostrar({ tipo: "exito", mensaje: "Egreso anulado." });
          setAnulando(null);
          setMotivo("");
          setRecargar((n) => n + 1);
        }}
      >
        <div className="pila">
          <p className="m-0">
            {anulando && `${anulando.tipo_egreso} por ${bolivianos(anulando.monto)}. `}
            No se puede deshacer: el egreso queda registrado como anulado y deja de sumar en la caja.
          </p>
          <div className="campo">
            <label htmlFor="anular-egreso-motivo">
              Motivo <span className="obligatorio" aria-hidden="true">*</span>
            </label>
            <textarea id="anular-egreso-motivo" rows={2} maxLength={300} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
          </div>
        </div>
      </ModalConfirmacion>
    </>
  );
}

/** Totales con los mismos filtros (K4): general, por medio, por usuario y, en la sucursal, por sucursal. Sin anulados. */
function Resumen({ resumen, alcance }: { resumen: ResumenCaja; alcance: AlcanceCaja }) {
  const { general } = resumen;
  return (
    <section className="pila" aria-label="Totales de la caja">
      <div className="grilla-cifras">
        <Cifra titulo="Ingresos" valor={bolivianos(general.ingresos)} />
        <Cifra titulo="Egresos" valor={bolivianos(general.egresos)} />
        <Cifra titulo="Saldo (ingresos − egresos)" valor={bolivianos(general.neto)} destacada />
        <Cifra titulo="Movimientos" valor={String(general.movimientos)} />
      </div>
      <div className="grilla-secciones">
        <TablaTotales titulo="Por medio de pago" filas={resumen.porMedio} />
        {alcance === "sucursal" && <TablaTotales titulo="Por usuario" filas={resumen.porUsuario} />}
        {alcance === "sucursal" && resumen.porSucursal.length > 1 && <TablaTotales titulo="Por sucursal" filas={resumen.porSucursal} />}
      </div>
    </section>
  );
}

function Cifra({ titulo, valor, destacada }: { titulo: string; valor: string; destacada?: boolean }) {
  return (
    <div className={`tarjeta cifra${destacada ? " cifra-destacada" : ""}`}>
      <span className="texto-suave">{titulo}</span>
      <strong>{valor}</strong>
    </div>
  );
}

function TablaTotales({ titulo, filas }: { titulo: string; filas: TotalesAgrupados[] }) {
  return (
    <div className="tarjeta">
      <h2 className="subtitulo-formulario">{titulo}</h2>
      {filas.length === 0 ? (
        <p className="texto-suave m-0 fs-md">
          Sin movimientos.
        </p>
      ) : (
        <div className="envoltura-totales">
        <table className="tabla-totales">
          <thead>
            <tr>
              <th scope="col"></th>
              <th scope="col">Ingresos</th>
              <th scope="col">Egresos</th>
              <th scope="col">Saldo</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => (
              <tr key={f.id}>
                <th scope="row">{f.nombre}</th>
                <td>{bolivianos(f.ingresos)}</td>
                <td>{bolivianos(f.egresos)}</td>
                <td>
                  <strong>{bolivianos(f.neto)}</strong>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      )}
    </div>
  );
}

type ValoresEgreso = { tipoEgresoId: string; medioPagoId: string; monto: string; descripcion: string; comprobanteNumero: string };

/** Egreso manual en la sucursal activa, con comprobante opcional: número y/o archivo (K7). */
function FormularioEgreso({
  opciones,
  alGuardar,
  alCancelar,
}: {
  opciones: OpcionesCaja | null;
  alGuardar: (m: MovimientoCaja) => void;
  alCancelar: () => void;
}) {
  const archivo = useRef<HTMLInputElement>(null);
  const f = useFormulario<ValoresEgreso>({
    inicial: { tipoEgresoId: "", medioPagoId: "", monto: "", descripcion: "", comprobanteNumero: "" },
    validar: (v) => {
      const e: Errores<ValoresEgreso> = {};
      if (!v.tipoEgresoId) e.tipoEgresoId = "Elige el tipo de egreso";
      if (!v.medioPagoId) e.medioPagoId = "Elige el medio de pago";
      if (!/^\d{1,10}([.,]\d{1,2})?$/.test(v.monto.trim()) || Number(v.monto.replace(",", ".")) <= 0) e.monto = "Escribe un monto mayor que cero";
      if (!v.descripcion.trim()) e.descripcion = "Describe el egreso";
      return e;
    },
    alEnviar: async (v) => {
      const campos = {
        tipoEgresoId: v.tipoEgresoId,
        medioPagoId: v.medioPagoId,
        monto: v.monto.trim(),
        descripcion: v.descripcion.trim(),
        ...(v.comprobanteNumero.trim() ? { comprobanteNumero: v.comprobanteNumero.trim() } : {}),
      };
      const elegido = archivo.current?.files?.[0];
      if (elegido && elegido.size > MAX_BYTES) throw new Error("El comprobante no puede pasar de 5 MB");
      alGuardar(
        elegido
          ? await api.subir<MovimientoCaja>("POST", "/caja/egresos", "comprobante", elegido, elegido.name, campos)
          : await api.post<MovimientoCaja>("/caja/egresos", campos),
      );
    },
  });
  const mediosActivos = opciones?.mediosPago.filter((m) => m.activo) ?? [];
  return (
    <form className="formulario-grilla" onSubmit={f.enviar} noValidate>
      <Campo etiqueta="Tipo de egreso" error={f.errores.tipoEgresoId} requerido>
        <select value={f.valores.tipoEgresoId} onChange={(e) => f.cambiar("tipoEgresoId", e.target.value)}>
          <option value="">Elige…</option>
          {opciones?.tiposEgreso.map((t) => (
            <option key={t.id} value={t.id}>
              {t.nombre}
            </option>
          ))}
        </select>
      </Campo>
      <Campo etiqueta="Medio de pago" error={f.errores.medioPagoId} requerido>
        <select value={f.valores.medioPagoId} onChange={(e) => f.cambiar("medioPagoId", e.target.value)}>
          <option value="">Elige…</option>
          {mediosActivos.map((m) => (
            <option key={m.id} value={m.id}>
              {m.nombre}
            </option>
          ))}
        </select>
      </Campo>
      <Campo etiqueta="Monto (Bs)" error={f.errores.monto} requerido>
        <input inputMode="decimal" value={f.valores.monto} onChange={(e) => f.cambiar("monto", e.target.value)} maxLength={13} />
      </Campo>
      <Campo etiqueta="Nº de comprobante" error={f.errores.comprobanteNumero}>
        <input value={f.valores.comprobanteNumero} onChange={(e) => f.cambiar("comprobanteNumero", e.target.value)} maxLength={60} />
      </Campo>
      <div className="campo-ancho">
        <Campo etiqueta="Descripción" error={f.errores.descripcion} requerido>
          <input value={f.valores.descripcion} onChange={(e) => f.cambiar("descripcion", e.target.value)} maxLength={300} />
        </Campo>
      </div>
      <div className="campo-ancho">
        <Campo etiqueta="Archivo del comprobante (JPG, PNG, WebP o PDF, hasta 5 MB)">
          <input ref={archivo} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" />
        </Campo>
      </div>
      <div className="formulario-pie">
        {f.errorGeneral && (
          <p className="mensaje-error" role="alert">
            {f.errorGeneral}
          </p>
        )}
        <div className="botones-fila">
          <button type="submit" className="btn btn-principal" disabled={f.enviando}>
            {f.enviando ? "Guardando…" : "Registrar egreso"}
          </button>
          <button type="button" className="btn btn-borde" onClick={alCancelar} disabled={f.enviando}>
            Cancelar
          </button>
        </div>
      </div>
    </form>
  );
}
