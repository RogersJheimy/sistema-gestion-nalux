/** Respuesta de GET /api/sesion */
export type DatosSesion = {
  usuario: {
    id: string;
    nombreCompleto: string;
    correo: string;
    nombreUsuario: string | null;
    esAdministradorGeneral: boolean;
    preferencias: Record<string, unknown>;
  };
  organizacion: { id: string; nombre: string };
  sucursales: { id: string; nombre: string; tipo: "sucursal" | "campana" }[];
  /** Permisos efectivos: el administrador general recibe el catálogo completo. */
  permisos: string[];
  /** Fecha ISO en que vence la sesión. */
  expiraEn: string;
};

export async function ingresar(identificador: string, contrasena: string): Promise<{ ok: true } | { ok: false; mensaje: string }> {
  try {
    const r = await fetch("/api/auth/ingresar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ identificador, contrasena }),
    });
    if (r.ok) return { ok: true };
    const cuerpo = (await r.json().catch(() => null)) as { message?: string } | null;
    return { ok: false, mensaje: cuerpo?.message ?? "No se pudo ingresar" };
  } catch {
    return { ok: false, mensaje: "No hay conexión con el servidor" };
  }
}

/** null si no hay sesión válida. */
export async function obtenerSesion(): Promise<DatosSesion | null> {
  const r = await fetch("/api/sesion", { credentials: "same-origin", cache: "no-store" });
  if (!r.ok) return null;
  return (await r.json()) as DatosSesion;
}

export async function salir(): Promise<void> {
  await fetch("/api/auth/salir", { method: "POST", credentials: "same-origin" }).catch(() => undefined);
}
