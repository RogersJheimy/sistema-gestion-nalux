import { BarraSesion } from "@/components/BarraSesion";
import { Sidebar } from "@/components/Sidebar";

/**
 * Estructura del panel administrativo.
 * middleware.ts exige la cookie de sesión; BarraSesion la valida con la API.
 */
export default function SistemaLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="sistema">
      <Sidebar />
      <div className="contenido">
        <BarraSesion />
        <main className="pagina">{children}</main>
      </div>
    </div>
  );
}
