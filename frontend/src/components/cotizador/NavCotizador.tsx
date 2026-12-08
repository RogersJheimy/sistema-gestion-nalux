"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSesion } from "@/components/sistema/SesionProvider";
import { PERMISO_ADMINISTRAR, PERMISO_USAR } from "@/lib/cotizador";

type Seccion = { href: string; titulo: string; permisos: string[]; exacta?: boolean };

const SECCIONES: Seccion[] = [
  { href: "/sistema/cotizador", titulo: "Cotizar", permisos: [PERMISO_USAR], exacta: true },
  { href: "/sistema/cotizador/materiales", titulo: "Materiales y precios", permisos: [PERMISO_USAR, PERMISO_ADMINISTRAR] },
  { href: "/sistema/cotizador/clasificaciones", titulo: "Clasificaciones", permisos: [PERMISO_ADMINISTRAR] },
  { href: "/sistema/cotizador/carga", titulo: "Carga masiva", permisos: [PERMISO_ADMINISTRAR] },
];

/** Secciones del cotizador (solo las que el usuario puede abrir). */
export function NavCotizador() {
  const ruta = usePathname();
  const { puede } = useSesion();
  const visibles = SECCIONES.filter((s) => puede(...s.permisos));
  if (visibles.length < 2) return null;
  return (
    <nav className="pestanas no-imprimir" aria-label="Secciones del cotizador">
      {visibles.map((s) => {
        const actual = s.exacta ? ruta === s.href : ruta.startsWith(s.href);
        return (
          <Link key={s.href} href={s.href} className="pestana pestana-enlace" aria-current={actual ? "page" : undefined}>
            {s.titulo}
          </Link>
        );
      })}
    </nav>
  );
}
