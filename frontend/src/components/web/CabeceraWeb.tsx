"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

export type EnlaceSeccion = { href: string; texto: string };

/**
 * Cabecera fija de la web: transparente sobre el hero y translúcida con desenfoque al bajar.
 * En el celular, el menú ocupa toda la pantalla (Escape o un enlace lo cierran).
 */
export function CabeceraWeb({ secciones, whatsapp, solida = false }: { secciones: EnlaceSeccion[]; whatsapp: string | null; solida?: boolean }) {
  const [desplazada, setDesplazada] = useState(solida);
  const [abierto, setAbierto] = useState(false);

  useEffect(() => {
    const revisar = () => setDesplazada(solida || window.scrollY > 24);
    revisar();
    window.addEventListener("scroll", revisar, { passive: true });
    return () => window.removeEventListener("scroll", revisar);
  }, [solida]);

  useEffect(() => {
    if (!abierto) return;
    document.body.style.overflow = "hidden";
    const alTeclear = (e: KeyboardEvent) => e.key === "Escape" && setAbierto(false);
    window.addEventListener("keydown", alTeclear);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", alTeclear);
    };
  }, [abierto]);

  return (
    <header className={`w-cabecera${desplazada ? " w-cabecera-desplazada" : ""}${abierto ? " w-cabecera-abierta" : ""}`}>
      <div className="w-contenedor w-cabecera-fila">
        <Link href="/" className="w-marca" aria-label="NALUX, inicio" onClick={() => setAbierto(false)}>
          <span className="w-marca-nombre">NALUX</span>
          <span className="w-marca-sub">Óptica</span>
        </Link>

        <nav className="w-nav" aria-label="Secciones">
          {secciones.map((s) => (
            <a key={s.href} href={s.href}>
              {s.texto}
            </a>
          ))}
        </nav>

        <div className="w-cabecera-acciones">
          {whatsapp && (
            <a href={whatsapp} className="w-boton w-boton-claro w-solo-escritorio" target="_blank" rel="noopener noreferrer">
              Agendar
            </a>
          )}
          <button
            type="button"
            className="w-menu-boton"
            aria-expanded={abierto}
            aria-controls="w-menu-celular"
            aria-label={abierto ? "Cerrar menú" : "Abrir menú"}
            onClick={() => setAbierto((a) => !a)}
          >
            <span />
            <span />
          </button>
        </div>
      </div>

      <div id="w-menu-celular" className="w-menu-celular" hidden={!abierto}>
        <nav aria-label="Secciones">
          {secciones.map((s, i) => (
            <a key={s.href} href={s.href} onClick={() => setAbierto(false)} style={{ transitionDelay: `${60 + i * 40}ms` }}>
              {s.texto}
            </a>
          ))}
        </nav>
        <div className="w-menu-pie">
          {whatsapp && (
            <a href={whatsapp} className="w-boton w-boton-dorado" target="_blank" rel="noopener noreferrer">
              Agendar por WhatsApp
            </a>
          )}
          <Link href="/login" className="w-enlace-sutil">
            Ingresar al sistema
          </Link>
        </div>
      </div>
    </header>
  );
}
