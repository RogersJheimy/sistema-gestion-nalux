"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { FormularioSucursal } from "@/components/administracion/FormularioSucursal";
import { SinAcceso } from "@/components/sistema/SinAcceso";
import { useSesion } from "@/components/sistema/SesionProvider";
import { useAvisos } from "@/components/ui/Avisos";
import { EstadoCarga, EstadoError, EstadoVacio } from "@/components/ui/Estados";
import { Insignia } from "@/components/ui/Insignia";
import { ModalConfirmacion } from "@/components/ui/ModalConfirmacion";
import { api, ErrorApi, mensajeDeError } from "@/lib/api";
import { estadoSucursal, NOMBRE_TIPO_SUCURSAL, type Sucursal } from "@/lib/administracion";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";

/** Editar una sucursal o campaña, o desactivarla (no se borra: tiene pacientes, usuarios e historial). */
export default function SucursalPage() {
  const { id } = useParams<{ id: string }>();
  const { puede, recargarSesion } = useSesion();
  const router = useRouter();
  const avisos = useAvisos();
  const permitido = puede("sucursales.administrar");
  const [sucursal, setSucursal] = useState<Sucursal | null>(null);
  const [error, setError] = useState<{ estado: number; mensaje: string } | null>(null);
  const [reintento, setReintento] = useState(0);
  const [confirmar, setConfirmar] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!permitido) return;
    setError(null);
    api
      .get<Sucursal>(`/sucursales/${id}`)
      .then(setSucursal)
      .catch((e) => setError({ estado: e instanceof ErrorApi ? e.estado : 0, mensaje: mensajeDeError(e) }));
  }, [id, permitido, reintento]);

  if (!permitido) return <SinAcceso seccion="Sucursales y campañas" />;
  const volver = (
    <Link href="/sistema/administracion/sucursales" className="enlace-volver">
      ← Sucursales y campañas
    </Link>
  );
  if (error)
    return (
      <>
        {volver}
        <div className="tarjeta">
          {error.estado === 404 ? (
            <EstadoVacio icono="buscar" titulo="Sucursal no encontrada" descripcion="No existe o no pertenece a tu óptica." />
          ) : (
            <EstadoError mensaje={error.mensaje} alReintentar={() => setReintento((n) => n + 1)} />
          )}
        </div>
      </>
    );
  if (!sucursal) return <EstadoCarga />;
  const s = sucursal;
  const estado = estadoSucursal(s);

  return (
    <>
      <EncabezadoPagina
        titulo={s.nombre}
        migas={[{ texto: "Inicio", href: "/sistema" }, { texto: "Administración", href: "/sistema/administracion" }, { texto: s.nombre }]}
        acciones={<><button type="button" className={`btn ${s.activo ? "btn-peligro" : "btn-borde-dorado"}`} onClick={() => setConfirmar(true)}>
          {s.activo ? "Desactivar" : "Reactivar"}
        </button></>}
      >
        {volver}
          
          <div className="ficha-insignias">
            <Insignia tono={s.tipo === "campana" ? "info" : "dorado"}>{NOMBRE_TIPO_SUCURSAL[s.tipo]}</Insignia>
            <Insignia tono={estado.tono}>{estado.texto}</Insignia>
          </div>
      </EncabezadoPagina>
      <section className="tarjeta">
        <FormularioSucursal
          key={version}
          sucursal={s}
          alCancelar={() => router.push("/sistema/administracion/sucursales")}
          alGuardar={(r) => {
            setSucursal(r);
            setVersion((n) => n + 1);
            recargarSesion();
            avisos.mostrar({ tipo: "exito", mensaje: "Cambios guardados." });
          }}
        />
      </section>
      <ModalConfirmacion
        abierto={confirmar}
        titulo={s.activo ? `¿Desactivar ${s.nombre}?` : `¿Reactivar ${s.nombre}?`}
        textoConfirmar={s.activo ? "Desactivar" : "Reactivar"}
        peligro={s.activo}
        alConfirmar={async () => {
          const r = await api.patch<Sucursal>(`/sucursales/${s.id}/estado`, { activo: !s.activo });
          setSucursal(r);
          setConfirmar(false);
          recargarSesion();
          avisos.mostrar({ tipo: "exito", mensaje: r.activo ? "Reactivada." : "Desactivada." });
        }}
        alCancelar={() => setConfirmar(false)}
      >
        {s.activo
          ? `Ya no se podrá elegir para trabajar ni asignar a usuarios.${s.cantidad_usuarios ? ` Hoy la tienen asignada ${s.cantidad_usuarios} ${s.cantidad_usuarios === 1 ? "usuario activo" : "usuarios activos"}.` : ""} Sus pacientes e historial se conservan.`
          : "Se podrá volver a elegir y asignar."}
      </ModalConfirmacion>
    </>
  );
}
