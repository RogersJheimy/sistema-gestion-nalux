"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { FormularioMaterial, FormularioTarifa } from "@/components/cotizador/Formularios";
import { NavCotizador } from "@/components/cotizador/NavCotizador";
import { SinAcceso } from "@/components/sistema/SinAcceso";
import { useSesion } from "@/components/sistema/SesionProvider";
import { useAvisos } from "@/components/ui/Avisos";
import { EstadoCarga, EstadoError, EstadoVacio } from "@/components/ui/Estados";
import { Insignia } from "@/components/ui/Insignia";
import { ModalConfirmacion } from "@/components/ui/ModalConfirmacion";
import { api, ErrorApi, mensajeDeError } from "@/lib/api";
import { PERMISO_ADMINISTRAR, PERMISO_USAR, rangoDioptrias, type FichaMaterial, type OpcionesCotizador, type Tarifa } from "@/lib/cotizador";
import { bolivianos } from "@/lib/inventario";

const fecha = (f: string) => new Date(`${f}T12:00:00Z`).toLocaleDateString("es-BO", { timeZone: "UTC" });

/** Ficha del material: datos, tabla de precios por rangos (con vigencia) y su administración. */
export default function FichaMaterialPage() {
  const { id } = useParams<{ id: string }>();
  const { puede } = useSesion();
  const avisos = useAvisos();
  const [material, setMaterial] = useState<FichaMaterial | null>(null);
  const [opciones, setOpciones] = useState<OpcionesCotizador>({ tipo_lente: [], tratamiento: [] });
  const [error, setError] = useState<{ estado: number; mensaje: string } | null>(null);
  const [reintento, setReintento] = useState(0);
  const [editando, setEditando] = useState(false);
  const [tarifa, setTarifa] = useState<{ fila: Tarifa | null } | null>(null);
  const [cambiarTarifa, setCambiarTarifa] = useState<Tarifa | null>(null);
  const [cambiarMaterial, setCambiarMaterial] = useState(false);
  const [verInactivas, setVerInactivas] = useState(false);
  const permitido = puede(PERMISO_USAR, PERMISO_ADMINISTRAR);
  const administrar = puede(PERMISO_ADMINISTRAR);

  useEffect(() => {
    if (!permitido) return;
    setError(null);
    api
      .get<FichaMaterial>(`/cotizador/materiales/${id}`)
      .then(setMaterial)
      .catch((e) => setError({ estado: e instanceof ErrorApi ? e.estado : 0, mensaje: mensajeDeError(e) }));
  }, [id, permitido, reintento]);

  useEffect(() => {
    if (!administrar) return;
    api
      .get<OpcionesCotizador>("/cotizador/opciones")
      .then(setOpciones)
      .catch(() => undefined);
  }, [administrar]);

  if (!permitido) return <SinAcceso seccion="Materiales del cotizador" />;
  if (error) {
    return error.estado === 404 ? (
      <EstadoVacio titulo="Material no encontrado" descripcion="No existe o no pertenece a tu óptica." />
    ) : (
      <EstadoError mensaje={error.mensaje} alReintentar={() => setReintento((n) => n + 1)} />
    );
  }
  if (!material) return <EstadoCarga />;

  const tarifas = material.tarifas.filter((t) => verInactivas || t.activo);
  const inactivas = material.tarifas.filter((t) => !t.activo).length;

  return (
    <>
      <div className="pagina-encabezado">
        <div>
          <Link href="/sistema/cotizador/materiales" className="enlace-volver">
            ← Materiales y precios
          </Link>
          <h1>
            {material.codigo} · {material.nombre}
          </h1>
          <p className="texto-suave" style={{ margin: "6px 0 0", fontSize: 14 }}>
            {[material.tipo_lente, material.tratamiento].filter(Boolean).join(" · ") || "Sin clasificación"}{" "}
            {!material.activo && <Insignia tono="neutro">Inactivo</Insignia>}
          </p>
        </div>
        {administrar && (
          <div className="botones-fila">
            <button type="button" className="btn btn-borde" onClick={() => setEditando(true)}>
              Editar material
            </button>
            <button type="button" className="btn btn-borde" onClick={() => setCambiarMaterial(true)}>
              {material.activo ? "Desactivar" : "Reactivar"}
            </button>
          </div>
        )}
      </div>
      <NavCotizador />

      {editando && (
        <div className="tarjeta">
          <h2 className="subtitulo-formulario">Editar material</h2>
          <FormularioMaterial
            material={material}
            opciones={opciones}
            alCancelar={() => setEditando(false)}
            alGuardar={(m) => {
              setMaterial(m);
              setEditando(false);
              avisos.mostrar({ tipo: "exito", mensaje: "Material guardado." });
            }}
          />
        </div>
      )}

      <section className="tarjeta pila" aria-labelledby="titulo-tarifas">
        <div className="botones-fila" style={{ justifyContent: "space-between", alignItems: "center" }}>
          <h2 id="titulo-tarifas" className="subtitulo-formulario" style={{ margin: 0 }}>
            Tabla de precios
          </h2>
          <div className="botones-fila" style={{ alignItems: "center" }}>
            {inactivas > 0 && (
              <label className="casilla">
                <input type="checkbox" checked={verInactivas} onChange={(e) => setVerInactivas(e.target.checked)} />
                Ver desactivadas ({inactivas})
              </label>
            )}
            {administrar && material.activo && (
              <button type="button" className="btn btn-principal btn-compacto" onClick={() => setTarifa({ fila: null })}>
                Agregar tarifa
              </button>
            )}
          </div>
        </div>

        {tarifa && (
          <div className="tarjeta">
            <h3 className="subtitulo-formulario">{tarifa.fila ? "Editar tarifa" : "Nueva tarifa"}</h3>
            <FormularioTarifa
              key={tarifa.fila?.id ?? "nueva"}
              materialId={material.id}
              tarifa={tarifa.fila}
              alCancelar={() => setTarifa(null)}
              alGuardar={(m) => {
                setMaterial(m);
                setTarifa(null);
                avisos.mostrar({ tipo: "exito", mensaje: "Tarifa guardada." });
              }}
            />
          </div>
        )}

        {tarifas.length === 0 ? (
          <EstadoVacio titulo="Sin tarifas" descripcion="Este material todavía no tiene precios: no se puede cotizar hasta que se agreguen." />
        ) : (
          <div className="tabla-caja">
            <table className="tabla">
              <caption className="solo-lector">Tarifas por rango</caption>
              <thead>
                <tr>
                  <th scope="col">Esfera</th>
                  <th scope="col">Cilindro</th>
                  <th scope="col" style={{ textAlign: "right" }}>
                    Precio por ojo
                  </th>
                  <th scope="col">Vigencia</th>
                  <th scope="col">Estado</th>
                  {administrar && <th scope="col">Acciones</th>}
                </tr>
              </thead>
              <tbody>
                {tarifas.map((t) => (
                  <tr key={t.id}>
                    <td>{rangoDioptrias(t.esfera_desde, t.esfera_hasta)}</td>
                    <td>{rangoDioptrias(t.cilindro_desde, t.cilindro_hasta)}</td>
                    <td style={{ textAlign: "right", fontWeight: 600 }}>{bolivianos(t.precio)}</td>
                    <td>
                      Desde {fecha(t.vigente_desde)}
                      {t.vigente_hasta ? ` hasta ${fecha(t.vigente_hasta)}` : ""}
                    </td>
                    <td>
                      {!t.activo ? (
                        <Insignia tono="neutro">Desactivada</Insignia>
                      ) : t.vigente ? (
                        <Insignia tono="exito">Vigente</Insignia>
                      ) : (
                        <Insignia tono="atencion">Fuera de vigencia</Insignia>
                      )}
                    </td>
                    {administrar && (
                      <td>
                        <div className="botones-fila">
                          <button type="button" className="btn btn-borde btn-compacto" onClick={() => setTarifa({ fila: t })}>
                            Editar
                          </button>
                          <button type="button" className="btn btn-borde btn-compacto" onClick={() => setCambiarTarifa(t)}>
                            {t.activo ? "Desactivar" : "Reactivar"}
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ModalConfirmacion
        abierto={cambiarTarifa !== null}
        titulo={cambiarTarifa?.activo ? "¿Desactivar la tarifa?" : "¿Reactivar la tarifa?"}
        textoConfirmar={cambiarTarifa?.activo ? "Desactivar" : "Reactivar"}
        peligro={!!cambiarTarifa?.activo}
        alCancelar={() => setCambiarTarifa(null)}
        alConfirmar={async () => {
          if (!cambiarTarifa) return;
          setMaterial(await api.patch<FichaMaterial>(`/cotizador/materiales/${material.id}/tarifas/${cambiarTarifa.id}/estado`, { activo: !cambiarTarifa.activo }));
          setCambiarTarifa(null);
          avisos.mostrar({ tipo: "exito", mensaje: "Tarifa actualizada." });
        }}
      >
        <p style={{ margin: 0 }}>
          {cambiarTarifa?.activo
            ? "Las medidas de ese rango quedarán sin precio hasta que agregues otra tarifa."
            : "Volverá a usarse en las cotizaciones si no se solapa con otra tarifa activa."}
        </p>
      </ModalConfirmacion>

      <ModalConfirmacion
        abierto={cambiarMaterial}
        titulo={material.activo ? "¿Desactivar el material?" : "¿Reactivar el material?"}
        textoConfirmar={material.activo ? "Desactivar" : "Reactivar"}
        peligro={material.activo}
        alCancelar={() => setCambiarMaterial(false)}
        alConfirmar={async () => {
          setMaterial(await api.patch<FichaMaterial>(`/cotizador/materiales/${material.id}/estado`, { activo: !material.activo }));
          setCambiarMaterial(false);
          avisos.mostrar({ tipo: "exito", mensaje: "Material actualizado." });
        }}
      >
        <p style={{ margin: 0 }}>
          {material.activo ? "Ya no aparecerá en el cotizador. Sus tarifas se conservan." : "Volverá a aparecer en el cotizador con sus tarifas activas."}
        </p>
      </ModalConfirmacion>
    </>
  );
}
