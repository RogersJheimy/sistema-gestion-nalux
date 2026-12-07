"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSesion } from "@/components/sistema/SesionProvider";

type Seccion = { href: string; titulo: string; permisos: string[]; exacta?: boolean };

const SECCIONES: Seccion[] = [
  { href: "/sistema/inventario", titulo: "Productos", permisos: ["inventario.ver"], exacta: true },
  { href: "/sistema/inventario/movimientos", titulo: "Movimientos", permisos: ["inventario.ver"] },
  { href: "/sistema/inventario/catalogos", titulo: "Catálogos", permisos: ["inventario.ver"] },
  { href: "/sistema/inventario/carga", titulo: "Carga masiva", permisos: ["inventario.carga_masiva"] },
  { href: "/sistema/inventario/etiquetas", titulo: "Etiquetas", permisos: ["inventario.ver"] },
];

/** Secciones del módulo de inventario (solo las que el usuario puede abrir). */
export function NavInventario() {
  const ruta = usePathname();
  const { puede } = useSesion();
  const visibles = SECCIONES.filter((s) => puede(...s.permisos));
  if (visibles.length < 2) return null;
  return (
    <nav className="pestanas no-imprimir" aria-label="Secciones de inventario">
      {visibles.map((s) => {
        const actual = s.exacta ? ruta === s.href || ruta.startsWith("/sistema/inventario/productos") : ruta.startsWith(s.href);
        return (
          <Link key={s.href} href={s.href} className="pestana pestana-enlace" aria-current={actual ? "page" : undefined}>
            {s.titulo}
          </Link>
        );
      })}
    </nav>
  );
}
