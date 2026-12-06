/**
 * Tipos y utilidades del módulo Pacientes (respuestas de /api/pacientes).
 * Solo datos personales: lo clínico irá en su propio módulo, con su propio permiso.
 */

export type TipoPaciente = "propio" | "externo";
export type EstadoFiltro = "activos" | "inactivos" | "todos";

/** Fila de GET /api/pacientes */
export type PacienteListado = {
  id: string;
  tipo: TipoPaciente;
  nro_historia: string | null;
  nombres: string;
  apellidos: string;
  ci: string | null;
  celular: string | null;
  fecha_nacimiento: string | null;
  /** Calculada por el servidor con la fecha de hoy en La Paz; no se guarda. */
  edad: number | null;
  sucursal_registro_id: string | null;
  sucursal_registro: string | null;
  activo: boolean;
  creado_en: string;
};

/** GET /api/pacientes/:id */
export type PacienteFicha = PacienteListado & {
  direccion: string | null;
  ocupacion: string | null;
  creado_por: string | null;
  actualizado_en: string;
};

/** Coincidencia del aviso de posibles duplicados. */
export type PacienteCoincidente = {
  id: string;
  nombres: string;
  apellidos: string;
  ci: string | null;
  fecha_nacimiento: string | null;
  activo: boolean;
};

export type PosiblesDuplicados = { porCi: PacienteCoincidente[]; porNombreFecha: PacienteCoincidente[] };

export type SucursalFiltro = { id: string; nombre: string; tipo: "sucursal" | "campana"; activo: boolean };

/** Cuerpo de POST /api/pacientes y PATCH /api/pacientes/:id (todos los datos editables). */
export type DatosPaciente = {
  tipo: TipoPaciente;
  nombres: string;
  apellidos: string;
  ci: string;
  fechaNacimiento: string;
  celular: string;
  direccion: string;
  ocupacion: string;
  nroHistoria: string;
};

export const DATOS_VACIOS: DatosPaciente = {
  tipo: "propio",
  nombres: "",
  apellidos: "",
  ci: "",
  fechaNacimiento: "",
  celular: "",
  direccion: "",
  ocupacion: "",
  nroHistoria: "",
};

export function datosDesdeFicha(p: PacienteFicha): DatosPaciente {
  return {
    tipo: p.tipo,
    nombres: p.nombres,
    apellidos: p.apellidos,
    ci: p.ci ?? "",
    fechaNacimiento: p.fecha_nacimiento ?? "",
    celular: p.celular ?? "",
    direccion: p.direccion ?? "",
    ocupacion: p.ocupacion ?? "",
    nroHistoria: p.nro_historia ?? "",
  };
}

export const NOMBRE_TIPO: Record<TipoPaciente, string> = { propio: "Propio", externo: "Externo" };

/** "AAAA-MM-DD" → "DD/MM/AAAA" */
export function fechaCorta(fecha: string | null): string {
  return fecha ? fecha.split("-").reverse().join("/") : "—";
}

export function textoEdad(edad: number | null): string {
  if (edad === null) return "—";
  return `${edad} ${edad === 1 ? "año" : "años"}`;
}

/**
 * Edad en años cumplidos mientras se escribe la fecha en el formulario (vista previa).
 * La edad que se muestra en listados y fichas la calcula el servidor.
 */
export function edadDesde(fecha: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return null;
  const [a, m, d] = fecha.split("-").map(Number);
  const hoy = new Date();
  let anos = hoy.getFullYear() - a;
  if (hoy.getMonth() + 1 < m || (hoy.getMonth() + 1 === m && hoy.getDate() < d)) anos--;
  return anos >= 0 && anos < 150 ? anos : null;
}
