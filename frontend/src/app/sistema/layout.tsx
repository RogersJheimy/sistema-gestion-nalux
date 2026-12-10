import { EstructuraSistema } from "@/components/sistema/EstructuraSistema";
import { SesionProvider } from "@/components/sistema/SesionProvider";
import { AvisosProvider } from "@/components/ui/Avisos";
import { EtiquetasTablas } from "@/components/ui/EtiquetasTablas";
import { SCRIPT_PREFERENCIAS } from "@/lib/preferencias";
import { headers } from "next/headers";
import "../sistema.css";

/**
 * Estructura del panel administrativo.
 * middleware.ts exige la cookie de sesión; SesionProvider la valida con la API (401 → /login).
 * El script aplica el tema y el menú reducido guardados en este navegador ANTES de pintar,
 * para que no parpadee; SesionProvider los corrige con usuarios.preferencias.
 * En producción lleva el nonce de la CSP (middleware.ts): sin él, el navegador no lo ejecuta.
 */
export default async function SistemaLayout({ children }: { children: React.ReactNode }) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <div className="sistema">
      <script nonce={nonce} dangerouslySetInnerHTML={{ __html: SCRIPT_PREFERENCIAS }} />
      <AvisosProvider>
        <SesionProvider>
          <EstructuraSistema>{children}</EstructuraSistema>
          <EtiquetasTablas />
        </SesionProvider>
      </AvisosProvider>
    </div>
  );
}
