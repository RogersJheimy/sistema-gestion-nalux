import Link from "next/link";
import { EstadoVacio } from "@/components/ui/Estados";

/** Se muestra cuando el usuario entra (por URL) a una sección que no tiene permitida. */
export function SinAcceso({ seccion }: { seccion?: string }) {
  return (
    <div className="tarjeta">
      <EstadoVacio
        icono="candado"
        titulo="Sin acceso"
        descripcion={`No tienes permiso para entrar a ${seccion ? `«${seccion}»` : "esta sección"}. Si lo necesitas, pídeselo a la administración de la óptica.`}
        accion={
          <Link href="/sistema" className="btn btn-principal">
            Volver al inicio
          </Link>
        }
      />
    </div>
  );
}
