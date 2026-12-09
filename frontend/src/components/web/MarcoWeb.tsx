import Link from "next/link";
import type { ReactNode } from "react";
import { enlaceWhatsapp, type SitioWeb } from "@/lib/web";
import { CabeceraWeb } from "./CabeceraWeb";
import { Marcador } from "./Marcador";

export const SECCIONES = [
  { href: "/#servicios", texto: "Servicios" },
  { href: "/#catalogo", texto: "Catálogo" },
  { href: "/#promociones", texto: "Promociones" },
  { href: "/#nosotros", texto: "Nosotros" },
  { href: "/#ubicacion", texto: "Ubicación" },
];

/** Cabecera, pie y botón flotante de WhatsApp, comunes a todas las páginas de la web. */
export function MarcoWeb({ sitio, children, mensajeWhatsapp, cabeceraSolida = false }: {
  sitio: SitioWeb | null;
  children: ReactNode;
  mensajeWhatsapp?: string;
  cabeceraSolida?: boolean;
}) {
  const contenido = sitio?.contenido;
  const whatsapp = enlaceWhatsapp(contenido?.contacto.whatsapp, mensajeWhatsapp ?? contenido?.contacto.mensajeWhatsapp);
  const secciones = sitio?.promociones.length ? SECCIONES : SECCIONES.filter((s) => s.href !== "/#promociones");
  return (
    <div className="w-pagina">
      <a href="#contenido" className="w-saltar">
        Ir al contenido
      </a>
      <CabeceraWeb secciones={secciones} whatsapp={whatsapp} solida={cabeceraSolida} />
      <main id="contenido">{children}</main>
      <PieWeb sitio={sitio} whatsapp={whatsapp} secciones={secciones} />
      {whatsapp && (
        <a href={whatsapp} className="w-whatsapp-flotante" target="_blank" rel="noopener noreferrer" aria-label="Escribir por WhatsApp">
          <IconoWhatsapp />
        </a>
      )}
    </div>
  );
}

function PieWeb({ sitio, whatsapp, secciones }: { sitio: SitioWeb | null; whatsapp: string | null; secciones: typeof SECCIONES }) {
  const c = sitio?.contenido;
  const redes = [
    { nombre: "Facebook", url: c?.redes.facebook },
    { nombre: "Instagram", url: c?.redes.instagram },
    { nombre: "TikTok", url: c?.redes.tiktok },
  ].filter((r): r is { nombre: string; url: string } => !!r.url);
  return (
    <footer className="w-pie">
      <div className="w-contenedor">
        <div className="w-pie-rejilla">
          <div className="w-pie-marca">
            <span className="w-marca-nombre">NALUX</span>
            <span className="w-marca-sub">Óptica</span>
            <p>{sitio?.nombre || <Marcador valor={null} texto="Nombre de la óptica" />}</p>
          </div>
          <nav aria-label="Secciones del pie">
            <h2 className="w-pie-titulo">Explorar</h2>
            <ul>
              {secciones.map((s) => (
                <li key={s.href}>
                  <a href={s.href}>{s.texto}</a>
                </li>
              ))}
            </ul>
          </nav>
          <div>
            <h2 className="w-pie-titulo">Contacto</h2>
            <ul>
              <li>
                <Marcador valor={c?.contacto.direccion} texto="Dirección" />
              </li>
              {c?.contacto.telefono && (
                <li>
                  <a href={`tel:${c.contacto.telefono.replace(/[^\d+]/g, "")}`}>{c.contacto.telefono}</a>
                </li>
              )}
              {c?.contacto.correo && (
                <li>
                  <a href={`mailto:${c.contacto.correo}`}>{c.contacto.correo}</a>
                </li>
              )}
              {whatsapp && (
                <li>
                  <a href={whatsapp} target="_blank" rel="noopener noreferrer">
                    WhatsApp
                  </a>
                </li>
              )}
            </ul>
          </div>
          <div>
            <h2 className="w-pie-titulo">Horarios</h2>
            <ul>
              {c?.horarios.length ? (
                c.horarios.map((h, i) => (
                  <li key={i}>
                    {h.dias} · {h.horas}
                  </li>
                ))
              ) : (
                <li>
                  <Marcador valor={null} texto="Horario de atención" />
                </li>
              )}
            </ul>
            {redes.length > 0 && (
              <ul className="w-redes">
                {redes.map((r) => (
                  <li key={r.nombre}>
                    <a href={r.url} target="_blank" rel="noopener noreferrer">
                      {r.nombre}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        <div className="w-pie-base">
          <span>
            © {new Date().getFullYear()} {sitio?.nombre || "NALUX"}
          </span>
          <Link href="/login">Ingresar al sistema</Link>
        </div>
      </div>
    </footer>
  );
}

function IconoWhatsapp() {
  return (
    <svg viewBox="0 0 32 32" width="28" height="28" aria-hidden="true" fill="currentColor">
      <path d="M16 3a13 13 0 0 0-11.2 19.6L3 29l6.6-1.7A13 13 0 1 0 16 3zm0 23.7a10.7 10.7 0 0 1-5.5-1.5l-.4-.2-3.9 1 1-3.8-.2-.4A10.7 10.7 0 1 1 16 26.7zm5.9-8c-.3-.2-1.9-.9-2.2-1s-.5-.2-.7.2-.8 1-1 1.2-.4.2-.7 0a8.8 8.8 0 0 1-4.4-3.8c-.3-.6.3-.5 1-1.7a.6.6 0 0 0 0-.6l-1-2.4c-.3-.6-.5-.5-.7-.5h-.6a1.2 1.2 0 0 0-.9.4 3.7 3.7 0 0 0-1.1 2.7 6.5 6.5 0 0 0 1.3 3.4 14.7 14.7 0 0 0 5.7 5c2.1.9 2.9 1 4 .8a3.4 3.4 0 0 0 2.2-1.6 2.8 2.8 0 0 0 .2-1.6c-.1-.2-.4-.3-.7-.5z" />
    </svg>
  );
}
