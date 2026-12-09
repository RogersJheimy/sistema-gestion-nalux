"use client";

import { useEffect, useState } from "react";
import { SinAcceso } from "@/components/sistema/SinAcceso";
import { useSesion } from "@/components/sistema/SesionProvider";
import { useAvisos } from "@/components/ui/Avisos";
import { EstadoCarga, EstadoError, EstadoVacio } from "@/components/ui/Estados";
import { Campo, useFormulario, type Errores } from "@/components/ui/Formulario";
import { Insignia } from "@/components/ui/Insignia";
import { ModalConfirmacion } from "@/components/ui/ModalConfirmacion";
import { NavWeb } from "@/components/web-admin/NavWeb";
import { SelectorImagen } from "@/components/web-admin/SelectorImagen";
import { api, mensajeDeError } from "@/lib/api";
import { PERMISO_WEB, type ImagenWeb, type PromocionAdmin } from "@/lib/web-admin";

const ESTADO: Record<PromocionAdmin["estadoVigencia"], { texto: string; tono: "exito" | "info" | "neutro" }> = {
  vigente: { texto: "En la web", tono: "exito" },
  programada: { texto: "Programada", tono: "info" },
  terminada: { texto: "Terminada", tono: "neutro" },
};

const fecha = (f: string) => f.split("-").reverse().join("/");

/** Promociones con vigencia: la web muestra solo las activas cuyo periodo incluye hoy (hora de La Paz). */
export default function PromocionesWebPage() {
  const { puede } = useSesion();
  const avisos = useAvisos();
  const [promociones, setPromociones] = useState<PromocionAdmin[] | null>(null);
  const [imagenes, setImagenes] = useState<ImagenWeb[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [editando, setEditando] = useState<{ fila: PromocionAdmin | null } | null>(null);
  const [cambiando, setCambiando] = useState<PromocionAdmin | null>(null);
  const [reintento, setReintento] = useState(0);
  const permitido = puede(PERMISO_WEB);

  useEffect(() => {
    if (!permitido) return;
    setError(null);
    Promise.all([api.get<PromocionAdmin[]>("/web/promociones"), api.get<ImagenWeb[]>("/web/imagenes")])
      .then(([p, i]) => {
        setPromociones(p);
        setImagenes(i);
      })
      .catch((e) => setError(mensajeDeError(e)));
  }, [permitido, reintento]);

  if (!permitido) return <SinAcceso seccion="Web y catálogo" />;

  return (
    <>
      <NavWeb subtitulo="Ofertas con fecha de inicio y de fin. La web muestra una cuenta regresiva discreta si la activas." />
      {editando ? (
        <section className="tarjeta">
          <h2 className="subtitulo-formulario">{editando.fila ? "Editar promoción" : "Nueva promoción"}</h2>
          <FormularioPromocion
            key={editando.fila?.id ?? "nueva"}
            fila={editando.fila}
            imagenes={imagenes}
            alCancelar={() => setEditando(null)}
            alGuardar={(p) => {
              setEditando(null);
              avisos.mostrar({ tipo: "exito", mensaje: `Se guardó «${p.titulo}».` });
              setReintento((n) => n + 1);
            }}
          />
        </section>
      ) : (
        <div>
          <button type="button" className="btn btn-principal" onClick={() => setEditando({ fila: null })}>
            Nueva promoción
          </button>
        </div>
      )}

      <section className="tarjeta" aria-label="Promociones">
        {error ? (
          <EstadoError mensaje={error} alReintentar={() => setReintento((n) => n + 1)} />
        ) : !promociones ? (
          <EstadoCarga />
        ) : promociones.length === 0 ? (
          <EstadoVacio titulo="Todavía no hay promociones" descripcion="Crea la primera con su fecha de inicio y de fin." />
        ) : (
          <div className="tabla-caja">
            <table className="tabla">
              <thead>
                <tr>
                  <th scope="col">Promoción</th>
                  <th scope="col">Vigencia</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {promociones.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <strong>{p.titulo}</strong>
                    </td>
                    <td>
                      {fecha(p.vigenteDesde)} al {fecha(p.vigenteHasta)}
                    </td>
                    <td>
                      {p.activo ? <Insignia tono={ESTADO[p.estadoVigencia].tono}>{ESTADO[p.estadoVigencia].texto}</Insignia> : <Insignia tono="neutro">Desactivada</Insignia>}
                    </td>
                    <td>
                      <div className="botones-fila">
                        <button type="button" className="btn btn-borde btn-compacto" onClick={() => setEditando({ fila: p })}>
                          Editar
                        </button>
                        <button type="button" className="btn btn-borde btn-compacto" onClick={() => setCambiando(p)}>
                          {p.activo ? "Desactivar" : "Reactivar"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ModalConfirmacion
        abierto={cambiando !== null}
        titulo={cambiando?.activo ? `¿Desactivar «${cambiando?.titulo}»?` : `¿Reactivar «${cambiando?.titulo}»?`}
        textoConfirmar={cambiando?.activo ? "Desactivar" : "Reactivar"}
        peligro={!!cambiando?.activo}
        alCancelar={() => setCambiando(null)}
        alConfirmar={async () => {
          if (!cambiando) return;
          await api.patch(`/web/promociones/${cambiando.id}/estado`, { activo: !cambiando.activo });
          setCambiando(null);
          setReintento((n) => n + 1);
        }}
      >
        <p className="m-0">{cambiando?.activo ? "Deja de mostrarse en la web aunque siga vigente." : "Vuelve a mostrarse en la web durante su vigencia."}</p>
      </ModalConfirmacion>
    </>
  );
}

type Valores = {
  titulo: string;
  descripcion: string;
  condiciones: string;
  vigenteDesde: string;
  vigenteHasta: string;
  imagenId: string | null;
  mostrarCuentaRegresiva: boolean;
};

function FormularioPromocion({ fila, imagenes, alGuardar, alCancelar }: {
  fila: PromocionAdmin | null;
  imagenes: ImagenWeb[];
  alGuardar: (p: PromocionAdmin) => void;
  alCancelar: () => void;
}) {
  const f = useFormulario<Valores>({
    inicial: {
      titulo: fila?.titulo ?? "",
      descripcion: fila?.descripcion ?? "",
      condiciones: fila?.condiciones ?? "",
      vigenteDesde: fila?.vigenteDesde ?? "",
      vigenteHasta: fila?.vigenteHasta ?? "",
      imagenId: fila?.imagenId ?? null,
      mostrarCuentaRegresiva: fila?.mostrarCuentaRegresiva ?? true,
    },
    validar: (v) => {
      const e: Errores<Valores> = {};
      if (!v.titulo.trim()) e.titulo = "Escribe el título";
      if (!v.vigenteDesde) e.vigenteDesde = "Elige la fecha de inicio";
      if (!v.vigenteHasta) e.vigenteHasta = "Elige la fecha de fin";
      else if (v.vigenteDesde && v.vigenteHasta < v.vigenteDesde) e.vigenteHasta = "La fecha de fin no puede ser anterior a la de inicio";
      return e;
    },
    alEnviar: async (v) => {
      alGuardar(fila ? await api.patch<PromocionAdmin>(`/web/promociones/${fila.id}`, v) : await api.post<PromocionAdmin>("/web/promociones", v));
    },
  });
  return (
    <form className="formulario-grilla" onSubmit={f.enviar} noValidate>
      <Campo etiqueta="Título" requerido error={f.errores.titulo} className="campo-ancho">
        <input value={f.valores.titulo} maxLength={120} onChange={(e) => f.cambiar("titulo", e.target.value)} autoFocus />
      </Campo>
      <Campo etiqueta="Desde" requerido error={f.errores.vigenteDesde}>
        <input type="date" value={f.valores.vigenteDesde} onChange={(e) => f.cambiar("vigenteDesde", e.target.value)} />
      </Campo>
      <Campo etiqueta="Hasta (incluido)" requerido error={f.errores.vigenteHasta}>
        <input type="date" value={f.valores.vigenteHasta} onChange={(e) => f.cambiar("vigenteHasta", e.target.value)} />
      </Campo>
      <Campo etiqueta="Descripción" error={f.errores.descripcion} className="campo-ancho">
        <textarea rows={3} maxLength={1000} value={f.valores.descripcion} onChange={(e) => f.cambiar("descripcion", e.target.value)} />
      </Campo>
      <Campo etiqueta="Condiciones" ayuda="Letra pequeña: lo que la óptica quiera aclarar" error={f.errores.condiciones} className="campo-ancho">
        <textarea rows={2} maxLength={1000} value={f.valores.condiciones} onChange={(e) => f.cambiar("condiciones", e.target.value)} />
      </Campo>
      <SelectorImagen etiqueta="Imagen (opcional)" imagenes={imagenes} valor={f.valores.imagenId} alCambiar={(id) => f.cambiar("imagenId", id)} error={f.errores.imagenId} />
      <label className="casilla campo-ancho">
        <input type="checkbox" checked={f.valores.mostrarCuentaRegresiva} onChange={(e) => f.cambiar("mostrarCuentaRegresiva", e.target.checked)} />
        Mostrar la cuenta regresiva hasta el final de la promoción
      </label>
      <div className="formulario-pie">
        {f.errorGeneral && (
          <p className="mensaje-error" role="alert">
            {f.errorGeneral}
          </p>
        )}
        <div className="botones-fila">
          <button type="submit" className="btn btn-principal" disabled={f.enviando}>
            {f.enviando ? "Guardando…" : fila ? "Guardar cambios" : "Crear promoción"}
          </button>
          <button type="button" className="btn btn-borde" onClick={alCancelar} disabled={f.enviando}>
            Cancelar
          </button>
        </div>
      </div>
    </form>
  );
}
