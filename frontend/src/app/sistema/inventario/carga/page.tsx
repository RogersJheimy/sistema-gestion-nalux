"use client";

import Link from "next/link";
import { useId, useRef, useState, type ReactNode } from "react";
import { NavInventario } from "@/components/inventario/NavInventario";
import { SinAcceso } from "@/components/sistema/SinAcceso";
import { useSesion } from "@/components/sistema/SesionProvider";
import { useAvisos } from "@/components/ui/Avisos";
import { ModalConfirmacion } from "@/components/ui/ModalConfirmacion";
import { api, ErrorApi, mensajeDeError } from "@/lib/api";
import { bolivianos, NOMBRE_CATALOGO_CARGA, PERMISO_VER_COSTOS, type CatalogoCarga, type ResultadoCarga } from "@/lib/inventario";

const MAX_BYTES = 2 * 1024 * 1024;

/**
 * Carga masiva de productos desde Excel (inventario.carga_masiva):
 * 1) descargar la plantilla, 2) subir el archivo y revisar la vista previa con los errores
 * fila por fila, 3) confirmar. Es todo o nada: con un solo error no se guarda ninguna fila.
 */
export default function CargaMasivaPage() {
  const { puede, sucursalActiva } = useSesion();
  const avisos = useAvisos();
  const idArchivo = useId();
  const entrada = useRef<HTMLInputElement>(null);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [crearCatalogos, setCrearCatalogos] = useState(false);
  const [resultado, setResultado] = useState<ResultadoCarga | null>(null);
  const [revisando, setRevisando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [descargando, setDescargando] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const [guardado, setGuardado] = useState<ResultadoCarga | null>(null);
  if (!puede("inventario.carga_masiva")) return <SinAcceso seccion="Carga masiva de productos" />;
  const costos = puede(PERMISO_VER_COSTOS);

  function reiniciar() {
    setResultado(null);
    setError(null);
    setGuardado(null);
  }

  function elegirArchivo(f: File | null) {
    reiniciar();
    if (f && f.size > MAX_BYTES) {
      setArchivo(null);
      setError("El archivo no puede pasar de 2 MB.");
      if (entrada.current) entrada.current.value = "";
      return;
    }
    setArchivo(f);
  }

  async function descargarPlantilla() {
    setDescargando(true);
    try {
      await api.descargar("/inventario/carga/plantilla");
    } catch (e) {
      avisos.mostrar({ tipo: "error", mensaje: `No se pudo descargar la plantilla. ${mensajeDeError(e)}` });
    } finally {
      setDescargando(false);
    }
  }

  async function revisar() {
    if (!archivo) return;
    setRevisando(true);
    setError(null);
    setResultado(null);
    setGuardado(null);
    try {
      setResultado(
        await api.subir<ResultadoCarga>("POST", "/inventario/carga/validar", "archivo", archivo, archivo.name, { crearCatalogos: String(crearCatalogos) }),
      );
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setRevisando(false);
    }
  }

  async function guardar() {
    if (!archivo) return;
    try {
      const r = await api.subir<ResultadoCarga>("POST", "/inventario/carga/confirmar", "archivo", archivo, archivo.name, {
        crearCatalogos: String(crearCatalogos),
      });
      setConfirmar(false);
      setGuardado(r);
      setResultado(null);
      setArchivo(null);
      if (entrada.current) entrada.current.value = "";
      avisos.mostrar({ tipo: "exito", mensaje: `Carga guardada: ${r.productos} producto(s) y ${r.variantes} variante(s).` });
    } catch (e) {
      // Si alguien cambió algo entre la revisión y la confirmación, llegan los errores nuevos.
      const r = e instanceof ErrorApi ? (e.datos.resultado as ResultadoCarga | undefined) : undefined;
      if (r) {
        setConfirmar(false);
        setResultado(r);
        setError(e instanceof ErrorApi ? e.message : null);
        return;
      }
      throw e;
    }
  }

  const nuevos = resultado
    ? (Object.entries(resultado.catalogosNuevos) as [CatalogoCarga, string[]][]).filter(([, lista]) => lista.length > 0)
    : [];
  const listo = resultado && resultado.totalErrores === 0 && resultado.filas > 0;

  return (
    <>
      <div className="pagina-encabezado">
        <div>
          <h1>Carga masiva de productos</h1>
          <p className="texto-suave" style={{ margin: "6px 0 0", fontSize: 14 }}>
            Registra muchos productos nuevos desde un Excel. Se guarda todo o nada: con un solo error no se guarda ninguna fila.
          </p>
        </div>
      </div>
      <NavInventario />

      <section className="tarjeta pila" aria-labelledby="paso-1">
        <h2 id="paso-1" className="subtitulo-formulario">
          1. Descarga la plantilla
        </h2>
        <p style={{ margin: 0, fontSize: 14 }}>
          Trae una hoja de ejemplo, las instrucciones de cada columna y los valores válidos de tus catálogos.
          {!costos && " No incluye el precio de compra: no tienes permiso para ver costos."} Una fila por variante: las filas con el mismo
          código de modelo forman un solo producto.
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
          <label htmlFor={idArchivo}>Archivo Excel (.xlsx, hasta 2 MB y 2.000 filas)</label>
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
            checked={crearCatalogos}
            onChange={(e) => {
              setCrearCatalogos(e.target.checked);
              setResultado(null);
            }}
          />
          Crear los valores que falten: categorías, colores, marcas y demás que no existan (las categorías nuevas llevan stock)
        </label>
        <p className="texto-suave" style={{ margin: 0, fontSize: 14 }}>
          El stock inicial entra en {sucursalActiva ? <strong>{sucursalActiva.nombre}</strong> : "la sucursal activa (elige una arriba)"}.
        </p>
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
          <strong>Carga guardada.</strong> Se registraron {guardado.productos} producto(s) con {guardado.variantes} variante(s)
          {guardado.stockInicial > 0 ? ` y ${guardado.stockInicial} unidad(es) de stock inicial` : ""}.{" "}
          <Link href="/sistema/inventario">Ver el inventario</Link>
        </section>
      )}

      {resultado && (
        <section className="tarjeta pila" aria-labelledby="paso-3" aria-live="polite">
          <h2 id="paso-3" className="subtitulo-formulario">
            3. Resultado de la revisión
          </h2>
          <dl className="ficha-resumen">
            <Dato titulo="Filas">{resultado.filas}</Dato>
            <Dato titulo="Productos nuevos">{resultado.productos}</Dato>
            <Dato titulo="Variantes">{resultado.variantes}</Dato>
            <Dato titulo="Stock inicial">{resultado.stockInicial}</Dato>
            <Dato titulo="Errores">{resultado.totalErrores}</Dato>
          </dl>

          {nuevos.length > 0 && (
            <div className={`aviso-carga ${crearCatalogos ? "aviso-carga-info" : "aviso-carga-atencion"}`}>
              <strong>{crearCatalogos ? "Se crearán estos valores nuevos:" : "Estos valores no existen en tus catálogos:"}</strong>
              <ul>
                {nuevos.map(([catalogo, lista]) => (
                  <li key={catalogo}>
                    {NOMBRE_CATALOGO_CARGA[catalogo]}: {lista.join(", ")}
                  </li>
                ))}
              </ul>
              {!crearCatalogos && <span>Corrígelos en el archivo o marca «Crear los valores que falten» y vuelve a revisar.</span>}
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
                  <caption className="solo-lector">Errores por fila</caption>
                  <thead>
                    <tr>
                      <th scope="col">Fila</th>
                      <th scope="col">Columna</th>
                      <th scope="col">Problema</th>
                    </tr>
                  </thead>
                  <tbody>
                    {resultado.errores.map((e, i) => (
                      <tr key={i}>
                        <td>{e.fila || "—"}</td>
                        <td>{e.columna || "—"}</td>
                        <td>{e.mensaje}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : resultado.filas === 0 ? (
            <p className="mensaje-error" style={{ margin: 0 }}>
              El archivo no tiene filas para cargar.
            </p>
          ) : (
            <p className="aviso-carga aviso-carga-exito" style={{ margin: 0 }}>
              Sin errores. Revisa la vista previa y confirma para guardar.
            </p>
          )}

          {resultado.muestra.length > 0 && (
            <>
              <h3 className="subtitulo-formulario" style={{ fontSize: 15 }}>
                Vista previa {resultado.filas > resultado.muestra.length ? `(primeras ${resultado.muestra.length} de ${resultado.filas} filas)` : ""}
              </h3>
              <div className="tabla-caja">
                <table className="tabla">
                  <thead>
                    <tr>
                      <th scope="col">Fila</th>
                      <th scope="col">Modelo</th>
                      <th scope="col">Descripción</th>
                      <th scope="col">Categoría</th>
                      <th scope="col">Color</th>
                      <th scope="col">Talla</th>
                      <th scope="col">Código interno</th>
                      {costos && <th scope="col">Costo</th>}
                      <th scope="col">Precio</th>
                      <th scope="col">Stock inicial</th>
                    </tr>
                  </thead>
                  <tbody>
                    {resultado.muestra.map((f) => (
                      <tr key={f.fila}>
                        <td>{f.fila}</td>
                        <td>{f.codigo_modelo}</td>
                        <td>{f.descripcion}</td>
                        <td>{f.categoria}</td>
                        <td>{f.color ?? "—"}</td>
                        <td>{f.talla ?? "—"}</td>
                        <td>{f.codigo_interno ?? <span className="texto-suave">Automático</span>}</td>
                        {costos && <td>{bolivianos(f.precio_compra)}</td>}
                        <td>{bolivianos(f.precio_venta)}</td>
                        <td>{f.stock_inicial ?? "—"}</td>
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
          <p style={{ margin: 0 }}>
            Se registrarán {resultado.productos} producto(s) con {resultado.variantes} variante(s)
            {resultado.stockInicial > 0 ? ` y entrarán ${resultado.stockInicial} unidad(es) en ${sucursalActiva?.nombre ?? "la sucursal activa"}` : ""}.
            {crearCatalogos && nuevos.length > 0 ? " También se crearán los valores de catálogo nuevos." : ""}
          </p>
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
