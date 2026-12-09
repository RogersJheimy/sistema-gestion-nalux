"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { SinAcceso } from "@/components/sistema/SinAcceso";
import { useSesion } from "@/components/sistema/SesionProvider";
import { useAvisos } from "@/components/ui/Avisos";
import { EstadoCarga, EstadoError, EstadoVacio } from "@/components/ui/Estados";
import { Campo, useFormulario, type Errores } from "@/components/ui/Formulario";
import { Insignia } from "@/components/ui/Insignia";
import { ModalConfirmacion } from "@/components/ui/ModalConfirmacion";
import { api, mensajeDeError } from "@/lib/api";
import { PERMISO_ADMINISTRAR, type EtapaOrden } from "@/lib/ventas";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";

/**
 * Etapas de la orden de trabajo (catálogo editable, H8 parte B, decisión B2). Lista ordenada sin
 * reglas de transición: desde la orden se puede pasar a cualquier etapa activa. Las etapas reales
 * están pendientes de la dueña. Nada se borra: una etapa se desactiva.
 */
export default function EtapasOrdenPage() {
  const { puede } = useSesion();
  if (!puede(PERMISO_ADMINISTRAR)) return <SinAcceso seccion="Etapas de la orden" />;
  return <Etapas />;
}

function Etapas() {
  const avisos = useAvisos();
  const [etapas, setEtapas] = useState<EtapaOrden[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editando, setEditando] = useState<{ fila: EtapaOrden | null } | null>(null);
  const [cambiando, setCambiando] = useState<EtapaOrden | null>(null);
  const [moviendo, setMoviendo] = useState<string | null>(null);

  const cargar = useCallback(() => {
    setError(null);
    api
      .get<EtapaOrden[]>("/etapas-orden")
      .then(setEtapas)
      .catch((e) => setError(mensajeDeError(e)));
  }, []);
  useEffect(cargar, [cargar]);

  async function mover(e: EtapaOrden, direccion: "arriba" | "abajo") {
    setMoviendo(e.id);
    try {
      setEtapas(await api.patch<EtapaOrden[]>(`/etapas-orden/${e.id}/posicion`, { direccion }));
    } catch (err) {
      avisos.mostrar({ tipo: "error", mensaje: mensajeDeError(err) });
    } finally {
      setMoviendo(null);
    }
  }

  return (
    <>
      <Link href="/sistema/administracion" className="enlace-volver">
        ← Administración
      </Link>
      <EncabezadoPagina
        titulo="Etapas de la orden"
        migas={[{ texto: "Inicio", href: "/sistema" }, { texto: "Administración", href: "/sistema/administracion" }, { texto: "Etapas de la orden" }]}
        descripcion={<>Las órdenes nuevas empiezan en la primera etapa activa. Marca «Cierra la orden» en la etapa final (por ejemplo, la entrega) para separar las
            pendientes de las terminadas.</>}
        acciones={<><button type="button" className="btn btn-principal" onClick={() => setEditando({ fila: null })}>
          Agregar
        </button></>}
      />

      {editando && (
        <div className="tarjeta">
          <h2 className="subtitulo-formulario">{editando.fila ? "Editar etapa" : "Nueva etapa"}</h2>
          <FormularioEtapa
            key={editando.fila?.id ?? "nueva"}
            fila={editando.fila}
            alCancelar={() => setEditando(null)}
            alGuardar={(e) => {
              setEditando(null);
              cargar();
              avisos.mostrar({ tipo: "exito", mensaje: `Se guardó «${e.nombre}».` });
            }}
          />
        </div>
      )}

      {error ? (
        <EstadoError mensaje={error} alReintentar={cargar} />
      ) : !etapas ? (
        <EstadoCarga />
      ) : etapas.length === 0 ? (
        <EstadoVacio titulo="No hay etapas" descripcion="Sin etapas, las órdenes se crean sin etapa. Agrega las que usa tu óptica." />
      ) : (
        <div className="tabla-caja">
          <table className="tabla">
            <thead>
              <tr>
                <th scope="col">Orden</th>
                <th scope="col">Nombre</th>
                <th scope="col">Cierra la orden</th>
                <th scope="col" className="num">
                  Órdenes en esta etapa
                </th>
                <th scope="col">Estado</th>
                <th scope="col">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {etapas.map((e, i) => (
                <tr key={e.id}>
                  <td>
                    <div className="botones-fila" style={{ flexWrap: "nowrap" }}>
                      <button
                        type="button"
                        className="btn btn-borde btn-compacto"
                        aria-label={`Subir «${e.nombre}»`}
                        disabled={i === 0 || moviendo !== null}
                        onClick={() => mover(e, "arriba")}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        className="btn btn-borde btn-compacto"
                        aria-label={`Bajar «${e.nombre}»`}
                        disabled={i === etapas.length - 1 || moviendo !== null}
                        onClick={() => mover(e, "abajo")}
                      >
                        ↓
                      </button>
                    </div>
                  </td>
                  <td>
                    <strong>{e.nombre}</strong>
                  </td>
                  <td>{e.cierra_orden ? <Insignia tono="exito">Sí</Insignia> : <span className="texto-suave">No</span>}</td>
                  <td className="num">{e.cantidad_ordenes}</td>
                  <td>
                    <Insignia tono={e.activo ? "exito" : "neutro"}>{e.activo ? "Activa" : "Inactiva"}</Insignia>
                  </td>
                  <td>
                    <div className="botones-fila">
                      <button type="button" className="btn btn-borde btn-compacto" onClick={() => setEditando({ fila: e })}>
                        Editar
                      </button>
                      <button type="button" className="btn btn-borde btn-compacto" onClick={() => setCambiando(e)}>
                        {e.activo ? "Desactivar" : "Reactivar"}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ModalConfirmacion
        abierto={cambiando !== null}
        titulo={cambiando?.activo ? `¿Desactivar «${cambiando?.nombre}»?` : `¿Reactivar «${cambiando?.nombre}»?`}
        textoConfirmar={cambiando?.activo ? "Desactivar" : "Reactivar"}
        peligro={!!cambiando?.activo}
        alCancelar={() => setCambiando(null)}
        alConfirmar={async () => {
          if (!cambiando) return;
          await api.patch(`/etapas-orden/${cambiando.id}/estado`, { activo: !cambiando.activo });
          avisos.mostrar({ tipo: "exito", mensaje: cambiando.activo ? `«${cambiando.nombre}» desactivada.` : `«${cambiando.nombre}» reactivada.` });
          setCambiando(null);
          cargar();
        }}
      >
        <p className="m-0">
          {cambiando?.activo
            ? `Ya no se podrá elegir al cambiar la etapa de una orden. Las ${cambiando.cantidad_ordenes} orden(es) que están en ella no cambian.`
            : "Volverá a poder elegirse."}
        </p>
      </ModalConfirmacion>
    </>
  );
}

type ValoresEtapa = { nombre: string; cierraOrden: boolean };

function FormularioEtapa({ fila, alGuardar, alCancelar }: { fila: EtapaOrden | null; alGuardar: (e: EtapaOrden) => void; alCancelar: () => void }) {
  const f = useFormulario<ValoresEtapa>({
    inicial: { nombre: fila?.nombre ?? "", cierraOrden: fila?.cierra_orden ?? false },
    validar: (v) => {
      const e: Errores<ValoresEtapa> = {};
      if (!v.nombre.trim()) e.nombre = "El nombre es obligatorio";
      return e;
    },
    alEnviar: async (v) => {
      const cuerpo = { nombre: v.nombre, cierraOrden: v.cierraOrden };
      alGuardar(fila ? await api.patch<EtapaOrden>(`/etapas-orden/${fila.id}`, cuerpo) : await api.post<EtapaOrden>("/etapas-orden", cuerpo));
    },
  });
  return (
    <form className="formulario-grilla" onSubmit={f.enviar} noValidate>
      <Campo etiqueta="Nombre" error={f.errores.nombre} requerido>
        <input value={f.valores.nombre} onChange={(e) => f.cambiar("nombre", e.target.value)} maxLength={60} autoFocus />
      </Campo>
      <label className="casilla self-fin">
        <input type="checkbox" checked={f.valores.cierraOrden} onChange={(e) => f.cambiar("cierraOrden", e.target.checked)} />
        <span>Cierra la orden (la orden deja de estar pendiente)</span>
      </label>
      <div className="formulario-pie">
        {f.errorGeneral && (
          <p className="mensaje-error" role="alert">
            {f.errorGeneral}
          </p>
        )}
        <div className="botones-fila">
          <button type="submit" className="btn btn-principal" disabled={f.enviando}>
            {f.enviando ? "Guardando…" : fila ? "Guardar cambios" : "Agregar"}
          </button>
          <button type="button" className="btn btn-borde" onClick={alCancelar} disabled={f.enviando}>
            Cancelar
          </button>
        </div>
      </div>
    </form>
  );
}
