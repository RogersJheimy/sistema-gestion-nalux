/**
 * Cliente HTTP único del frontend. Toda llamada a la API pasa por aquí:
 * - mismo origen (/api/* se reenvía a NestJS) con la cookie httpOnly de sesión;
 * - agrega la sucursal activa en el encabezado X-Sucursal-Id (el backend valida que sea del usuario);
 * - 401 (sesión vencida o cerrada) → redirige a /login?volver=<ruta actual>;
 * - cualquier otro error llega como ErrorApi, con el mensaje en español del backend,
 *   los errores por campo de la validación ({ campo, mensajes }) y el cuerpo completo (`datos`),
 *   por ejemplo los posibles duplicados de un 409 al registrar un paciente;
 * - `api.descargar` baja archivos (exportaciones) y `api.subir` sube uno (multipart), con las mismas reglas.
 */

export type ErrorCampo = { campo: string; mensajes: string[] };

export class ErrorApi extends Error {
  constructor(
    /** Código HTTP; 0 si no hubo respuesta (sin conexión). */
    readonly estado: number,
    mensaje: string,
    readonly errores: ErrorCampo[] = [],
    /** Cuerpo de la respuesta de error tal como lo envió el backend. */
    readonly datos: Record<string, unknown> = {},
  ) {
    super(mensaje);
    this.name = "ErrorApi";
  }

  /** Errores por campo como { campo: "primer mensaje" }, para mostrarlos junto a cada campo. */
  porCampo(): Record<string, string> {
    return Object.fromEntries(this.errores.filter((e) => e.mensajes.length > 0).map((e) => [e.campo, e.mensajes[0]]));
  }
}

/** Página estándar de los listados del backend (comun/paginacion.ts). */
export type Pagina<T> = { datos: T[]; total: number; pagina: number; tamano: number; paginas: number };

type Consulta = Record<string, string | number | boolean | null | undefined>;

type Opciones = {
  consulta?: Consulta;
  cuerpo?: unknown;
  senal?: AbortSignal;
  /** false en el ingreso: un 401 ahí es "contraseña incorrecta", no "sesión vencida". */
  redirigirSiNoHaySesion?: boolean;
};

let sucursalActiva: string | null = null;

/** La fija el proveedor de sesión cuando el usuario elige sucursal. */
export function fijarSucursalActiva(id: string | null) {
  sucursalActiva = id;
}

const MENSAJES_POR_ESTADO: Record<number, string> = {
  400: "Los datos enviados no son válidos",
  401: "Tu sesión terminó. Vuelve a ingresar.",
  403: "No tienes permiso para realizar esta acción",
  404: "No se encontró lo que buscas",
  429: "Demasiados intentos. Espera unos minutos.",
};

function irAlIngreso() {
  if (typeof window === "undefined" || window.location.pathname.startsWith("/login")) return;
  const volver = window.location.pathname + window.location.search;
  window.location.assign(`/login?volver=${encodeURIComponent(volver)}`);
}

function construirUrl(ruta: string, consulta?: Consulta): URL {
  const url = new URL(`/api${ruta}`, window.location.origin);
  for (const [clave, valor] of Object.entries(consulta ?? {})) {
    if (valor !== undefined && valor !== null && valor !== "") url.searchParams.set(clave, String(valor));
  }
  return url;
}

/** Convierte una respuesta no exitosa en ErrorApi (y redirige al ingreso si la sesión terminó). */
async function errorDeRespuesta(respuesta: Response, redirigir: boolean | undefined): Promise<ErrorApi> {
  const cuerpo: unknown = await respuesta.json().catch(() => null);
  const datos = (cuerpo ?? {}) as { message?: unknown; errores?: ErrorCampo[] };
  const mensaje =
    typeof datos.message === "string"
      ? datos.message
      : Array.isArray(datos.message)
        ? datos.message.join(". ")
        : (MENSAJES_POR_ESTADO[respuesta.status] ?? "Ocurrió un error inesperado. Inténtalo de nuevo.");
  if (respuesta.status === 401 && redirigir !== false) irAlIngreso();
  return new ErrorApi(respuesta.status, mensaje, Array.isArray(datos.errores) ? datos.errores : [], datos as Record<string, unknown>);
}

async function solicitar<T>(metodo: string, ruta: string, opciones: Opciones = {}): Promise<T> {
  const url = construirUrl(ruta, opciones.consulta);
  const encabezados: Record<string, string> = { Accept: "application/json" };
  if (opciones.cuerpo !== undefined) encabezados["Content-Type"] = "application/json";
  if (sucursalActiva) encabezados["X-Sucursal-Id"] = sucursalActiva;

  let respuesta: Response;
  try {
    respuesta = await fetch(url, {
      method: metodo,
      headers: encabezados,
      body: opciones.cuerpo === undefined ? undefined : JSON.stringify(opciones.cuerpo),
      credentials: "same-origin",
      cache: "no-store",
      signal: opciones.senal,
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new ErrorApi(0, "No hay conexión con el servidor. Revisa tu conexión e inténtalo de nuevo.");
  }

  if (!respuesta.ok) throw await errorDeRespuesta(respuesta, opciones.redirigirSiNoHaySesion);
  return (await respuesta.json().catch(() => null)) as T;
}

/**
 * Descarga un archivo generado por la API (GET) y lo guarda con el nombre que indica el servidor
 * (Content-Disposition). Los errores llegan como ErrorApi, igual que en el resto de llamadas.
 */
async function descargar(ruta: string, consulta?: Consulta): Promise<void> {
  const encabezados: Record<string, string> = {};
  if (sucursalActiva) encabezados["X-Sucursal-Id"] = sucursalActiva;
  let respuesta: Response;
  try {
    respuesta = await fetch(construirUrl(ruta, consulta), { headers: encabezados, credentials: "same-origin", cache: "no-store" });
  } catch {
    throw new ErrorApi(0, "No hay conexión con el servidor. Revisa tu conexión e inténtalo de nuevo.");
  }
  if (!respuesta.ok) throw await errorDeRespuesta(respuesta, true);

  const disposicion = respuesta.headers.get("Content-Disposition") ?? "";
  const nombre = /filename="?([^";]+)"?/i.exec(disposicion)?.[1] ?? "archivo";
  const enlace = document.createElement("a");
  const url = URL.createObjectURL(await respuesta.blob());
  enlace.href = url;
  enlace.download = nombre;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Sube un archivo (multipart/form-data) en el campo indicado, p. ej. el logo de la óptica.
 * El navegador pone el Content-Type con su separador; errores como ErrorApi.
 */
async function subir<T>(
  metodo: "POST" | "PUT",
  ruta: string,
  campo: string,
  archivo: Blob,
  nombre?: string,
  /** Otros campos de texto del formulario (p. ej. crearCatalogos en la carga masiva). */
  extras?: Record<string, string>,
): Promise<T> {
  const formulario = new FormData();
  for (const [clave, valor] of Object.entries(extras ?? {})) formulario.append(clave, valor);
  formulario.append(campo, archivo, nombre);
  const encabezados: Record<string, string> = { Accept: "application/json" };
  if (sucursalActiva) encabezados["X-Sucursal-Id"] = sucursalActiva;
  let respuesta: Response;
  try {
    respuesta = await fetch(construirUrl(ruta), { method: metodo, headers: encabezados, body: formulario, credentials: "same-origin", cache: "no-store" });
  } catch {
    throw new ErrorApi(0, "No hay conexión con el servidor. Revisa tu conexión e inténtalo de nuevo.");
  }
  if (!respuesta.ok) throw await errorDeRespuesta(respuesta, true);
  return (await respuesta.json().catch(() => null)) as T;
}

export const api = {
  get: <T>(ruta: string, opciones?: Omit<Opciones, "cuerpo">) => solicitar<T>("GET", ruta, opciones),
  post: <T>(ruta: string, cuerpo?: unknown, opciones?: Opciones) => solicitar<T>("POST", ruta, { ...opciones, cuerpo }),
  patch: <T>(ruta: string, cuerpo?: unknown, opciones?: Opciones) => solicitar<T>("PATCH", ruta, { ...opciones, cuerpo }),
  put: <T>(ruta: string, cuerpo?: unknown, opciones?: Opciones) => solicitar<T>("PUT", ruta, { ...opciones, cuerpo }),
  delete: <T>(ruta: string, opciones?: Opciones) => solicitar<T>("DELETE", ruta, opciones),
  descargar,
  subir,
};

/** Mensaje legible de cualquier error (ErrorApi u otro). */
export function mensajeDeError(e: unknown): string {
  if (e instanceof ErrorApi) return e.message;
  return "Ocurrió un error inesperado. Inténtalo de nuevo.";
}
