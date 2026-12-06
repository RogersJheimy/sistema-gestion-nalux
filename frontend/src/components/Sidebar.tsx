"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icono, type NombreIcono } from "@/components/Iconos";
import { useSesion } from "@/components/sistema/SesionProvider";
import { MODULOS } from "@/lib/modulos";

type Props = { abiertoEnMovil: boolean; alCerrar: () => void };

/**
 * Menú lateral negro y dorado.
 * - Muestra solo los módulos permitidos (al menos uno de sus permisos).
 * - Escritorio: se reduce a iconos (preferencia del usuario, html[data-menu="reducido"]).
 * - Celular (< 768 px): panel deslizante que se abre con el botón ☰ de la barra superior.
 */
export function Sidebar({ abiertoEnMovil, alCerrar }: Props) {
  const ruta = usePathname();
  const { puede, menuReducido, alternarMenu } = useSesion();

  const enlaces: { href: string; nombre: string; icono: NombreIcono }[] = [
    { href: "/sistema", nombre: "Inicio", icono: "inicio" },
    ...MODULOS.filter((m) => puede(...m.permisos)).map((m) => ({ href: `/sistema/${m.slug}`, nombre: m.nombre, icono: m.icono })),
  ];

  return (
    <nav id="menu-lateral" className={`sidebar${abiertoEnMovil ? " abierto" : ""}`} aria-label="Módulos del sistema">
      <div className="sidebar-cabecera">
        <Link href="/sistema" className="sidebar-logo" aria-label="NALUX, ir al inicio">
          <Image src="/eye.webp" alt="" width={120} height={48} priority className="sidebar-ojo" />
          <span className="marca sidebar-marca">NALUX</span>
        </Link>
        <button type="button" className="boton-icono sidebar-cerrar" onClick={alCerrar} aria-label="Cerrar menú">
          <Icono nombre="cerrar" />
        </button>
      </div>

      <div className="sidebar-enlaces">
        {enlaces.map((e) => {
          const activo = e.href === "/sistema" ? ruta === "/sistema" : ruta === e.href || ruta.startsWith(`${e.href}/`);
          return (
            <Link
              key={e.href}
              href={e.href}
              className={`item${activo ? " activo" : ""}`}
              aria-current={activo ? "page" : undefined}
              title={menuReducido ? e.nombre : undefined}
              onClick={alCerrar}
            >
              <Icono nombre={e.icono} />
              <span className="item-texto">{e.nombre}</span>
            </Link>
          );
        })}
      </div>

      <button
        type="button"
        className="item sidebar-reducir"
        onClick={alternarMenu}
        aria-pressed={menuReducido}
        title={menuReducido ? "Ampliar menú" : undefined}
      >
        <Icono nombre={menuReducido ? "ampliar" : "reducir"} />
        <span className="item-texto">{menuReducido ? "Ampliar menú" : "Reducir menú"}</span>
      </button>
    </nav>
  );
}
