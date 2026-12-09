"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { PESTANAS_WEB } from "@/lib/web-admin";

/** Encabezado y pestañas del módulo Web y catálogo (todas exigen web.administrar). */
export function NavWeb({ subtitulo }: { subtitulo: string }) {
  const ruta = usePathname();
  return (
    <>
      <div className="pagina-encabezado">
        <div>
          <h1>Web y catálogo</h1>
          <p className="texto-suave subtitulo-pagina">{subtitulo}</p>
        </div>
        <a href="/" target="_blank" rel="noopener noreferrer" className="btn btn-borde">
          Ver la web
        </a>
      </div>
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
