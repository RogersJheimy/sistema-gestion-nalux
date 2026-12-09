import type { ReactNode } from "react";

/**
 * Ilustraciones lineales para los estados vacíos (trazo fino, dorado de acento).
 * Decorativas: el texto del estado dice lo que pasa.
 */
export type NombreIlustracion = "lentes" | "buscar" | "carpeta" | "grafico" | "candado";

const DIBUJOS: Record<NombreIlustracion, ReactNode> = {
  lentes: (
    <>
      <circle cx="38" cy="52" r="18" />
      <circle cx="82" cy="52" r="18" />
      <path d="M56 50c2-3 6-3 8 0M20 50L8 40M100 50l12-10" />
      <path className="ilustracion-acento" d="M30 44a10 10 0 0 1 10-4M74 44a10 10 0 0 1 10-4" />
    </>
  ),
  buscar: (
    <>
      <circle cx="54" cy="46" r="24" />
      <path d="M72 64l22 22" />
      <path className="ilustracion-acento" d="M42 40a14 14 0 0 1 14-8" />
    </>
  ),
  carpeta: (
    <>
      <path d="M14 34h30l8 8h54v44H14z" />
      <path d="M14 50h92" />
      <path className="ilustracion-acento" d="M48 68h24" />
    </>
  ),
  grafico: (
    <>
      <path d="M16 86h88" />
      <path d="M26 86V62M46 86V48M66 86V56M86 86V36" />
      <path className="ilustracion-acento" d="M22 54l22-16 20 10 26-22" />
    </>
  ),
  candado: (
    <>
      <rect x="34" y="46" width="52" height="40" rx="6" />
      <path d="M44 46V34a16 16 0 0 1 32 0v12" />
      <path className="ilustracion-acento" d="M60 62v10" />
    </>
  ),
};

export function Ilustracion({ nombre }: { nombre: NombreIlustracion }) {
  return (
    <svg className="ilustracion" viewBox="0 0 120 100" width="120" height="100" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {DIBUJOS[nombre]}
    </svg>
  );
}
