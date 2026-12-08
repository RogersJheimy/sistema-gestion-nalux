"use client";

import Link from "next/link";
import { useId, useRef, useState, type ReactNode } from "react";
import { NavCotizador } from "@/components/cotizador/NavCotizador";
import { SinAcceso } from "@/components/sistema/SinAcceso";
import { useSesion } from "@/components/sistema/SesionProvider";
import { useAvisos } from "@/components/ui/Avisos";
import { ModalConfirmacion } from "@/components/ui/ModalConfirmacion";
import { api, ErrorApi, mensajeDeError } from "@/lib/api";
import { NOMBRE_CLASIFICACION, PERMISO_ADMINISTRAR, rangoDioptrias, type ResultadoCargaCotizador, type TipoClasificacion } from "@/lib/cotizador";
import { bolivianos } from "@/lib/inventario";

const MAX_BYTES = 5 * 1024 * 1024;

/**
 * Carga masiva del cotizador (cotizador.administrar_tarifas): materiales y tabla de precios desde Excel.
 * 1) plantilla, 2) subir y revisar (errores por hoja y fila, cuántas tarifas se reemplazan), 3) confirmar.
 * Todo o nada. Las tarifas activas de cada material de la hoja "Tarifas" se desactivan y se reemplazan.
 */
export default function CargaCotizadorPage() {
  const { puede } = useSesion();
  const avisos = useAvisos();
  const idArchivo = useId();
  const entrada = useRef<HTMLInputElement>(null);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [crearClasificaciones, setCrearClasificaciones] = useState(false);
  const [resultado, setResultado] = useState<ResultadoCargaCotizador | null>(null);
  const [revisando, setRevisando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [descargando, setDescargando] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const [guardado, setGuardado] = useState<ResultadoCargaCotizador | null>(null);
  if (!puede(PERMISO_ADMINISTRAR)) return <SinAcceso seccion="Carga masiva del cotizador" />;

  function reiniciar() {
    setResultado(null);
    setError(null);
    setGuardado(null);
  }

  function elegirArchivo(f: File | null) {
    reiniciar();
    if (f && f.size > MAX_BYTES) {
      setArchivo(null);
      setError("El archivo no puede pasar de 5 MB.");
      if (entrada.current) entrada.current.value = "";
      return;
    }
    setArchivo(f);
  }

  async function descargarPlantilla() {
    setDescargando(true);
    try {
      await api.descargar("/cotizador/carga/plantilla");
    } catch (e) {
      avisos.mostrar({ tipo: "error", mensaje: `No se pudo descargar la plantilla. ${mensajeDeError(e)}` });
    } finally {
      setDescargando(false);
    }
  }

  const extras = () => ({ crearClasificaciones: String(crearClasificaciones) });

  async function revisar() {
    if (!archivo) return;
    setRevisando(true);
    reiniciar();
    try {
      setResultado(await api.subir<ResultadoCargaCotizador>("POST", "/cotizador/carga/validar", "archivo", archivo, archivo.name, extras()));
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setRevisando(false);
    }
  }

  async function guardar() {
    if (!archivo) return;
    try {
      const r = await api.subir<ResultadoCargaCotizador>("POST", "/cotizador/carga/confirmar", "archivo", archivo, archivo.name, extras());
      setConfirmar(false);
      setGuardado(r);
      setResultado(null);
      setArchivo(null);
      if (entrada.current) entrada.current.value = "";
      avisos.mostrar({ tipo: "exito", mensaje: `Carga guardada: ${r.materiales} material(es) y ${r.tarifas} tarifa(s).` });
    } catch (e) {
      // Si algo cambió entre la revisión y la confirmación, llegan los errores nuevos.
      const r = e instanceof ErrorApi ? (e.datos.resultado as ResultadoCargaCotizador | undefined) : undefined;
      if (r) {
        setConfirmar(false);
        setResultado(r);
        setError(e instanceof ErrorApi ? e.message : null);
        return;
      }
      throw e;
    }
  }

  const nuevas = resultado
    ? (Object.entries(resultado.clasificacionesNuevas) as [TipoClasificacion, string[]][]).filter(([, lista]) => lista.length > 0)
    : [];
  const filas = resultado ? resultado.materiales + resultado.tarifas : 0;
  const listo = resultado && resultado.totalErrores === 0 && filas > 0;
  const reemplazo = (r: ResultadoCargaCotizador) =>
    r.materialesConTarifas === 0
      ? "La hoja «Tarifas» está vacía: no se reemplaza ninguna tarifa."
      : r.tarifasReemplazadas > 0
        ? `Se reemplazarán ${r.tarifasReemplazadas} tarifa(s) activa(s) de ${r.materialesReemplazados} material(es): quedan desactivadas, no se borran. ` +
          `Se crearán ${r.tarifas} tarifa(s) para ${r.materialesConTarifas} material(es).`
        : `Ningún material del archivo tiene tarifas activas: solo se crearán ${r.tarifas} tarifa(s) para ${r.materialesConTarifas} material(es).`;

  return (
    <>
      <div className="pagina-encabezado">
        <div>
          <h1>Carga masiva del cotizador</h1>
          <p className="texto-suave" style={{ margin: "6px 0 0", fontSize: 14 }}>
            Materiales y tabla de precios desde un Excel. Se guarda todo o nada: con un solo error no se guarda ninguna fila.
          </p>
        </div>
      </div>
      <NavCotizador />

      <section className="tarjeta pila" aria-labelledby="paso-1">
        <h2 id="paso-1" className="subtitulo-formulario">
          1. Descarga la plantilla
        </h2>
        <p style={{ margin: 0, fontSize: 14 }}>
          Trae las hojas «Materiales» y «Tarifas», un ejemplo, las instrucciones y las clasificaciones válidas. Un código existente actualiza el
          material; para cada material de la hoja «Tarifas», sus tarifas actuales se reemplazan por las del archivo.
        </p>
        <div>
          <button type="button" className="btn btn-borde" onClick={descargarPlantilla} disabled={descargando}>
            {descargando ? "Generando…" : "Descargar plantilla (.xlsx)"}
          </button>
        </div>
      </section>

      <section className="tarjeta pila" aria-labelledby="paso-2">
        <h2 id="paso-2" className="subtitulo-formulario">
          2. Sube el archivo y revísalo
        </h2>
        <div className="campo">
          <label htmlFor={idArchivo}>Archivo Excel (.xlsx, hasta 5 MB, 5.000 materiales y 50.000 tarifas)</label>
          <input
            ref={entrada}
            id={idArchivo}
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            onChange={(e) => elegirArchivo(e.target.files?.[0] ?? null)}
          />
        </div>
        <label className="casilla">
          <input
            type="checkbox"
            checked={crearClasificaciones}
            onChange={(e) => {
              setCrearClasificaciones(e.target.checked);
              setResultado(null);
            }}
          />
          Crear las clasificaciones que falten (tipos de lente y tratamientos que no existan)
        </label>
        <div>
          <button type="button" className="btn btn-principal" onClick={revisar} disabled={!archivo || revisando}>
            {revisando ? "Revisando…" : "Revisar archivo"}
          </button>
        </div>
        {error && (
          <p className="mensaje-error" role="alert">
            {error}
          </p>
        )}
      </section>

      {guardado && (
        <section className="tarjeta aviso-carga aviso-carga-exito" role="status">
          <strong>Carga guardada.</strong> {guardado.materialesNuevos} material(es) nuevo(s), {guardado.materialesActualizados} actualizado(s) y{" "}
          {guardado.tarifas} tarifa(s)
          {guardado.tarifasReemplazadas > 0 ? ` (se desactivaron ${guardado.tarifasReemplazadas} anteriores de ${guardado.materialesReemplazados} material(es))` : ""}.{" "}
          <Link href="/sistema/cotizador/materiales">Ver los materiales</Link>
        </section>
      )}

      {resultado && (
        <section className="tarjeta pila" aria-labelledby="paso-3" aria-live="polite">
          <h2 id="paso-3" className="subtitulo-formulario">
            3. Resultado de la revisión
          </h2>
          <dl className="ficha-resumen">
            <Dato titulo="Materiales nuevos">{resultado.materialesNuevos}</Dato>
            <Dato titulo="Materiales actualizados">{resultado.materialesActualizados}</Dato>
            <Dato titulo="Tarifas en el archivo">{resultado.tarifas}</Dato>
            <Dato titulo="Tarifas a reemplazar">{resultado.tarifasReemplazadas}</Dato>
            <Dato titulo="De materiales">{resultado.materialesReemplazados}</Dato>
            <Dato titulo="Errores">{resultado.totalErrores}</Dato>
          </dl>

          {resultado.materialesConTarifas > 0 && (
            <p className="aviso-carga aviso-carga-atencion" style={{ margin: 0 }}>
              {reemplazo(resultado)}
            </p>
          )}

          {nuevas.length > 0 && (
            <div className={`aviso-carga ${crearClasificaciones ? "aviso-carga-info" : "aviso-carga-atencion"}`}>
              <strong>{crearClasificaciones ? "Se crearán estas clasificaciones:" : "Estas clasificaciones no existen:"}</strong>
              <ul>
                {nuevas.map(([tipo, lista]) => (
                  <li key={tipo}>
                    {NOMBRE_CLASIFICACION[tipo]}: {lista.join(", ")}
                  </li>
                ))}
              </ul>
              {!crearClasificaciones && <span>Corrígelas en el archivo o marca «Crear las clasificaciones que falten» y vuelve a revisar.</span>}
            </div>
          )}

          {resultado.totalErrores > 0 ? (
            <>
              <p className="mensaje-error" role="alert" style={{ margin: 0 }}>
                El archivo tiene {resultado.totalErrores} error(es). Corrígelos en el Excel y vuelve a subirlo: no se guardó nada.
                {resultado.totalErrores > resultado.errores.length && ` Se muestran los primeros ${resultado.errores.length}.`}
              </p>
              <div className="tabla-caja">
                <table className="tabla">
                  <caption className="solo-lector">Errores por hoja y fila</caption>
                  <thead>
                    <tr>
                      <th scope="col">Hoja</th>
                      <th scope="col">Fila</th>
                      <th scope="col">Columna</th>
                      <th scope="col">Problema</th>
                    </tr>
                  </thead>
                  <tbody>
                    {resultado.errores.map((e, i) => (
                      <tr key={i}>
                        <td>{e.hoja}</td>
                        <td>{e.fila || "—"}</td>
                        <td>{e.columna || "—"}</td>
                        <td>{e.mensaje}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : filas === 0 ? (
            <p className="mensaje-error" style={{ margin: 0 }}>
              El archivo no tiene filas para cargar.
            </p>
          ) : (
            <p className="aviso-carga aviso-carga-exito" style={{ margin: 0 }}>
              Sin errores. Revisa la vista previa y confirma para guardar.
            </p>
          )}

          {resultado.muestraMateriales.length > 0 && (
            <>
              <h3 className="subtitulo-formulario" style={{ fontSize: 15 }}>
                Materiales {resultado.materiales > resultado.muestraMateriales.length ? `(primeros ${resultado.muestraMateriales.length} de ${resultado.materiales})` : ""}
              </h3>
              <div className="tabla-caja">
                <table className="tabla">
                  <thead>
                    <tr>
                      <th scope="col">Fila</th>
                      <th scope="col">Código</th>
                      <th scope="col">Nombre</th>
                      <th scope="col">Tipo de lente</th>
                      <th scope="col">Tratamiento</th>
                    </tr>
                  </thead>
                  <tbody>
                    {resultado.muestraMateriales.map((m) => (
                      <tr key={m.fila}>
                        <td>{m.fila}</td>
                        <td>{m.codigo}</td>
                        <td>{m.nombre}</td>
                        <td>{m.tipo_lente ?? "—"}</td>
                        <td>{m.tratamiento ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {resultado.muestraTarifas.length > 0 && (
            <>
              <h3 className="subtitulo-formulario" style={{ fontSize: 15 }}>
                Tarifas {resultado.tarifas > resultado.muestraTarifas.length ? `(primeras ${resultado.muestraTarifas.length} de ${resultado.tarifas})` : ""}
              </h3>
              <div className="tabla-caja">
                <table className="tabla">
                  <thead>
                    <tr>
                      <th scope="col">Fila</th>
                      <th scope="col">Material</th>
                      <th scope="col">Esfera</th>
                      <th scope="col">Cilindro</th>
                      <th scope="col" style={{ textAlign: "right" }}>
                        Precio
                      </th>
                      <th scope="col">Vigencia</th>
                    </tr>
                  </thead>
                  <tbody>
                    {resultado.muestraTarifas.map((t) => (
                      <tr key={t.fila}>
                        <td>{t.fila}</td>
                        <td>{t.codigo}</td>
                        <td>{rangoDioptrias(t.esfera_desde, t.esfera_hasta)}</td>
                        <td>{rangoDioptrias(t.cilindro_desde, t.cilindro_hasta)}</td>
                        <td style={{ textAlign: "right" }}>{bolivianos(t.precio)}</td>
                        <td>
                          {t.vigente_desde}
                          {t.vigente_hasta ? ` a ${t.vigente_hasta}` : " en adelante"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {listo && (
            <div className="botones-fila">
              <button type="button" className="btn btn-principal" onClick={() => setConfirmar(true)}>
                Confirmar y guardar
              </button>
              <button type="button" className="btn btn-borde" onClick={reiniciar}>
                Descartar
              </button>
            </div>
          )}
        </section>
      )}

      <ModalConfirmacion
        abierto={confirmar}
        titulo="¿Guardar la carga?"
        textoConfirmar="Guardar"
        alCancelar={() => setConfirmar(false)}
        alConfirmar={guardar}
      >
        {resultado && (
          <>
            <p style={{ margin: 0 }}>
              Se crearán {resultado.materialesNuevos} material(es) y se actualizarán {resultado.materialesActualizados}.
              {crearClasificaciones && nuevas.length > 0 ? " También se crearán las clasificaciones nuevas." : ""}
            </p>
            <p style={{ margin: "8px 0 0" }}>{reemplazo(resultado)}</p>
          </>
        )}
      </ModalConfirmacion>
    </>
  );
}

function Dato({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div className="dato">
      <dt>{titulo}</dt>
      <dd>{children}</dd>
    </div>
  );
}
