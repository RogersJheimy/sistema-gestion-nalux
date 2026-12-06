import { api, ErrorApi } from "./api";

export type Tema = "claro" | "oscuro";

export type Preferencias = { tema: Tema; menuReducido: boolean };

export type Sucursal = { id: string; nombre: string; tipo: "sucursal" | "campana" };

/** Respuesta de GET /api/sesion */
export type DatosSesion = {
  usuario: {
    id: string;
    nombreCompleto: string;
    correo: string;
    nombreUsuario: string | null;
    esAdministradorGeneral: boolean;
    preferencias: Preferencias;
  };
  organizacion: { id: string; nombre: string };
  /** Sucursales activas y vigentes que el usuario puede elegir. */
  sucursales: Sucursal[];
  /** Permisos efectivos: el administrador general recibe el catálogo completo. */
  permisos: string[];
  /** Fecha ISO en que vence la sesión. */
  expiraEn: string;
};

export async function ingresar(identificador: string, contrasena: string): Promise<{ ok: true } | { ok: false; mensaje: string }> {
  try {
    await api.post("/auth/ingresar", { identificador, contrasena }, { redirigirSiNoHaySesion: false });
    return { ok: true };
  } catch (e) {
    return { ok: false, mensaje: e instanceof ErrorApi ? e.message : "No se pudo ingresar" };
  }
}

/** Sin sesión válida, el cliente HTTP redirige a /login. */
export function obtenerSesion(): Promise<DatosSesion> {
  return api.get<DatosSesion>("/sesion");
}

export function guardarPreferencias(cambios: Partial<Preferencias>): Promise<Preferencias> {
  return api.patch<Preferencias>("/sesion/preferencias", cambios);
}

export async function salir(): Promise<void> {
  await api.post("/auth/salir", undefined, { redirigirSiNoHaySesion: false }).catch(() => undefined);
}
