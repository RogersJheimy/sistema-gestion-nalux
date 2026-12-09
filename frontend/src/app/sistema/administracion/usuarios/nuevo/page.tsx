"use client";

import { useRouter } from "next/navigation";
import { FormularioUsuario } from "@/components/administracion/FormularioUsuario";
import { SinAcceso } from "@/components/sistema/SinAcceso";
import { useSesion } from "@/components/sistema/SesionProvider";
import { useAvisos } from "@/components/ui/Avisos";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";

/** Crear usuario (usuarios.administrar): datos, contraseña inicial, sucursales, plantilla y casillas. */
export default function NuevoUsuarioPage() {
  const { puede } = useSesion();
  const router = useRouter();
  const avisos = useAvisos();
  if (!puede("usuarios.administrar")) return <SinAcceso seccion="Nuevo usuario" />;

  return (
    <>
      <EncabezadoPagina
        titulo="Nuevo usuario"
        migas={[{ texto: "Inicio", href: "/sistema" }, { texto: "Administración", href: "/sistema/administracion" }, { texto: "Usuarios", href: "/sistema/administracion/usuarios" }, { texto: "Nuevo usuario" }]}
      />
      <section className="tarjeta">
        <FormularioUsuario
          alCancelar={() => router.push("/sistema/administracion/usuarios")}
          alGuardar={(u) => {
            avisos.mostrar({ tipo: "exito", mensaje: `Usuario ${u.nombre_completo} creado.` });
            router.push(`/sistema/administracion/usuarios/${u.id}`);
          }}
        />
      </section>
    </>
  );
}
