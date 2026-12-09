"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { PESTANAS_WEB } from "@/lib/web-admin";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";

/** Encabezado y pestañas del módulo Web y catálogo (todas exigen web.administrar). */
export function NavWeb({ subtitulo }: { subtitulo: string }) {
  const ruta = usePathname();
  return (
    <>
      <EncabezadoPagina
        titulo="Web y catálogo"
        editorial
        migas={[{ texto: "Inicio", href: "/sistema" }, { texto: "Web y catálogo" }]}
        descripcion={<>{subtitulo}</>}
        acciones={<><a href="/" target="_blank" rel="noopener noreferrer" className="btn btn-borde">
          Ver la web
        </a></>}
      />
      <nav className="pestanas" aria-label="Secciones de la web">
        {PESTANAS_WEB.map((p) => (
          <Link key={p.href} href={p.href} className="pestana pestana-enlace" aria-current={ruta === p.href ? "page" : undefined}>
            {p.texto}
          </Link>
        ))}
      </nav>
    </>
  );
}
