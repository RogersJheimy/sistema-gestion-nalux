"use client";

import { Insignia } from "@/components/ui/Insignia";
import { TablaDatos, type Columna } from "@/components/ui/TablaDatos";

/** Fila de GET /api/pacientes */
type Paciente = {
  id: string;
  tipo: "propio" | "externo";
  nro_historia: string | null;
  nombres: string;
  apellidos: string;
  ci: string | null;
  celular: string | null;
  fecha_nacimiento: string | null;
  sucursal_registro: string | null;
  activo: boolean;
};

/** Edad en años cumplidos a partir de "AAAA-MM-DD" (se calcula, no se guarda). */
function edad(fecha: string | null): string {
  if (!fecha) return "—";
  const [a, m, d] = fecha.split("-").map(Number);
  const hoy = new Date();
  let anos = hoy.getFullYear() - a;
  if (hoy.getMonth() + 1 < m || (hoy.getMonth() + 1 === m && hoy.getDate() < d)) anos--;
  return `${anos} años`;
}

const COLUMNAS: Columna<Paciente>[] = [
  {
    clave: "apellidos",
    titulo: "Paciente",
    ordenable: true,
    celda: (p) => (
      <span style={{ fontWeight: 500 }}>
        {p.apellidos}, {p.nombres}
      </span>
    ),
  },
  { clave: "ci", titulo: "C.I.", ordenable: true, celda: (p) => p.ci ?? "—" },
  { clave: "celular", titulo: "Celular", celda: (p) => p.celular ?? "—" },
  { clave: "edad", titulo: "Edad", celda: (p) => edad(p.fecha_nacimiento) },
  {
    clave: "tipo",
    titulo: "Tipo",
    ordenable: true,
    celda: (p) => <Insignia tono={p.tipo === "propio" ? "dorado" : "info"}>{p.tipo === "propio" ? "Propio" : "Externo"}</Insignia>,
  },
  { clave: "sucursal", titulo: "Registrado en", celda: (p) => p.sucursal_registro ?? "—" },
  {
    clave: "estado",
    titulo: "Estado",
    celda: (p) => <Insignia tono={p.activo ? "exito" : "neutro"}>{p.activo ? "Activo" : "Inactivo"}</Insignia>,
  },
];

/**
 * Listado de pacientes con búsqueda, orden y paginación en el servidor.
 * H3 agrega registrar, editar, ficha, filtros y exportación.
 */
export default function PacientesPage() {
  return (
    <>
      <div className="pagina-encabezado">
        <div>
          <h1>Pacientes</h1>
          <p className="texto-suave" style={{ margin: "6px 0 0", fontSize: 14 }}>
            Pacientes de la óptica, compartidos entre sus sucursales.
          </p>
        </div>
      </div>

      <TablaDatos<Paciente>
        ruta="/pacientes"
        etiqueta="Pacientes"
        columnas={COLUMNAS}
        claveFila={(p) => p.id}
        buscador="Nombre, apellido, C.I. o celular"
        ordenInicial={{ columna: "apellidos", direccion: "asc" }}
        vacio={{ titulo: "Todavía no hay pacientes registrados" }}
      />
    </>
  );
}
