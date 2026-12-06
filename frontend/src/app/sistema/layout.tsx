import Link from "next/link";
import { Sidebar } from "@/components/Sidebar";

/**
 * Estructura del panel administrativo.
 * Aún no hay autenticación real: la sesión y la sucursal son de demostración.
 */
export default function SistemaLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="sistema">
      <Sidebar />
      <div className="contenido">
        <header className="barra-superior">
          <span>Sucursal principal</span>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span>Usuario de prueba</span>
            <Link href="/login" className="btn btn-borde">
              Salir
            </Link>
          </div>
        </header>
        <main className="pagina">{children}</main>
      </div>
    </div>
  );
}
