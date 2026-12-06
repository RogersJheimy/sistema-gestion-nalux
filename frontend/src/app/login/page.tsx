"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";

/**
 * Ingreso de demostración: todavía NO valida usuarios.
 * La autenticación real (API NestJS + sesión) es parte de la primera tarea vertical.
 */
export default function LoginPage() {
  const router = useRouter();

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
        <form
          className="tarjeta"
          onSubmit={(e) => {
            e.preventDefault();
            router.push("/sistema");
          }}
        >
          <div>
            <h1 style={{ margin: 0, fontSize: 26, fontWeight: 600 }}>Iniciar sesión</h1>
            <p className="texto-suave" style={{ margin: "6px 0 0", fontSize: 14 }}>
              Ingresa con el usuario que te asignó la administración.
            </p>
          </div>
          <label className="campo">
            Correo o usuario
            <input type="text" name="usuario" placeholder="usuario@ejemplo.com" autoComplete="username" />
          </label>
          <label className="campo">
            Contraseña
            <input type="password" name="contrasena" autoComplete="current-password" />
          </label>
          <button type="submit" className="btn btn-principal">
            Ingresar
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
