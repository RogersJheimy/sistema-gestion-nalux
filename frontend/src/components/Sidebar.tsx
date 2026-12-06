"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { MODULOS } from "@/lib/modulos";

export function Sidebar() {
  const ruta = usePathname();
  const enlaces = [{ href: "/sistema", nombre: "Inicio" }].concat(
    MODULOS.map((m) => ({ href: `/sistema/${m.slug}`, nombre: m.nombre })),
  );

  return (
    <nav className="sidebar" aria-label="Módulos del sistema">
      <Link href="/sistema" className="sidebar-logo">
        <Image src="/eye.webp" alt="" width={120} height={48} priority />
        <span className="marca">NALUX</span>
      </Link>
      {enlaces.map((e) => {
        const activo = e.href === "/sistema" ? ruta === "/sistema" : ruta.startsWith(e.href);
        return (
          <Link
            key={e.href}
            href={e.href}
            className={`item${activo ? " activo" : ""}`}
            aria-current={activo ? "page" : undefined}
          >
            {e.nombre}
          </Link>
        );
      })}
    </nav>
  );
}
