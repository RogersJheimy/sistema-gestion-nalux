"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** Pestañas del módulo Ventas y órdenes (las dos exigen ventas.ver). */
export function NavVentas() {
  const ruta = usePathname();
  const secciones = [
    { href: "/sistema/ventas-ordenes", titulo: "Ventas", actual: ruta === "/sistema/ventas-ordenes" },
    { href: "/sistema/ventas-ordenes/ordenes", titulo: "Órdenes de trabajo", actual: ruta.startsWith("/sistema/ventas-ordenes/ordenes") },
  ];
  return (
    <nav className="pestanas no-imprimir" aria-label="Secciones de ventas">
      {secciones.map((s) => (
        <Link key={s.href} href={s.href} className="pestana pestana-enlace" aria-current={s.actual ? "page" : undefined}>
          {s.titulo}
        </Link>
      ))}
    </nav>
  );
}
