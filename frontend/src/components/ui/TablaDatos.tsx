"use client";

import { useCallback, useEffect, useId, useState, type ReactNode } from "react";
import { Icono } from "@/components/Iconos";
import { api, mensajeDeError, type Pagina } from "@/lib/api";
import { EstadoError, EstadoVacio } from "./Estados";
import { EsqueletoTabla } from "./Esqueleto";
import type { NombreIlustracion } from "./Ilustracion";
import { FiltrosPlegables } from "./FiltrosPlegables";

/**
 * Tabla de un listado del backend con paginación, orden y búsqueda EN EL SERVIDOR.
 * Consume el formato estándar { datos, total, pagina, tamano, paginas } (backend/src/comun/paginacion.ts)
 * y envía ?pagina&tamano&busqueda&orden&direccion más los filtros propios del listado.
 */

export type Columna<T> = {
  clave: string;
  titulo: string;
  /** Solo si el backend la acepta en su lista blanca de orden. */
  ordenable?: boolean;
  celda?: (fila: T) => ReactNode;
  alinear?: "izquierda" | "derecha" | "centro";
  /**
   * Columnas que se ocultan en pantallas medianas (640–1279 px la secundaria, 640–1439 px la
   * terciaria) para que la tabla quepa sin desplazamiento. En el celular (tarjetas) se ven todas.
   */
  prioridad?: "secundaria" | "terciaria";
  /** No partir el contenido en varias líneas (nombres, fechas, códigos, cifras). */
  sinCorte?: boolean;
  /**
   * Columna de acciones de la fila: en el escritorio con mouse aparecen al pasar sobre la fila
   * (o al enfocarlas con el teclado); en pantallas táctiles se ven siempre.
   */
  acciones?: boolean;
};

/** Clases de una celda según su alineación, prioridad y corte. */
function clasesColumna<T>(c: Columna<T>): string | undefined {
  const clases = [
    c.alinear ? `alinear-${c.alinear}` : "",
    c.prioridad ? `col-${c.prioridad}` : "",
    c.sinCorte || c.alinear === "derecha" ? "sin-corte" : "",
    c.acciones ? "celda-acciones" : "",
  ].filter(Boolean);
  return clases.length ? clases.join(" ") : undefined;
}

type Props<T> = {
  /** Ruta de la API sin /api, ej. "/pacientes". */
  ruta: string;
  columnas: Columna<T>[];
  claveFila: (fila: T) => string;
  /** Texto de ayuda del buscador; sin él no hay buscador. */
  buscador?: string;
  /** Avisa la búsqueda vigente (ya recortada y con la espera aplicada), ej. para exportar lo mismo que se ve. */
  alBuscar?: (busqueda: string) => void;
  ordenInicial?: { columna: string; direccion: "asc" | "desc" };
  tamanoInicial?: number;
  /** Filtros propios del listado (se envían como parámetros). Al cambiar, se vuelve a la página 1. */
  filtros?: Record<string, string | number | boolean | undefined>;
  vacio?: { titulo: string; descripcion?: string; ilustracion?: NombreIlustracion; accion?: ReactNode };
  /** Botones a la derecha del buscador (exportar, nuevo…). */
  acciones?: ReactNode;
  /** Controles de filtro (debajo del buscador; plegados en el celular). */
  panelFiltros?: ReactNode;
  /** Cuántos filtros difieren de los valores por defecto (se muestra en el botón del celular). */
  filtrosActivos?: number;
  /** Cambiar este número vuelve a pedir los datos (ej. después de guardar). */
  recargar?: number;
  etiqueta: string;
};

const TAMANOS = [10, 20, 50, 100];

export function TablaDatos<T>({
  ruta,
  columnas,
  claveFila,
  buscador,
  alBuscar,
  ordenInicial,
  tamanoInicial = 20,
  filtros,
  vacio = { titulo: "No hay registros" },
  acciones,
  panelFiltros,
  filtrosActivos,
  recargar = 0,
  etiqueta,
}: Props<T>) {
  const idBuscador = useId();
  const [texto, setTexto] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [pagina, setPagina] = useState(1);
  const [tamano, setTamano] = useState(tamanoInicial);
  const [orden, setOrden] = useState(ordenInicial);
  const [resultado, setResultado] = useState<Pagina<T> | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reintento, setReintento] = useState(0);
  const filtrosClave = JSON.stringify(filtros ?? {});

  // Búsqueda con espera de 300 ms para no pedir en cada tecla.
  useEffect(() => {
    const t = window.setTimeout(() => {
      setBusqueda(texto.trim());
      setPagina(1);
    }, 300);
    return () => window.clearTimeout(t);
  }, [texto]);

  useEffect(() => setPagina(1), [filtrosClave]);
  useEffect(() => alBuscar?.(busqueda), [busqueda, alBuscar]);

  useEffect(() => {
    const control = new AbortController();
    setCargando(true);
    setError(null);
    api
      .get<Pagina<T>>(ruta, {
        senal: control.signal,
        consulta: {
          ...(JSON.parse(filtrosClave) as Record<string, string>),
          pagina,
          tamano,
          busqueda: busqueda || undefined,
          orden: orden?.columna,
          direccion: orden?.direccion,
        },
      })
      .then((r) => {
        setResultado(r);
        // Si la página quedó fuera de rango (por ejemplo, tras filtrar), ir a la última.
        if (r.total > 0 && pagina > r.paginas) setPagina(r.paginas);
      })
      .catch((e) => {
        if (e instanceof DOMException && e.name === "AbortError") return;
        setError(mensajeDeError(e));
      })
      .finally(() => {
        if (!control.signal.aborted) setCargando(false);
      });
    return () => control.abort();
  }, [ruta, pagina, tamano, busqueda, orden, filtrosClave, recargar, reintento]);

  const ordenarPor = useCallback((columna: string) => {
    setOrden((o) => (o?.columna === columna ? { columna, direccion: o.direccion === "asc" ? "desc" : "asc" } : { columna, direccion: "asc" }));
    setPagina(1);
  }, []);

  const datos = resultado?.datos ?? [];
  const desde = resultado && resultado.total > 0 ? (resultado.pagina - 1) * resultado.tamano + 1 : 0;
  const hasta = resultado ? Math.min(resultado.pagina * resultado.tamano, resultado.total) : 0;

  return (
    <div className="tabla-datos">
      {(buscador || acciones) && (
        <div className="tabla-herramientas">
          {buscador && (
            <div className="buscador">
              <label htmlFor={idBuscador} className="solo-lector">
                Buscar
              </label>
              <Icono nombre="buscar" tamano={18} />
              <input id={idBuscador} type="search" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={buscador} maxLength={100} />
            </div>
          )}
          {acciones && <div className="tabla-acciones">{acciones}</div>}
        </div>
      )}
      {panelFiltros && <FiltrosPlegables activos={filtrosActivos}>{panelFiltros}</FiltrosPlegables>}

      <div className="tabla-caja" aria-busy={cargando}>
        {error ? (
          <EstadoError mensaje={error} alReintentar={() => setReintento((n) => n + 1)} />
        ) : !resultado && cargando ? (
          <EsqueletoTabla columnas={Math.min(columnas.length, 6)} />
        ) : datos.length === 0 ? (
          <EstadoVacio
            titulo={busqueda ? "Sin resultados" : vacio.titulo}
            descripcion={busqueda ? `No hay registros que coincidan con "${busqueda}". Revisa lo escrito o prueba con menos palabras.` : vacio.descripcion}
            ilustracion={busqueda ? "buscar" : (vacio.ilustracion ?? "carpeta")}
            accion={busqueda ? undefined : vacio.accion}
          />
        ) : (
          <table className={`tabla${cargando ? " tabla-actualizando" : ""}`} aria-label={etiqueta}>
            <thead>
              <tr>
                {columnas.map((c) => {
                  const activa = orden?.columna === c.clave;
                  return (
                    <th
                      key={c.clave}
                      scope="col"
                      className={clasesColumna(c)}
                      aria-sort={activa ? (orden!.direccion === "asc" ? "ascending" : "descending") : undefined}
                    >
                      {c.ordenable ? (
                        <button type="button" className="th-orden" onClick={() => ordenarPor(c.clave)}>
                          {c.titulo}
                          <Icono nombre={activa ? (orden!.direccion === "asc" ? "flechaArriba" : "flechaAbajo") : "ordenar"} tamano={14} />
                          <span className="solo-lector">
                            {activa ? (orden!.direccion === "asc" ? ", orden ascendente" : ", orden descendente") : ", ordenar"}
                          </span>
                        </button>
                      ) : c.acciones ? (
                        <span className="solo-lector">{c.titulo}</span>
                      ) : (
                        c.titulo
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {datos.map((fila) => (
                <tr key={claveFila(fila)}>
                  {columnas.map((c) => (
                    <td key={c.clave} className={clasesColumna(c)}>
                      {c.celda ? c.celda(fila) : String((fila as Record<string, unknown>)[c.clave] ?? "—")}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {resultado && resultado.total > 0 && !error && (
        <nav className="paginacion" aria-label="Paginación">
          <span className="texto-suave" aria-live="polite">
            {desde}–{hasta} de {resultado.total}
          </span>
          <label className="paginacion-tamano">
            <span className="texto-suave">Por página</span>
            <select
              value={tamano}
              onChange={(e) => {
                setTamano(Number(e.target.value));
                setPagina(1);
              }}
            >
              {TAMANOS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
          <div className="paginacion-botones">
            <button type="button" className="boton-icono" onClick={() => setPagina((p) => p - 1)} disabled={pagina <= 1 || cargando} aria-label="Página anterior">
              <Icono nombre="anterior" />
            </button>
            <span>
              Página {resultado.pagina} de {resultado.paginas}
            </span>
            <button
              type="button"
              className="boton-icono"
              onClick={() => setPagina((p) => p + 1)}
              disabled={pagina >= resultado.paginas || cargando}
              aria-label="Página siguiente"
            >
              <Icono nombre="siguiente" />
            </button>
          </div>
        </nav>
      )}
    </div>
  );
}
