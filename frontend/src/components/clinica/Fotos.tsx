"use client";

import { useRef, useState } from "react";
import { useSesion } from "@/components/sistema/SesionProvider";
import { useAvisos } from "@/components/ui/Avisos";
import { ModalConfirmacion } from "@/components/ui/ModalConfirmacion";
import { api, mensajeDeError } from "@/lib/api";
import { fechaHora, type FichaConsulta } from "@/lib/clinica";

const MAX_BYTES = 5 * 1024 * 1024;

/**
 * Fotos de la consulta (esquema de lámpara, fondo de ojo, receta externa…).
 * Cada foto se abre en una pestaña nueva desde la API (con permiso y auditada); no hay miniaturas
 * para que abrir la consulta no "vea" todas las fotos. Se quitan solo en borrador.
 */
export function Fotos({ ficha, alCambiar }: { ficha: FichaConsulta; alCambiar: (f: FichaConsulta) => void }) {
  const { puede } = useSesion();
  const avisos = useAvisos();
  const entrada = useRef<HTMLInputElement>(null);
  const [descripcion, setDescripcion] = useState("");
  const [subiendo, setSubiendo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [quitar, setQuitar] = useState<string | null>(null);
  const puedeSubir = puede("clinica.registrar");
  const puedeQuitar = ficha.estado === "borrador" && ficha.puede_editar;

  async function subir() {
    const archivo = entrada.current?.files?.[0];
    setError(null);
    if (!archivo) return setError("Elige una foto");
    if (archivo.size > MAX_BYTES) return setError("La foto no puede pasar de 5 MB");
    setSubiendo(true);
    try {
      const actualizada = await api.subir<FichaConsulta>("POST", `/consultas/${ficha.id}/adjuntos`, "archivo", archivo, archivo.name, {
        ...(descripcion.trim() ? { descripcion: descripcion.trim() } : {}),
      });
      alCambiar(actualizada);
      setDescripcion("");
      if (entrada.current) entrada.current.value = "";
      avisos.mostrar({ tipo: "exito", mensaje: "Foto agregada." });
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setSubiendo(false);
    }
  }

  return (
    <div className="seccion-clinica">
      <h3>Fotos</h3>
      {ficha.adjuntos.length === 0 ? (
        <p className="texto-suave" style={{ margin: 0 }}>
          Sin fotos.
        </p>
      ) : (
        <ul className="lista-fotos">
          {ficha.adjuntos.map((a) => (
            <li key={a.id}>
              <div>
                <strong>{a.descripcion ?? a.nombre_original}</strong>
                <span className="pie-meta">
                  {a.subido_por} · {fechaHora(a.creado_en)} · {Math.ceil(a.tamano / 1024)} KB
                </span>
              </div>
              <div className="botones-fila">
                <a className="btn btn-borde btn-compacto" href={`/api/consultas/${ficha.id}/adjuntos/${a.id}`} target="_blank" rel="noopener noreferrer">
                  Ver foto
                </a>
                {puedeQuitar && (
                  <button type="button" className="btn btn-borde btn-compacto" onClick={() => setQuitar(a.id)}>
                    Quitar
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {puedeSubir && (
        <div className="formulario-grilla">
          <div className="campo">
            <label htmlFor={`foto-${ficha.id}`}>Foto (JPG, PNG o WebP, hasta 5 MB)</label>
            <input id={`foto-${ficha.id}`} ref={entrada} type="file" accept="image/jpeg,image/png,image/webp" />
          </div>
          <div className="campo">
            <label htmlFor={`descripcion-foto-${ficha.id}`}>Descripción (opcional)</label>
            <input id={`descripcion-foto-${ficha.id}`} value={descripcion} maxLength={200} onChange={(e) => setDescripcion(e.target.value)} placeholder="Ej. esquema de lámpara OD" />
          </div>
          <div className="campo" style={{ justifyContent: "flex-end" }}>
            <button type="button" className="btn btn-borde" onClick={subir} disabled={subiendo}>
              {subiendo ? "Subiendo…" : "Agregar foto"}
            </button>
          </div>
          {error && (
            <p className="mensaje-error campo-ancho" role="alert">
              {error}
            </p>
          )}
        </div>
      )}

      <ModalConfirmacion
        abierto={quitar !== null}
        titulo="¿Quitar la foto?"
        textoConfirmar="Quitar"
        peligro
        alCancelar={() => setQuitar(null)}
        alConfirmar={async () => {
          const actualizada = await api.patch<FichaConsulta>(`/consultas/${ficha.id}/adjuntos/${quitar}/estado`);
          alCambiar(actualizada);
          setQuitar(null);
          avisos.mostrar({ tipo: "exito", mensaje: "Foto quitada." });
        }}
      >
        <p style={{ margin: 0 }}>Deja de aparecer en la consulta. El archivo se conserva en el servidor.</p>
      </ModalConfirmacion>
    </div>
  );
}
