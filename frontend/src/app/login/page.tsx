"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ingresar } from "@/lib/sesion";

/**
 * Ingreso con correo o nombre de usuario y contraseña.
 * La API valida y deja la sesión en una cookie httpOnly (8 horas).
 */
export default function LoginPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const datos = new FormData(e.currentTarget);
    setEnviando(true);
    setError(null);
    const resultado = await ingresar(String(datos.get("usuario") ?? ""), String(datos.get("contrasena") ?? ""));
    setEnviando(false);
    if (!resultado.ok) {
      setError(resultado.mensaje);
      return;
    }
    // Solo se vuelve a rutas internas del sistema
    const volver = new URLSearchParams(window.location.search).get("volver");
    router.replace(volver && /^\/sistema(\/|$)/.test(volver) ? volver : "/sistema");
  }

  return (
    <div className="ingreso">
      <div className="ingreso-marca">
        <Image
          src="/logo.webp"
          alt="Logo NALUX Vision"
          width={300}
          height={300}
          priority
          style={{ maxWidth: "80%", height: "auto" }}
        />
        <p className="marca" style={{ margin: 0, fontSize: 18, color: "var(--dorado)" }}>
          Sistema de gestión
        </p>
        <p style={{ margin: 0, maxWidth: 360, fontSize: 14, lineHeight: 1.6, color: "var(--texto-sobre-negro)" }}>
          Pacientes, consultas, cotizaciones, inventario, ventas, caja y web en un solo lugar.
        </p>
      </div>

      <div className="ingreso-formulario">
        {/* method="post": si el JavaScript no cargara, el navegador nunca debe poner la contraseña en la URL (GET). */}
        <form className="tarjeta" onSubmit={enviar} method="post">
          <div>
            <h1 style={{ margin: 0, fontSize: 26, fontWeight: 600 }}>Iniciar sesión</h1>
            <p className="texto-suave" style={{ margin: "6px 0 0", fontSize: 14 }}>
              Ingresa con el usuario que te asignó la administración.
            </p>
          </div>
          <label className="campo">
            Correo o usuario
            <input type="text" name="usuario" placeholder="usuario@ejemplo.com" autoComplete="username" required />
          </label>
          <label className="campo">
            Contraseña
            <input type="password" name="contrasena" autoComplete="current-password" required />
          </label>
          {error && (
            <p className="aviso-atencion" role="alert">
              {error}
            </p>
          )}
          <button type="submit" className="btn btn-principal" disabled={enviando}>
            {enviando ? "Ingresando…" : "Ingresar"}
          </button>
          <p
            className="texto-suave"
            style={{ margin: 0, paddingTop: 14, borderTop: "1px solid var(--linea)", fontSize: 12, textAlign: "center" }}
          >
            Versión de demostración · sin datos reales
          </p>
        </form>
      </div>
    </div>
  );
}
