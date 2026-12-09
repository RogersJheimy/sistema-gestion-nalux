"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { FormularioPlantilla } from "@/components/administracion/FormularioPlantilla";
import { SinAcceso } from "@/components/sistema/SinAcceso";
import { useSesion } from "@/components/sistema/SesionProvider";
import { useAvisos } from "@/components/ui/Avisos";
import { EstadoCarga, EstadoError, EstadoVacio } from "@/components/ui/Estados";
import { Insignia } from "@/components/ui/Insignia";
import { ModalConfirmacion } from "@/components/ui/ModalConfirmacion";
import { api, ErrorApi, mensajeDeError } from "@/lib/api";
import type { Plantilla } from "@/lib/administracion";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";

/** Editar una plantilla de rol, o desactivarla (no se borra: la referencian los usuarios). */
export default function PlantillaPage() {
  const { id } = useParams<{ id: string }>();
  const { puede } = useSesion();
  const router = useRouter();
  const avisos = useAvisos();
  const permitido = puede("usuarios.administrar");
  const [plantilla, setPlantilla] = useState<Plantilla | null>(null);
  const [error, setError] = useState<{ estado: number; mensaje: string } | null>(null);
  const [reintento, setReintento] = useState(0);
  const [confirmar, setConfirmar] = useState(false);

  useEffect(() => {
    if (!permitido) return;
    setError(null);
    api
      .get<Plantilla>(`/plantillas/${id}`)
      .then(setPlantilla)
      .catch((e) => setError({ estado: e instanceof ErrorApi ? e.estado : 0, mensaje: mensajeDeError(e) }));
  }, [id, permitido, reintento]);

  if (!permitido) return <SinAcceso seccion="Plantillas de rol" />;
  const volver = (
    <Link href="/sistema/administracion/plantillas" className="enlace-volver">
      ← Plantillas de rol
    </Link>
  );
  if (error)
    return (
      <>
        {volver}
        <div className="tarjeta">
          {error.estado === 404 ? (
            <EstadoVacio icono="buscar" titulo="Plantilla no encontrada" descripcion="No existe o no pertenece a tu óptica." />
          ) : (
            <EstadoError mensaje={error.mensaje} alReintentar={() => setReintento((n) => n + 1)} />
          )}
        </div>
      </>
    );
  if (!plantilla) return <EstadoCarga />;
  const p = plantilla;

  return (
    <>
      <EncabezadoPagina
        titulo={p.nombre}
        migas={[{ texto: "Inicio", href: "/sistema" }, { texto: "Administración", href: "/sistema/administracion" }, { texto: p.nombre }]}
        acciones={<><button type="button" className={`btn ${p.activo ? "btn-peligro" : "btn-borde-dorado"}`} onClick={() => setConfirmar(true)}>
          {p.activo ? "Desactivar" : "Reactivar"}
        </button></>}
      >
        {volver}
          
          <div className="ficha-insignias">
            <Insignia tono={p.activo ? "exito" : "neutro"}>{p.activo ? "Activa" : "Desactivada"}</Insignia>
            <Insignia tono="info">
              {p.cantidad_usuarios} {p.cantidad_usuarios === 1 ? "usuario activo con esta plantilla" : "usuarios activos con esta plantilla"}
            </Insignia>
          </div>
      </EncabezadoPagina>
      <section className="tarjeta">
        <FormularioPlantilla
          key={`${p.id}-${p.permisos.join(",")}-${p.nombre}`}
          plantilla={p}
          alCancelar={() => router.push("/sistema/administracion/plantillas")}
          alGuardar={(r) => {
            setPlantilla(r);
            avisos.mostrar({ tipo: "exito", mensaje: "Plantilla guardada." });
          }}
        />
      </section>
      <ModalConfirmacion
        abierto={confirmar}
        titulo={p.activo ? "¿Desactivar esta plantilla?" : "¿Reactivar esta plantilla?"}
        textoConfirmar={p.activo ? "Desactivar" : "Reactivar"}
        peligro={p.activo}
        alConfirmar={async () => {
          const r = await api.patch<Plantilla>(`/plantillas/${p.id}/estado`, { activo: !p.activo });
          setPlantilla(r);
          setConfirmar(false);
          avisos.mostrar({ tipo: "exito", mensaje: r.activo ? "Plantilla reactivada." : "Plantilla desactivada." });
        }}
        alCancelar={() => setConfirmar(false)}
      >
        {p.activo
          ? "Ya no se ofrecerá al crear usuarios. Los usuarios que la usaron conservan sus permisos."
          : "Se volverá a ofrecer al crear usuarios."}
      </ModalConfirmacion>
    </>
  );
}
