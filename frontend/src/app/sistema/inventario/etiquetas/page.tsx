"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { CodigoBarras } from "@/components/inventario/CodigoBarras";
import { LectorCodigo } from "@/components/inventario/LectorCodigo";
import { NavInventario } from "@/components/inventario/NavInventario";
import { SinAcceso } from "@/components/sistema/SinAcceso";
import { useSesion } from "@/components/sistema/SesionProvider";
import { useAvisos } from "@/components/ui/Avisos";
import { EstadoCarga, EstadoVacio } from "@/components/ui/Estados";
import { api, mensajeDeError } from "@/lib/api";
import { bolivianos, nombreVariante, type ProductoFicha } from "@/lib/inventario";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";

type Etiqueta = {
  varianteId: string;
  codigo: string;
  descripcion: string;
  variante: string;
  precio: number | null;
  cantidad: number;
};

type Formato = "hoja" | "individual";

/** Tamaño de la etiqueta individual (impresora de etiquetas). Pendiente de confirmar con la dueña (D5). */
const ETIQUETA_MM = { ancho: 50, alto: 25 };
const MAX_ETIQUETAS = 500;

function desdeProducto(p: ProductoFicha, soloVariante?: string): Etiqueta[] {
  return p.variantes
    .filter((v) => (soloVariante ? v.id === soloVariante : v.activo))
    .map((v) => ({
      varianteId: v.id,
      codigo: v.codigo_interno,
      descripcion: p.descripcion,
      variante: nombreVariante(v),
      precio: v.precio_venta,
      // Por defecto, una etiqueta por unidad en stock (al menos una).
      cantidad: Math.max(1, Math.min(v.stock_total, 100)),
    }));
}

/**
 * Etiquetas imprimibles con el código interno en Code128 (D5: se generan en el navegador).
 * Se agregan desde la ficha del producto (?producto=…) o escaneando/escribiendo códigos.
 * Se imprimen en hoja A4 (grilla) o una por etiqueta para impresora de etiquetas.
 */
export default function EtiquetasPage() {
  return (
    <Suspense fallback={<EstadoCarga />}>
      <Etiquetas />
    </Suspense>
  );
}

function Etiquetas() {
  const { puede, sesion } = useSesion();
  const avisos = useAvisos();
  const productoInicial = useSearchParams().get("producto");
  const [etiquetas, setEtiquetas] = useState<Etiqueta[]>([]);
  const [cargando, setCargando] = useState(false);
  const [formato, setFormato] = useState<Formato>("hoja");
  const [conPrecio, setConPrecio] = useState(true);
  const permitido = puede("inventario.ver");

  function agregar(nuevas: Etiqueta[]) {
    setEtiquetas((actuales) => {
      const resultado = [...actuales];
      for (const n of nuevas) {
        const i = resultado.findIndex((e) => e.varianteId === n.varianteId);
        if (i >= 0) resultado[i] = { ...resultado[i], cantidad: Math.min(resultado[i].cantidad + 1, 100) };
        else resultado.push(n);
      }
      return resultado;
    });
  }

  useEffect(() => {
    if (!permitido || !productoInicial) return;
    setCargando(true);
    api
      .get<ProductoFicha>(`/inventario/productos/${productoInicial}`)
      .then((p) => setEtiquetas(desdeProducto(p)))
      .catch((e) => avisos.mostrar({ tipo: "error", mensaje: `No se pudo cargar el producto. ${mensajeDeError(e)}` }))
      .finally(() => setCargando(false));
  }, [permitido, productoInicial, avisos]);

  // La etiqueta individual necesita un tamaño de página propio al imprimir.
  useEffect(() => {
    if (formato !== "individual") return;
    const estilo = document.createElement("style");
    estilo.textContent = `@media print { @page { size: ${ETIQUETA_MM.ancho}mm ${ETIQUETA_MM.alto}mm; margin: 0; } }`;
    document.head.appendChild(estilo);
    return () => estilo.remove();
  }, [formato]);

  if (!permitido) return <SinAcceso seccion="Etiquetas" />;

  const total = etiquetas.reduce((s, e) => s + e.cantidad, 0);
  const copias = etiquetas.flatMap((e) => Array.from({ length: e.cantidad }, (_, i) => ({ ...e, clave: `${e.varianteId}-${i}` })));

  return (
    <>
      <div className="no-imprimir">
        <EncabezadoPagina
          titulo="Etiquetas"
          migas={[{ texto: "Inicio", href: "/sistema" }, { texto: "Inventario", href: "/sistema/inventario" }, { texto: "Etiquetas" }]}
          descripcion="Código de barras del código interno (Code128), listo para imprimir y pegar en el producto."
        />
      </div>
      <div className="no-imprimir pila">
        <NavInventario />
        <LectorCodigo
          etiqueta="Agregar por código"
          alEncontrar={async (r) => {
            try {
              const p = await api.get<ProductoFicha>(`/inventario/productos/${r.productoId}`);
              agregar(desdeProducto(p, r.varianteId).map((e) => ({ ...e, cantidad: 1 })));
            } catch (e) {
              avisos.mostrar({ tipo: "error", mensaje: mensajeDeError(e) });
            }
          }}
        />

        <section className="tarjeta pila" aria-label="Etiquetas a imprimir">
          {cargando ? (
            <EstadoCarga compacto />
          ) : etiquetas.length === 0 ? (
            <EstadoVacio
              icono="inventario"
              titulo="Sin etiquetas"
              descripcion="Escanea o escribe un código arriba, o abre un producto y pulsa «Etiquetas»."
            />
          ) : (
            <>
              <div className="tabla-caja">
                <table className="tabla">
                  <thead>
                    <tr>
                      <th scope="col">Código</th>
                      <th scope="col">Producto</th>
                      <th scope="col">Copias</th>
                      <th scope="col">
                        <span className="solo-lector">Acciones</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {etiquetas.map((e, i) => (
                      <tr key={e.varianteId}>
                        <td>
                          <strong>{e.codigo}</strong>
                        </td>
                        <td>
                          {e.descripcion} · {e.variante}
                        </td>
                        <td>
                          <input
                            className="entrada-corta"
                            type="number"
                            min={0}
                            max={100}
                            aria-label={`Copias de ${e.codigo}`}
                            value={e.cantidad}
                            onChange={(ev) => {
                              const n = Math.max(0, Math.min(100, Math.trunc(Number(ev.target.value) || 0)));
                              setEtiquetas((l) => l.map((x, j) => (j === i ? { ...x, cantidad: n } : x)));
                            }}
                          />
                        </td>
                        <td>
                          <button type="button" className="btn btn-borde btn-compacto" onClick={() => setEtiquetas((l) => l.filter((_, j) => j !== i))}>
                            Quitar
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="barra-filtros" role="group" aria-label="Opciones de impresión">
                <label>
                  <span>Formato</span>
                  <select value={formato} onChange={(e) => setFormato(e.target.value as Formato)}>
                    <option value="hoja">Hoja A4 (varias por hoja)</option>
                    <option value="individual">
                      Una por etiqueta ({ETIQUETA_MM.ancho} × {ETIQUETA_MM.alto} mm)
                    </option>
                  </select>
                </label>
                <label className="casilla filtro-casilla">
                  <input type="checkbox" checked={conPrecio} onChange={(e) => setConPrecio(e.target.checked)} />
                  Mostrar precio
                </label>
              </div>
              <div className="botones-fila">
                <button type="button" className="btn btn-principal" onClick={() => window.print()} disabled={total === 0 || total > MAX_ETIQUETAS}>
                  Imprimir {total} etiqueta(s)
                </button>
                <button type="button" className="btn btn-borde" onClick={() => setEtiquetas([])}>
                  Vaciar
                </button>
              </div>
              {total > MAX_ETIQUETAS && <p className="mensaje-error">Hasta {MAX_ETIQUETAS} etiquetas por impresión.</p>}
            </>
          )}
        </section>
        {total > 0 && total <= MAX_ETIQUETAS && <h2 className="subtitulo-formulario">Vista previa</h2>}
      </div>

      {total > 0 && total <= MAX_ETIQUETAS && (
        <div className={`zona-impresion etiquetas-${formato}`} style={{ ["--etiqueta-ancho" as string]: `${ETIQUETA_MM.ancho}mm`, ["--etiqueta-alto" as string]: `${ETIQUETA_MM.alto}mm` }}>
          {copias.map((e) => (
            <div key={e.clave} className="etiqueta-producto">
              <span className="etiqueta-optica">{sesion.organizacion.nombre}</span>
              <span className="etiqueta-descripcion">
                {e.descripcion} · {e.variante}
              </span>
              <CodigoBarras valor={e.codigo} alto={formato === "individual" ? 30 : 38} ancho={formato === "individual" ? 1.2 : 1.4} />
              {conPrecio && e.precio !== null && <span className="etiqueta-precio">{bolivianos(e.precio)}</span>}
            </div>
          ))}
        </div>
      )}
    </>
  );
}
