"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormularioUsuario } from "@/components/administracion/FormularioUsuario";
import { SinAcceso } from "@/components/sistema/SinAcceso";
import { useSesion } from "@/components/sistema/SesionProvider";
import { useAvisos } from "@/components/ui/Avisos";

/** Crear usuario (usuarios.administrar): datos, contraseña inicial, sucursales, plantilla y casillas. */
export default function NuevoUsuarioPage() {
  const { puede } = useSesion();
  const router = useRouter();
  const avisos = useAvisos();
  if (!puede("usuarios.administrar")) return <SinAcceso seccion="Nuevo usuario" />;

  return (
    <>
      <div className="pagina-encabezado">
        <div>
          <Link href="/sistema/administracion/usuarios" className="enlace-volver">
            ← Usuarios
          </Link>
          <h1>Nuevo usuario</h1>
        </div>
      </div>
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
