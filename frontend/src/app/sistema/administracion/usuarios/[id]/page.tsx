"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { FormularioUsuario } from "@/components/administracion/FormularioUsuario";
import { SinAcceso } from "@/components/sistema/SinAcceso";
import { useSesion } from "@/components/sistema/SesionProvider";
import { useAvisos } from "@/components/ui/Avisos";
import { EstadoCarga, EstadoError, EstadoVacio } from "@/components/ui/Estados";
import { Insignia } from "@/components/ui/Insignia";
import { ModalConfirmacion } from "@/components/ui/ModalConfirmacion";
import { api, ErrorApi, mensajeDeError } from "@/lib/api";
import { fechaHora, type UsuarioFicha } from "@/lib/administracion";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";

/**
 * Ficha y edición de un usuario (usuarios.administrar): datos, sucursales y casillas,
 * restablecer contraseña (cierra sus sesiones) y desactivar o reactivar (nunca se borra).
 */
export default function UsuarioPage() {
  const { id } = useParams<{ id: string }>();
  const { sesion, puede, recargarSesion } = useSesion();
  const router = useRouter();
  const avisos = useAvisos();
  const permitido = puede("usuarios.administrar");
  const [usuario, setUsuario] = useState<UsuarioFicha | null>(null);
  const [error, setError] = useState<{ estado: number; mensaje: string } | null>(null);
  const [reintento, setReintento] = useState(0);
  const [modal, setModal] = useState<"estado" | "contrasena" | null>(null);
  const [nuevaContrasena, setNuevaContrasena] = useState("");
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!permitido) return;
    setError(null);
    api
      .get<UsuarioFicha>(`/usuarios/${id}`)
      .then(setUsuario)
      .catch((e) => setError({ estado: e instanceof ErrorApi ? e.estado : 0, mensaje: mensajeDeError(e) }));
  }, [id, permitido, reintento]);

  if (!permitido) return <SinAcceso seccion="Usuarios" />;

  const volver = (
    <Link href="/sistema/administracion/usuarios" className="enlace-volver">
      ← Usuarios
    </Link>
  );
  if (error) {
    return (
      <>
        {volver}
        <div className="tarjeta">
          {error.estado === 404 ? (
            <EstadoVacio icono="buscar" titulo="Usuario no encontrado" descripcion="No existe o no pertenece a tu óptica." />
          ) : (
            <EstadoError mensaje={error.mensaje} alReintentar={() => setReintento((n) => n + 1)} />
          )}
        </div>
      </>
    );
  }
  if (!usuario) return <EstadoCarga />;

  const u = usuario;
  const esUnoMismo = u.id === sesion.usuario.id;
  // Un administrador general solo lo modifica otro administrador general (D1).
  const puedeModificar = sesion.usuario.esAdministradorGeneral || !u.es_administrador_general;

  async function cambiarEstado() {
    const r = await api.patch<UsuarioFicha>(`/usuarios/${u.id}/estado`, { activo: !u.activo });
    setUsuario(r);
    setModal(null);
    avisos.mostrar({ tipo: "exito", mensaje: r.activo ? "Usuario reactivado." : "Usuario desactivado. Sus sesiones abiertas se cerraron." });
  }

  async function restablecer() {
    if (nuevaContrasena.length < 8) throw new ErrorApi(400, "La contraseña debe tener al menos 8 caracteres");
    const r = await api.post<{ sesionesCerradas: number }>(`/usuarios/${u.id}/contrasena`, { contrasena: nuevaContrasena });
    setModal(null);
    setNuevaContrasena("");
    avisos.mostrar({
      tipo: "exito",
      mensaje: `Contraseña restablecida.${r.sesionesCerradas ? ` Se cerraron ${r.sesionesCerradas} ${r.sesionesCerradas === 1 ? "sesión abierta" : "sesiones abiertas"}.` : ""}`,
    });
  }

  return (
    <>
      <EncabezadoPagina
        titulo={u.nombre_completo}
        migas={[{ texto: "Inicio", href: "/sistema" }, { texto: "Administración", href: "/sistema/administracion" }, { texto: u.nombre_completo }]}
        acciones={<>{puedeModificar && (
          <div className="botones-fila">
            <button type="button" className="btn btn-borde" onClick={() => setModal("contrasena")}>
              Restablecer contraseña
            </button>
            {!esUnoMismo && (
              <button type="button" className={`btn ${u.activo ? "btn-peligro" : "btn-borde-dorado"}`} onClick={() => setModal("estado")}>
                {u.activo ? "Desactivar" : "Reactivar"}
              </button>
            )}
            {puede("auditoria.ver") && (
              <Link className="btn btn-borde" href={`/sistema/administracion/auditoria?entidadId=${u.id}`}>
                Ver historial
              </Link>
            )}
          </div>
        )}</>}
      >
        {volver}
          
          <div className="ficha-insignias">
            <Insignia tono={u.activo ? "exito" : "neutro"}>{u.activo ? "Activo" : "Inactivo"}</Insignia>
            {u.es_administrador_general && <Insignia tono="dorado">Administrador general</Insignia>}
            {esUnoMismo && <Insignia tono="info">Eres tú</Insignia>}
          </div>
          <p className="texto-suave" style={{ margin: "8px 0 0", fontSize: 14 }}>
            Último ingreso: {fechaHora(u.ultimo_ingreso_en)} · Creado: {fechaHora(u.creado_en)}
            {u.creado_por ? ` por ${u.creado_por}` : ""}
          </p>
      </EncabezadoPagina>

      <section className="tarjeta">
        {puedeModificar ? (
          <FormularioUsuario
            key={version}
            usuario={u}
            alCancelar={() => router.push("/sistema/administracion/usuarios")}
            alGuardar={(r) => {
              setUsuario(r);
              setVersion((n) => n + 1);
              avisos.mostrar({ tipo: "exito", mensaje: "Cambios guardados." });
              if (esUnoMismo) recargarSesion();
            }}
          />
        ) : (
          <EstadoVacio icono="candado" titulo="Solo un administrador general puede modificar a otro administrador general" />
        )}
      </section>

      <ModalConfirmacion
        abierto={modal === "estado"}
        titulo={u.activo ? "¿Desactivar este usuario?" : "¿Reactivar este usuario?"}
        textoConfirmar={u.activo ? "Desactivar" : "Reactivar"}
        peligro={u.activo}
        alConfirmar={cambiarEstado}
        alCancelar={() => setModal(null)}
      >
        {u.activo
          ? `${u.nombre_completo} no podrá ingresar y sus sesiones abiertas se cerrarán. No se borra nada: su historial queda guardado.`
          : `${u.nombre_completo} podrá volver a ingresar con su contraseña.`}
      </ModalConfirmacion>

      <ModalConfirmacion
        abierto={modal === "contrasena"}
        titulo="Restablecer contraseña"
        textoConfirmar="Restablecer"
        alConfirmar={restablecer}
        alCancelar={() => {
          setModal(null);
          setNuevaContrasena("");
        }}
      >
        <p className="mt-0">
          Escribe la nueva contraseña de {u.nombre_completo} (al menos 8 caracteres) y entrégasela en privado.
          {esUnoMismo ? " Se cerrarán tus otras sesiones abiertas." : " Se cerrarán sus sesiones abiertas."}
        </p>
        <label className="campo">
          <span>Nueva contraseña</span>
          <input type="password" value={nuevaContrasena} onChange={(e) => setNuevaContrasena(e.target.value)} maxLength={128} autoComplete="new-password" />
        </label>
      </ModalConfirmacion>
    </>
  );
}
