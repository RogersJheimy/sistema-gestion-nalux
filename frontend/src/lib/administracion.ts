/**
 * Tipos y textos del módulo Administración (H4). Las respuestas siguen el formato de la API
 * (backend/src/administracion): columnas en snake_case en listados y fichas.
 */

export type EstadoFiltro = "activos" | "inactivos" | "todos";

export type GrupoPermisos = { modulo: string; permisos: { codigo: string; descripcion: string }[] };

export type SucursalResumen = { id: string; nombre: string; tipo: "sucursal" | "campana"; activo: boolean };

export type UsuarioListado = {
  id: string;
  nombre_completo: string;
  correo: string;
  nombre_usuario: string | null;
  es_administrador_general: boolean;
  activo: boolean;
  ultimo_ingreso_en: string | null;
  rol_plantilla_id: string | null;
  plantilla: string | null;
  sucursales: SucursalResumen[];
  cantidad_permisos: number;
};

export type UsuarioFicha = UsuarioListado & { permisos: string[]; creado_en: string; creado_por: string | null };

/** Cuerpo de POST /api/usuarios (contrasena solo al crear) y PATCH /api/usuarios/:id. */
export type DatosUsuario = {
  nombreCompleto: string;
  correo: string;
  nombreUsuario: string;
  esAdministradorGeneral: boolean;
  rolPlantillaId: string;
  permisos: string[];
  sucursales: string[];
  contrasena: string;
};

export type Plantilla = {
  id: string;
  nombre: string;
  descripcion: string | null;
  activo: boolean;
  permisos: string[];
  cantidad_usuarios: number;
};

export type TipoSucursal = "sucursal" | "campana";

export type Sucursal = {
  id: string;
  nombre: string;
  tipo: TipoSucursal;
  direccion: string | null;
  telefono: string | null;
  fecha_inicio: string | null;
  fecha_fin: string | null;
  activo: boolean;
  vigente: boolean;
  cantidad_usuarios: number;
};

export type DatosOrganizacion = {
  id: string;
  nombre: string;
  slug: string;
  sufijoUsuarios: string | null;
  /** Prefijo de los códigos internos de inventario (ej. "NT-"). */
  prefijoCodigos: string | null;
  contacto: { telefono: string | null; whatsapp: string | null; correo: string | null; direccion: string | null; sitioWeb: string | null };
  /** Configuración clínica (H6): la presión intraocular viene desactivada (C12). */
  clinica: { presionIntraocular: boolean };
  /** Regla del total del cotizador (H7). null = sin regla: solo precios por ojo. */
  cotizador: { reglaTotal: "suma_ojos" | null };
  /** Prefijo del número de venta (H8). */
  ventas: { prefijoNumero: string | null; prefijoOrden: string | null };
  /** Categoría que cuenta como "monturas vendidas" en el inicio y los reportes (H10). */
  reportes: { categoriaMonturasId: string | null };
  logo: { tipo: string; actualizadoEn: string } | null;
};

export type RegistroAuditoria = {
  id: string;
  creado_en: string;
  usuario_id: string | null;
  usuario: string | null;
  accion: string;
  entidad: string;
  entidad_id: string | null;
  entidad_nombre: string | null;
  detalle: Record<string, unknown>;
};

export const NOMBRE_TIPO_SUCURSAL: Record<TipoSucursal, string> = { sucursal: "Sucursal", campana: "Campaña" };

/** Nombres legibles de lo que registra la auditoría (lo que no esté aquí se muestra tal cual). */
export const NOMBRE_ACCION: Record<string, string> = {
  ingresar: "Ingresó al sistema",
  salir: "Salió del sistema",
  ingreso_fallido: "Ingreso fallido",
  crear: "Creó",
  editar: "Editó",
  desactivar: "Desactivó",
  reactivar: "Reactivó",
  exportar: "Exportó",
  restablecer_contrasena: "Restableció la contraseña",
  cambiar_logo: "Cambió el logo",
  quitar_logo: "Quitó el logo",
  ver_historia: "Abrió una historia clínica",
};

export const NOMBRE_ENTIDAD: Record<string, string> = {
  usuario: "Usuario",
  paciente: "Paciente",
  sucursal: "Sucursal o campaña",
  rol_plantilla: "Plantilla de rol",
  organizacion: "Óptica",
};

/** Fecha y hora local, ej. "06/12/26 15:30". */
export function fechaHora(iso: string | null): string {
  return iso ? new Date(iso).toLocaleString("es-BO", { dateStyle: "short", timeStyle: "short" }) : "—";
}

/** AAAA-MM-DD → DD/MM/AAAA. */
export function fechaCorta(fecha: string | null): string {
  return fecha ? fecha.split("-").reverse().join("/") : "—";
}

/** Insignia de estado de una sucursal o campaña. */
export function estadoSucursal(s: Pick<Sucursal, "activo" | "vigente">): { texto: string; tono: "exito" | "neutro" | "atencion" } {
  if (!s.activo) return { texto: "Inactiva", tono: "neutro" };
  if (!s.vigente) return { texto: "Terminada", tono: "atencion" };
  return { texto: "Vigente", tono: "exito" };
}
