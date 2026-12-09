"use client";

import { useEffect, useRef, useState } from "react";
import { useAvisos } from "@/components/ui/Avisos";
import { EstadoCarga, EstadoError } from "@/components/ui/Estados";
import { Campo } from "@/components/ui/Formulario";
import { Insignia } from "@/components/ui/Insignia";
import { api, ErrorApi, mensajeDeError } from "@/lib/api";
import { urlImagenAdmin, type PublicacionProducto } from "@/lib/web-admin";

const bs = new Intl.NumberFormat("es-BO", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Publicación del producto en la web (H12, web.administrar): si se publica, nombre y texto
 * públicos, si se muestra el precio de venta y su galería de fotos (la primera es la portada).
 * La web nunca muestra costos ni stock.
 */
export function PublicacionWeb({ productoId }: { productoId: string }) {
  const avisos = useAvisos();
  const [p, setP] = useState<PublicacionProducto | null>(null);
  const [form, setForm] = useState({ publicado: false, nombreWeb: "", descripcionWeb: "", mostrarPrecio: false });
  const [error, setError] = useState<string | null>(null);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [ocupado, setOcupado] = useState(false);
  const [reintento, setReintento] = useState(0);
  const archivo = useRef<HTMLInputElement>(null);

  function cargar(datos: PublicacionProducto) {
    setP(datos);
    setForm({ publicado: datos.publicado, nombreWeb: datos.nombreWeb ?? "", descripcionWeb: datos.descripcionWeb ?? "", mostrarPrecio: datos.mostrarPrecio });
  }

  useEffect(() => {
    setError(null);
    api.get<PublicacionProducto>(`/web/productos/${productoId}`).then(cargar).catch((e) => setError(mensajeDeError(e)));
  }, [productoId, reintento]);

  async function accion(trabajo: () => Promise<PublicacionProducto>, exito: string) {
    setOcupado(true);
    try {
      cargar(await trabajo());
      setErrores({});
      avisos.mostrar({ tipo: "exito", mensaje: exito });
    } catch (e) {
      if (e instanceof ErrorApi && e.errores.length > 0) setErrores(e.porCampo());
      avisos.mostrar({ tipo: "error", mensaje: mensajeDeError(e) });
    } finally {
      setOcupado(false);
    }
  }

  const precio =
    p?.precioDesde == null ? "sin precio de venta" : p.precioHasta !== null && p.precioHasta > p.precioDesde ? `desde Bs ${bs.format(p.precioDesde)}` : `Bs ${bs.format(p.precioDesde)}`;

  return (
    <section className="tarjeta" id="web" aria-labelledby="titulo-web">
      <div className="titulo-con-insignia">
        <h2 id="titulo-web" className="subtitulo-formulario">
          Web
        </h2>
        {p && <Insignia tono={p.publicado ? "exito" : "neutro"}>{p.publicado ? "Publicado" : "No publicado"}</Insignia>}
      </div>
      {error ? (
        <EstadoError mensaje={error} alReintentar={() => setReintento((n) => n + 1)} />
      ) : !p ? (
        <EstadoCarga />
      ) : (
        <div className="pila">
          <form
            className="formulario-grilla"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              void accion(() => api.patch<PublicacionProducto>(`/web/productos/${productoId}`, form), form.publicado ? "Publicación guardada." : "El producto no se muestra en la web.");
            }}
          >
            <label className="casilla campo-ancho">
              <input type="checkbox" checked={form.publicado} disabled={!p.activo && !form.publicado} onChange={(e) => setForm({ ...form, publicado: e.target.checked })} />
              Publicar en el catálogo de la web
            </label>
            {!p.activo && <p className="texto-suave fs-sm m-0 campo-ancho">Un producto desactivado no se puede publicar.</p>}
            <Campo etiqueta="Nombre en la web" ayuda="Vacío: la descripción del inventario" error={errores.nombreWeb}>
              <input value={form.nombreWeb} maxLength={120} onChange={(e) => setForm({ ...form, nombreWeb: e.target.value })} />
            </Campo>
            <Campo etiqueta="Descripción en la web" error={errores.descripcionWeb} className="campo-ancho">
              <textarea rows={3} maxLength={1000} value={form.descripcionWeb} onChange={(e) => setForm({ ...form, descripcionWeb: e.target.value })} />
            </Campo>
            <label className="casilla campo-ancho">
              <input type="checkbox" checked={form.mostrarPrecio} onChange={(e) => setForm({ ...form, mostrarPrecio: e.target.checked })} />
              Mostrar el precio de venta ({precio}). Sin marcar: «Precio a consultar».
            </label>
            <div className="botones-fila campo-ancho">
              <button type="submit" className="btn btn-principal" disabled={ocupado}>
                Guardar publicación
              </button>
              {p.publicado && (
                <a href={`/catalogo/${productoId}`} target="_blank" rel="noopener noreferrer" className="btn btn-borde">
                  Ver en la web
                </a>
              )}
            </div>
          </form>

          <div>
            <h3 className="titulo-seccion fs-base">Fotos ({p.fotos.length} de 8)</h3>
            <p className="texto-suave fs-sm mt-0">La primera es la portada en el catálogo. JPG, PNG o WebP de hasta 5 MB.</p>
            {p.fotos.length > 0 && (
              <ul className="galeria-admin">
                {p.fotos.map((f, i) => (
                  <li key={f.id}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={urlImagenAdmin(f.id)} alt={`Foto ${i + 1}`} loading="lazy" />
                    {i === 0 && <Insignia tono="info">Portada</Insignia>}
                    <div className="botones-fila">
                      <button
                        type="button"
                        className="btn btn-borde btn-compacto"
                        disabled={ocupado || i === 0}
                        aria-label={`Mover la foto ${i + 1} antes`}
                        onClick={() => void accion(() => api.patch<PublicacionProducto>(`/web/productos/${productoId}/imagenes/${f.id}/posicion`, { direccion: "arriba" }), "Orden actualizado.")}
                      >
                        ←
                      </button>
                      <button
                        type="button"
                        className="btn btn-borde btn-compacto"
                        disabled={ocupado || i === p.fotos.length - 1}
                        aria-label={`Mover la foto ${i + 1} después`}
                        onClick={() => void accion(() => api.patch<PublicacionProducto>(`/web/productos/${productoId}/imagenes/${f.id}/posicion`, { direccion: "abajo" }), "Orden actualizado.")}
                      >
                        →
                      </button>
                      <button
                        type="button"
                        className="btn btn-borde btn-compacto"
                        disabled={ocupado}
                        onClick={() => void accion(() => api.post<PublicacionProducto>(`/web/productos/${productoId}/imagenes/${f.id}/quitar`), "Foto quitada.")}
                      >
                        Quitar
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {p.fotos.length < 8 && (
              <div className="lector-fila mt-2">
                <input ref={archivo} type="file" accept="image/jpeg,image/png,image/webp" aria-label="Foto del producto" />
                <button
                  type="button"
                  className="btn btn-borde"
                  disabled={ocupado}
                  onClick={() => {
                    const f = archivo.current?.files?.[0];
                    if (!f) return avisos.mostrar({ tipo: "error", mensaje: "Elige una foto." });
                    void accion(async () => {
                      const r = await api.subir<PublicacionProducto>("POST", `/web/productos/${productoId}/imagenes`, "archivo", f, f.name);
                      if (archivo.current) archivo.current.value = "";
                      return r;
                    }, "Foto subida.");
                  }}
                >
                  Subir foto
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
