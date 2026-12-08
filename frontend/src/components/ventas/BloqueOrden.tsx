"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useSesion } from "@/components/sistema/SesionProvider";
import { useAvisos } from "@/components/ui/Avisos";
import { EstadoCarga, EstadoError } from "@/components/ui/Estados";
import { Campo, useFormulario } from "@/components/ui/Formulario";
import { Insignia } from "@/components/ui/Insignia";
import { api, ErrorApi, mensajeDeError } from "@/lib/api";
import { dioptria, dip, eje, fechaCorta, fechaHora, PERMISO_REGISTRAR, type EtapaOpcion, type FichaOrden } from "@/lib/ventas";

/** Tabla OD/OI con la graduación copiada en la orden (no se edita, decisión B4). */
export function TablaGraduacion({ g }: { g: Pick<FichaOrden, "esfera_od" | "cilindro_od" | "eje_od" | "add_od" | "dip_od" | "esfera_oi" | "cilindro_oi" | "eje_oi" | "add_oi" | "dip_oi" | "dip_total"> }) {
  return (
    <div className="tabla-caja">
      <table className="tabla tabla-ojos" style={{ minWidth: 0 }}>
        <thead>
          <tr>
            <th scope="col">Ojo</th>
            <th scope="col">Esfera</th>
            <th scope="col">Cilindro</th>
            <th scope="col">Eje</th>
            <th scope="col">ADD</th>
            <th scope="col">DIP</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>OD</td>
            <td>{dioptria(g.esfera_od)}</td>
            <td>{dioptria(g.cilindro_od)}</td>
            <td>{eje(g.eje_od)}</td>
            <td>{dioptria(g.add_od)}</td>
            <td>{dip(g.dip_od)}</td>
          </tr>
          <tr>
            <td>OI</td>
            <td>{dioptria(g.esfera_oi)}</td>
            <td>{dioptria(g.cilindro_oi)}</td>
            <td>{eje(g.eje_oi)}</td>
            <td>{dioptria(g.add_oi)}</td>
            <td>{dip(g.dip_oi)}</td>
          </tr>
        </tbody>
        {g.dip_total !== null && (
          <tfoot>
            <tr>
              <th scope="row" colSpan={5}>
                DIP total
              </th>
              <td>{dip(g.dip_total)}</td>
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

/**
 * Orden de trabajo de una venta con cristales (H8, parte B): etapa actual, cambio de etapa
 * (cualquier etapa activa, decisión B2), historial, datos del laboratorio e impresión.
 * Con la venta anulada todo queda en solo lectura.
 */
export function BloqueOrden({ ordenId }: { ordenId: string }) {
  const { puede } = useSesion();
  const [orden, setOrden] = useState<FichaOrden | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editando, setEditando] = useState(false);

  const cargar = useCallback(() => {
    setError(null);
    api
      .get<FichaOrden>(`/ordenes/${ordenId}`)
      .then(setOrden)
      .catch((e) => setError(mensajeDeError(e)));
  }, [ordenId]);
  useEffect(cargar, [cargar]);

  if (error) return <EstadoError mensaje={error} alReintentar={cargar} />;
  if (!orden) return <EstadoCarga />;

  const editable = orden.venta.estado === "vigente" && puede(PERMISO_REGISTRAR);

  return (
    <section id="orden" className="tarjeta pila" aria-labelledby="orden-titulo">
      <div className="pagina-encabezado" style={{ margin: 0 }}>
        <h2 id="orden-titulo" className="subtitulo-formulario" style={{ margin: 0 }}>
          Orden de trabajo {orden.numero}{" "}
          {orden.venta.estado === "anulada" ? (
            <Insignia tono="error">Venta anulada</Insignia>
          ) : orden.etapa ? (
            <Insignia tono={orden.etapa.cierra_orden ? "exito" : "info"}>{orden.etapa.nombre}</Insignia>
          ) : (
            <Insignia tono="neutro">Sin etapa</Insignia>
          )}
        </h2>
        <div className="botones-fila">
          <Link href={`/sistema/ventas-ordenes/ordenes/${orden.id}/imprimir`} className="btn btn-borde btn-compacto" target="_blank">
            Imprimir orden
          </Link>
          {editable && !editando && (
            <button type="button" className="btn btn-borde btn-compacto" onClick={() => setEditando(true)}>
              Editar datos del laboratorio
            </button>
          )}
        </div>
      </div>

      {editando ? (
        <FormularioLaboratorio
          orden={orden}
          alCancelar={() => setEditando(false)}
          alGuardar={(o) => {
            setOrden(o);
            setEditando(false);
          }}
        />
      ) : (
        <dl className="ficha-resumen">
          <div className="dato">
            <dt>Laboratorio</dt>
            <dd>{orden.laboratorio ?? <span className="texto-suave">—</span>}</dd>
          </div>
          <div className="dato">
            <dt>Montura</dt>
            <dd>{orden.montura ?? <span className="texto-suave">—</span>}</dd>
          </div>
          <div className="dato">
            <dt>Fecha prometida</dt>
            <dd>{fechaCorta(orden.fecha_prometida)}</dd>
          </div>
          <div className="dato">
            <dt>Indicaciones</dt>
            <dd style={{ whiteSpace: "pre-wrap" }}>{orden.indicaciones ?? <span className="texto-suave">—</span>}</dd>
          </div>
        </dl>
      )}

      <div>
        <h3 className="subtitulo-formulario" style={{ fontSize: 15 }}>
          Graduación{" "}
          <span className="texto-suave" style={{ fontWeight: 400, fontSize: 13 }}>
            {orden.medida
              ? `copiada de la ${orden.medida.origen === "consulta" ? "consulta" : "receta externa"} del ${new Date(orden.medida.fecha).toLocaleDateString("es-BO", { timeZone: "America/La_Paz" })}`
              : "escrita en la venta"}
          </span>
        </h3>
        <TablaGraduacion g={orden} />
      </div>

      {editable && <CambiarEtapa orden={orden} alCambiar={setOrden} />}

      <div>
        <h3 className="subtitulo-formulario" style={{ fontSize: 15 }}>
          Historial de etapas
        </h3>
        {orden.historial.length === 0 ? (
          <p className="texto-suave" style={{ margin: 0 }}>
            Sin etapas todavía (no hay etapas activas en Administración).
          </p>
        ) : (
          <ol className="lista-historial">
            {[...orden.historial].reverse().map((h) => (
              <li key={h.id}>
                <strong>{h.etapa}</strong>
                {h.nota && <> · {h.nota}</>}
                <span className="pie-meta">
                  {fechaHora(h.creado_en)} · {h.usuario}
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}

function CambiarEtapa({ orden, alCambiar }: { orden: FichaOrden; alCambiar: (o: FichaOrden) => void }) {
  const avisos = useAvisos();
  const [etapas, setEtapas] = useState<EtapaOpcion[] | null>(null);
  const [etapaId, setEtapaId] = useState("");
  const [nota, setNota] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    api
      .get<EtapaOpcion[]>("/ordenes/opciones")
      .then((l) => setEtapas(l.filter((e) => e.activo)))
      .catch((e) => setError(mensajeDeError(e)));
  }, []);

  async function enviar(ev: FormEvent) {
    ev.preventDefault();
    if (!etapaId) return setError("Elige la etapa");
    setEnviando(true);
    setError(null);
    try {
      const r = await api.post<FichaOrden>(`/ordenes/${orden.id}/etapas`, { etapaId, nota: nota.trim() || null });
      alCambiar(r);
      setEtapaId("");
      setNota("");
      avisos.mostrar({ tipo: "exito", mensaje: `La orden ${r.numero} pasó a «${r.etapa?.nombre}».` });
    } catch (e) {
      setError(e instanceof ErrorApi && e.errores.length ? e.errores[0].mensajes[0] : mensajeDeError(e));
    } finally {
      setEnviando(false);
    }
  }

  const opciones = (etapas ?? []).filter((e) => e.id !== orden.etapa?.id);
  if (etapas && etapas.length === 0) return null;
  return (
    <form className="pila" onSubmit={enviar} noValidate style={{ borderTop: "1px solid var(--linea)", paddingTop: 12 }}>
      <div className="formulario-grilla">
        <div className="campo">
          <label htmlFor="orden-etapa">Cambiar etapa</label>
          <select id="orden-etapa" value={etapaId} onChange={(e) => setEtapaId(e.target.value)}>
            <option value="">Elegir…</option>
            {opciones.map((e) => (
              <option key={e.id} value={e.id}>
                {e.nombre}
                {e.cierra_orden ? " (cierra la orden)" : ""}
              </option>
            ))}
          </select>
        </div>
        <div className="campo">
          <label htmlFor="orden-nota">Nota (opcional)</label>
          <input id="orden-nota" value={nota} maxLength={300} onChange={(e) => setNota(e.target.value)} />
        </div>
      </div>
      {error && (
        <p className="mensaje-error" role="alert">
          {error}
        </p>
      )}
      <div className="botones-fila">
        <button type="submit" className="btn btn-principal" disabled={enviando || !etapas}>
          {enviando ? "Guardando…" : "Cambiar etapa"}
        </button>
      </div>
    </form>
  );
}

type Laboratorio = { laboratorio: string; montura: string; fechaPrometida: string; indicaciones: string };

function FormularioLaboratorio({ orden, alGuardar, alCancelar }: { orden: FichaOrden; alGuardar: (o: FichaOrden) => void; alCancelar: () => void }) {
  const avisos = useAvisos();
  const f = useFormulario<Laboratorio>({
    inicial: {
      laboratorio: orden.laboratorio ?? "",
      montura: orden.montura ?? "",
      fechaPrometida: orden.fecha_prometida ?? "",
      indicaciones: orden.indicaciones ?? "",
    },
    validar: () => ({}),
    alEnviar: async (v) => {
      const r = await api.patch<FichaOrden>(`/ordenes/${orden.id}`, {
        laboratorio: v.laboratorio.trim() || null,
        montura: v.montura.trim() || null,
        fechaPrometida: v.fechaPrometida || null,
        indicaciones: v.indicaciones.trim() || null,
      });
      avisos.mostrar({ tipo: "exito", mensaje: "Datos del laboratorio guardados." });
      alGuardar(r);
    },
  });
  return (
    <form className="formulario-grilla" onSubmit={f.enviar} noValidate>
      <CamposLaboratorio valores={f.valores} errores={f.errores} cambiar={f.cambiar} />
      <div className="formulario-pie">
        {f.errorGeneral && (
          <p className="mensaje-error" role="alert">
            {f.errorGeneral}
          </p>
        )}
        <div className="botones-fila">
          <button type="submit" className="btn btn-principal" disabled={f.enviando}>
            {f.enviando ? "Guardando…" : "Guardar"}
          </button>
          <button type="button" className="btn btn-borde" onClick={alCancelar} disabled={f.enviando}>
            Cancelar
          </button>
        </div>
      </div>
    </form>
  );
}

/** Campos del laboratorio (texto libre: el formato real de la orden está pendiente de la dueña). */
export function CamposLaboratorio({
  valores,
  errores,
  cambiar,
}: {
  valores: Laboratorio;
  errores: Partial<Record<string, string>>;
  cambiar: (campo: keyof Laboratorio, valor: string) => void;
}) {
  return (
    <>
      <Campo etiqueta="Laboratorio" error={errores.laboratorio}>
        <input value={valores.laboratorio} maxLength={150} onChange={(e) => cambiar("laboratorio", e.target.value)} />
      </Campo>
      <Campo etiqueta="Montura" error={errores.montura}>
        <input value={valores.montura} maxLength={200} onChange={(e) => cambiar("montura", e.target.value)} placeholder="Ej. montura propia del cliente" />
      </Campo>
      <Campo etiqueta="Fecha prometida" error={errores.fechaPrometida}>
        <input type="date" value={valores.fechaPrometida} onChange={(e) => cambiar("fechaPrometida", e.target.value)} />
      </Campo>
      <Campo etiqueta="Indicaciones" error={errores.indicaciones}>
        <textarea rows={2} value={valores.indicaciones} maxLength={1000} onChange={(e) => cambiar("indicaciones", e.target.value)} />
      </Campo>
    </>
  );
}
