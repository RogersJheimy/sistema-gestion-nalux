"use client";

import { useEffect, useState, type FormEvent } from "react";
import { SinAcceso } from "@/components/sistema/SinAcceso";
import { useSesion } from "@/components/sistema/SesionProvider";
import { useAvisos } from "@/components/ui/Avisos";
import { EstadoCarga, EstadoError } from "@/components/ui/Estados";
import { Campo } from "@/components/ui/Formulario";
import { NavWeb } from "@/components/web-admin/NavWeb";
import { SelectorImagen } from "@/components/web-admin/SelectorImagen";
import { api, ErrorApi, mensajeDeError } from "@/lib/api";
import type { ContenidoWeb } from "@/lib/web";
import { ICONOS, PERMISO_WEB, type ImagenWeb, type RespuestaContenido } from "@/lib/web-admin";

type Errores = Record<string, string>;

/**
 * Contenido de la web institucional (web.administrar): hero, servicios, catálogo, nosotros,
 * contacto, mapa, horarios, redes y buscadores. Lo que se deja vacío aparece en la web como marcador.
 */
export default function ContenidoWebPage() {
  const { puede } = useSesion();
  const avisos = useAvisos();
  const [c, setC] = useState<ContenidoWeb | null>(null);
  const [imagenes, setImagenes] = useState<ImagenWeb[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [errores, setErrores] = useState<Errores>({});
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [reintento, setReintento] = useState(0);
  const permitido = puede(PERMISO_WEB);

  useEffect(() => {
    if (!permitido) return;
    setError(null);
    api
      .get<RespuestaContenido>("/web/contenido")
      .then((r) => {
        setC(r.contenido);
        setImagenes(r.imagenes);
      })
      .catch((e) => setError(mensajeDeError(e)));
  }, [permitido, reintento]);

  if (!permitido) return <SinAcceso seccion="Web y catálogo" />;

  /** Cambia un campo de una sección (heroe.titulo, contacto.whatsapp…). */
  function poner<S extends keyof ContenidoWeb>(seccion: S, valor: Partial<ContenidoWeb[S]>) {
    setC((actual) => (actual ? { ...actual, [seccion]: { ...(actual[seccion] as object), ...valor } } : actual));
    setErrores((e) => {
      const copia = { ...e };
      for (const k of Object.keys(valor)) delete copia[`${String(seccion)}.${k}`];
      return copia;
    });
  }

  async function guardar(evento: FormEvent) {
    evento.preventDefault();
    if (!c) return;
    setGuardando(true);
    setErrorGeneral(null);
    try {
      const r = await api.put<RespuestaContenido>("/web/contenido", c);
      setC(r.contenido);
      setImagenes(r.imagenes);
      setErrores({});
      avisos.mostrar({ tipo: "exito", mensaje: "Se guardó el contenido de la web." });
    } catch (e) {
      if (e instanceof ErrorApi && e.errores.length > 0) setErrores(e.porCampo());
      setErrorGeneral(mensajeDeError(e));
    } finally {
      setGuardando(false);
    }
  }

  const texto = (v: string) => v;
  const err = (campo: string) => errores[campo];

  return (
    <>
      <NavWeb subtitulo="Textos e imágenes de la web institucional. Lo que dejes vacío se muestra como marcador." />
      {error ? (
        <div className="tarjeta">
          <EstadoError mensaje={error} alReintentar={() => setReintento((n) => n + 1)} />
        </div>
      ) : !c ? (
        <EstadoCarga />
      ) : (
        <form className="pila" onSubmit={guardar} noValidate>
          <section className="tarjeta" aria-labelledby="t-heroe">
            <h2 id="t-heroe" className="subtitulo-formulario">Inicio (portada)</h2>
            <div className="formulario-grilla">
              <Campo etiqueta="Antetítulo" ayuda="Línea corta sobre el titular, p. ej. «Óptica · La Paz»" error={err("heroe.antetitulo")}>
                <input value={c.heroe.antetitulo ?? ""} maxLength={60} onChange={(e) => poner("heroe", { antetitulo: texto(e.target.value) })} />
              </Campo>
              <Campo etiqueta="Titular" ayuda="Hasta 90 caracteres; se ve muy grande" error={err("heroe.titulo")} className="campo-ancho">
                <input value={c.heroe.titulo ?? ""} maxLength={90} onChange={(e) => poner("heroe", { titulo: e.target.value })} />
              </Campo>
              <Campo etiqueta="Subtítulo" error={err("heroe.subtitulo")} className="campo-ancho">
                <textarea rows={2} value={c.heroe.subtitulo ?? ""} maxLength={240} onChange={(e) => poner("heroe", { subtitulo: e.target.value })} />
              </Campo>
              <SelectorImagen etiqueta="Imagen de la portada" imagenes={imagenes} valor={c.heroe.imagenId} alCambiar={(id) => poner("heroe", { imagenId: id })} error={err("heroe.imagenId")} />
            </div>
          </section>

          <section className="tarjeta" aria-labelledby="t-servicios">
            <h2 id="t-servicios" className="subtitulo-formulario">Servicios</h2>
            <p className="texto-suave fs-sm mt-0">Hasta 8. Cada uno con un ícono lineal, su nombre y una descripción breve.</p>
            <div className="pila">
              {c.servicios.map((s, i) => (
                <div key={i} className="formulario-grilla fila-editable">
                  <Campo etiqueta="Ícono" error={err(`servicios.${i}.icono`)}>
                    <select
                      value={s.icono}
                      onChange={(e) => setC({ ...c, servicios: c.servicios.map((x, j) => (j === i ? { ...x, icono: e.target.value as typeof s.icono } : x)) })}
                    >
                      {ICONOS.map((o) => (
                        <option key={o.valor} value={o.valor}>
                          {o.nombre}
                        </option>
                      ))}
                    </select>
                  </Campo>
                  <Campo etiqueta="Nombre" requerido error={err(`servicios.${i}.titulo`)}>
                    <input value={s.titulo} maxLength={60} onChange={(e) => setC({ ...c, servicios: c.servicios.map((x, j) => (j === i ? { ...x, titulo: e.target.value } : x)) })} />
                  </Campo>
                  <Campo etiqueta="Descripción" error={err(`servicios.${i}.texto`)} className="campo-ancho">
                    <textarea rows={2} maxLength={300} value={s.texto ?? ""} onChange={(e) => setC({ ...c, servicios: c.servicios.map((x, j) => (j === i ? { ...x, texto: e.target.value } : x)) })} />
                  </Campo>
                  <div className="botones-fila campo-ancho">
                    <button type="button" className="btn btn-borde btn-compacto" disabled={i === 0} onClick={() => setC({ ...c, servicios: mover(c.servicios, i, -1) })}>
                      Subir
                    </button>
                    <button type="button" className="btn btn-borde btn-compacto" disabled={i === c.servicios.length - 1} onClick={() => setC({ ...c, servicios: mover(c.servicios, i, 1) })}>
                      Bajar
                    </button>
                    <button type="button" className="btn btn-borde btn-compacto" onClick={() => setC({ ...c, servicios: c.servicios.filter((_, j) => j !== i) })}>
                      Quitar
                    </button>
                  </div>
                </div>
              ))}
              {c.servicios.length < 8 && (
                <div>
                  <button type="button" className="btn btn-borde" onClick={() => setC({ ...c, servicios: [...c.servicios, { icono: "ojo", titulo: "", texto: null }] })}>
                    Agregar servicio
                  </button>
                </div>
              )}
            </div>
          </section>

          <section className="tarjeta" aria-labelledby="t-catalogo">
            <h2 id="t-catalogo" className="subtitulo-formulario">Catálogo y nosotros</h2>
            <p className="texto-suave fs-sm mt-0">Los productos se publican desde la ficha de cada producto en Inventario o en «Productos publicados».</p>
            <div className="formulario-grilla">
              <Campo etiqueta="Título del catálogo" error={err("catalogo.titulo")}>
                <input value={c.catalogo.titulo ?? ""} maxLength={90} onChange={(e) => poner("catalogo", { titulo: e.target.value })} />
              </Campo>
              <Campo etiqueta="Texto del catálogo" error={err("catalogo.texto")} className="campo-ancho">
                <textarea rows={2} maxLength={2000} value={c.catalogo.texto ?? ""} onChange={(e) => poner("catalogo", { texto: e.target.value })} />
              </Campo>
              <Campo etiqueta="Título de «Nosotros»" ayuda="Vacío: el nombre de la óptica" error={err("nosotros.titulo")}>
                <input value={c.nosotros.titulo ?? ""} maxLength={90} onChange={(e) => poner("nosotros", { titulo: e.target.value })} />
              </Campo>
              <Campo etiqueta="Texto de «Nosotros»" error={err("nosotros.texto")} className="campo-ancho">
                <textarea rows={5} maxLength={2000} value={c.nosotros.texto ?? ""} onChange={(e) => poner("nosotros", { texto: e.target.value })} />
              </Campo>
              <SelectorImagen etiqueta="Foto de «Nosotros»" imagenes={imagenes} valor={c.nosotros.imagenId} alCambiar={(id) => poner("nosotros", { imagenId: id })} error={err("nosotros.imagenId")} />
            </div>
          </section>

          <section className="tarjeta" aria-labelledby="t-contacto">
            <h2 id="t-contacto" className="subtitulo-formulario">Contacto y ubicación</h2>
            <div className="formulario-grilla">
              <Campo etiqueta="WhatsApp" ayuda="Con código de país, p. ej. 591 7XXXXXXX. Vacío: el de Configuración" error={err("contacto.whatsapp")}>
                <input inputMode="tel" value={c.contacto.whatsapp ?? ""} maxLength={20} onChange={(e) => poner("contacto", { whatsapp: e.target.value })} />
              </Campo>
              <Campo etiqueta="Mensaje inicial de WhatsApp" ayuda="Se escribe solo al abrir el chat" error={err("contacto.mensajeWhatsapp")} className="campo-ancho">
                <input value={c.contacto.mensajeWhatsapp ?? ""} maxLength={300} onChange={(e) => poner("contacto", { mensajeWhatsapp: e.target.value })} />
              </Campo>
              <Campo etiqueta="Teléfono" error={err("contacto.telefono")}>
                <input value={c.contacto.telefono ?? ""} maxLength={40} onChange={(e) => poner("contacto", { telefono: e.target.value })} />
              </Campo>
              <Campo etiqueta="Correo" error={err("contacto.correo")}>
                <input type="email" value={c.contacto.correo ?? ""} maxLength={120} onChange={(e) => poner("contacto", { correo: e.target.value })} />
              </Campo>
              <Campo etiqueta="Dirección" error={err("contacto.direccion")} className="campo-ancho">
                <input value={c.contacto.direccion ?? ""} maxLength={200} onChange={(e) => poner("contacto", { direccion: e.target.value })} />
              </Campo>
              <Campo etiqueta="Referencia" ayuda="p. ej. «Frente a la plaza»" error={err("contacto.referencia")} className="campo-ancho">
                <input value={c.contacto.referencia ?? ""} maxLength={200} onChange={(e) => poner("contacto", { referencia: e.target.value })} />
              </Campo>
              <Campo etiqueta="Enlace de Google Maps" ayuda="Google Maps → Compartir → Copiar enlace" error={err("mapa.enlace")} className="campo-ancho">
                <input type="url" value={c.mapa.enlace ?? ""} maxLength={500} onChange={(e) => poner("mapa", { enlace: e.target.value })} />
              </Campo>
              <Campo
                etiqueta="Mapa incrustado (opcional)"
                ayuda="Google Maps → Compartir → Insertar un mapa: pega solo la dirección que empieza con https://www.google.com/maps/embed?"
                error={err("mapa.incrustado")}
                className="campo-ancho"
              >
                <input type="url" value={c.mapa.incrustado ?? ""} maxLength={500} onChange={(e) => poner("mapa", { incrustado: e.target.value })} />
              </Campo>
            </div>
          </section>

          <section className="tarjeta" aria-labelledby="t-horarios">
            <h2 id="t-horarios" className="subtitulo-formulario">Horarios</h2>
            <div className="pila">
              {c.horarios.map((h, i) => (
                <div key={i} className="formulario-grilla fila-editable">
                  <Campo etiqueta="Días" requerido error={err(`horarios.${i}.dias`)}>
                    <input value={h.dias} maxLength={60} onChange={(e) => setC({ ...c, horarios: c.horarios.map((x, j) => (j === i ? { ...x, dias: e.target.value } : x)) })} />
                  </Campo>
                  <Campo etiqueta="Horas" requerido error={err(`horarios.${i}.horas`)}>
                    <input value={h.horas} maxLength={60} onChange={(e) => setC({ ...c, horarios: c.horarios.map((x, j) => (j === i ? { ...x, horas: e.target.value } : x)) })} />
                  </Campo>
                  <div className="self-fin">
                    <button type="button" className="btn btn-borde btn-compacto" onClick={() => setC({ ...c, horarios: c.horarios.filter((_, j) => j !== i) })}>
                      Quitar
                    </button>
                  </div>
                </div>
              ))}
              {c.horarios.length < 10 && (
                <div>
                  <button type="button" className="btn btn-borde" onClick={() => setC({ ...c, horarios: [...c.horarios, { dias: "", horas: "" }] })}>
                    Agregar horario
                  </button>
                </div>
              )}
            </div>
          </section>

          <section className="tarjeta" aria-labelledby="t-redes">
            <h2 id="t-redes" className="subtitulo-formulario">Redes sociales y buscadores</h2>
            <div className="formulario-grilla">
              {(["facebook", "instagram", "tiktok"] as const).map((r) => (
                <Campo key={r} etiqueta={r === "tiktok" ? "TikTok" : r[0].toUpperCase() + r.slice(1)} error={err(`redes.${r}`)}>
                  <input type="url" placeholder="https://" value={c.redes[r] ?? ""} maxLength={500} onChange={(e) => poner("redes", { [r]: e.target.value })} />
                </Campo>
              ))}
              <Campo etiqueta="Título para buscadores y WhatsApp" ayuda="Vacío: el nombre de la óptica" error={err("seo.titulo")} className="campo-ancho">
                <input value={c.seo.titulo ?? ""} maxLength={70} onChange={(e) => poner("seo", { titulo: e.target.value })} />
              </Campo>
              <Campo etiqueta="Descripción para buscadores y WhatsApp" ayuda="Hasta 170 caracteres. Vacío: el subtítulo de la portada" error={err("seo.descripcion")} className="campo-ancho">
                <textarea rows={2} maxLength={170} value={c.seo.descripcion ?? ""} onChange={(e) => poner("seo", { descripcion: e.target.value })} />
              </Campo>
            </div>
          </section>

          <div className="barra-guardar">
            {errorGeneral && (
              <p className="mensaje-error" role="alert">
                {errorGeneral}
              </p>
            )}
            <button type="submit" className="btn btn-principal" disabled={guardando}>
              {guardando ? "Guardando…" : "Guardar contenido"}
            </button>
          </div>
        </form>
      )}
    </>
  );
}

function mover<T>(lista: T[], i: number, paso: -1 | 1): T[] {
  const copia = [...lista];
  [copia[i], copia[i + paso]] = [copia[i + paso], copia[i]];
  return copia;
}
