import type { IconoServicio as Icono } from "@/lib/web";

/** Íconos lineales finos de los servicios (trazo de 1.2, sin relleno). */
const TRAZOS: Record<Icono, React.ReactNode> = {
  ojo: (
    <>
      <path d="M3 24c6-9 13-14 21-14s15 5 21 14c-6 9-13 14-21 14S9 33 3 24z" />
      <circle cx="24" cy="24" r="7" />
      <circle cx="24" cy="24" r="2" />
    </>
  ),
  lentes: (
    <>
      <circle cx="13" cy="27" r="8" />
      <circle cx="35" cy="27" r="8" />
      <path d="M21 26c2-2 4-2 6 0M5 25 3 17M43 25l2-8" />
    </>
  ),
  lentes_contacto: (
    <>
      <path d="M8 30c0-9 7-16 16-16s16 7 16 16" />
      <path d="M8 30c5 3 10 4 16 4s11-1 16-4" />
      <path d="M17 22c2-2 4-3 7-3" />
    </>
  ),
  montura: (
    <>
      <path d="M4 20h16v8a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6zM28 20h16v8a6 6 0 0 1-6 6h-4a6 6 0 0 1-6-6z" />
      <path d="M20 22c3-2 5-2 8 0" />
    </>
  ),
  nino: (
    <>
      <circle cx="24" cy="16" r="7" />
      <path d="M12 42c0-8 5-13 12-13s12 5 12 13" />
      <path d="M20 16h0M28 16h0" />
    </>
  ),
  herramienta: (
    <>
      <path d="M30 6a9 9 0 0 0-8 12L7 33a4 4 0 0 0 6 6l15-15a9 9 0 0 0 12-8l-6 2-4-4z" />
    </>
  ),
  sol: (
    <>
      <circle cx="24" cy="24" r="8" />
      <path d="M24 6v5M24 37v5M6 24h5M37 24h5M11 11l3.5 3.5M33.5 33.5 37 37M11 37l3.5-3.5M33.5 14.5 37 11" />
    </>
  ),
  calendario: (
    <>
      <rect x="7" y="10" width="34" height="31" rx="2" />
      <path d="M7 19h34M16 6v8M32 6v8M15 27h4M22 27h4M29 27h4M15 33h4M22 33h4" />
    </>
  ),
};

export function IconoServicio({ icono }: { icono: Icono }) {
  return (
    <svg viewBox="0 0 48 48" width="44" height="44" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {TRAZOS[icono] ?? TRAZOS.ojo}
    </svg>
  );
}
