import { EstructuraSistema } from "@/components/sistema/EstructuraSistema";
import { SesionProvider } from "@/components/sistema/SesionProvider";
import { AvisosProvider } from "@/components/ui/Avisos";
import { EtiquetasTablas } from "@/components/ui/EtiquetasTablas";
import { SCRIPT_PREFERENCIAS } from "@/lib/preferencias";
import "../sistema.css";

/**
 * Estructura del panel administrativo.
 * middleware.ts exige la cookie de sesión; SesionProvider la valida con la API (401 → /login).
 * El script aplica el tema y el menú reducido guardados en este navegador ANTES de pintar,
 * para que no parpadee; SesionProvider los corrige con usuarios.preferencias.
 */
export default function SistemaLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="sistema">
      <script dangerouslySetInnerHTML={{ __html: SCRIPT_PREFERENCIAS }} />
      <AvisosProvider>
        <SesionProvider>
          <EstructuraSistema>{children}</EstructuraSistema>
          <EtiquetasTablas />
        </SesionProvider>
      </AvisosProvider>
    </div>
  );
}
