"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useSesion } from "@/components/sistema/SesionProvider";
import { BotonExportar } from "@/components/ui/BotonExportar";
import { Insignia } from "@/components/ui/Insignia";
import { TablaDatos, type Columna } from "@/components/ui/TablaDatos";
import { api } from "@/lib/api";
import { NOMBRE_TIPO, textoEdad, type EstadoFiltro, type PacienteListado, type SucursalFiltro, type TipoPaciente } from "@/lib/pacientes";

const COLUMNAS: Columna<PacienteListado>[] = [
  {
    clave: "apellidos", sinCorte: true,
    titulo: "Paciente",
    ordenable: true,
    celda: (p) => (
      <Link href={`/sistema/pacientes/${p.id}`} className="enlace-fila">
        {p.apellidos}, {p.nombres}
      </Link>
    ),
  },
  { clave: "ci", sinCorte: true, titulo: "C.I.", ordenable: true, celda: (p) => p.ci ?? "—" },
  { clave: "celular", prioridad: "secundaria", sinCorte: true, titulo: "Celular", celda: (p) => p.celular ?? "—" },
  { clave: "edad", sinCorte: true, titulo: "Edad", ordenable: true, celda: (p) => textoEdad(p.edad) },
  {
    clave: "tipo",
    titulo: "Tipo",
    ordenable: true,
    celda: (p) => <Insignia tono={p.tipo === "propio" ? "dorado" : "info"}>{NOMBRE_TIPO[p.tipo]}</Insignia>,
  },
  { clave: "sucursal", prioridad: "secundaria", titulo: "Registrado en", celda: (p) => p.sucursal_registro ?? "—" },
  {
    clave: "estado",
    titulo: "Estado",
    celda: (p) => <Insignia tono={p.activo ? "exito" : "neutro"}>{p.activo ? "Activo" : "Inactivo"}</Insignia>,
  },
];

/**
 * Listado de pacientes: búsqueda (sin tildes ni mayúsculas), filtros, orden y paginación EN EL SERVIDOR.
 * Exportar descarga el listado con los mismos filtros (Excel o PDF), generado y auditado por la API.
 */
export default function PacientesPage() {
  const { puede } = useSesion();
  const [tipo, setTipo] = useState<TipoPaciente | "">("");
  const [sucursalId, setSucursalId] = useState("");
  const [estado, setEstado] = useState<EstadoFiltro>("activos");
  const [busqueda, setBusqueda] = useState("");
  const [sucursales, setSucursales] = useState<SucursalFiltro[]>([]);

  useEffect(() => {
    api
      .get<{ sucursales: SucursalFiltro[] }>("/pacientes/filtros")
      .then((r) => setSucursales(r.sucursales))
      .catch(() => setSucursales([])); // sin opciones, el filtro queda en "Todas"
  }, []);

  const filtros = { tipo: tipo || undefined, sucursalId: sucursalId || undefined, estado };

  return (
    <>
      <div className="pagina-encabezado">
        <div>
          <h1>Pacientes</h1>
          <p className="texto-suave subtitulo-pagina">
            Pacientes de la óptica, compartidos entre sus sucursales.
          </p>
        </div>
        {puede("pacientes.crear") && (
          <Link href="/sistema/pacientes/nuevo" className="btn btn-principal">
            Nuevo paciente
          </Link>
        )}
      </div>

      <TablaDatos<PacienteListado>
        panelFiltros={
          <div className="barra-filtros" role="group" aria-label="Filtros del listado">
            <label>
              <span>Tipo</span>
              <select value={tipo} onChange={(e) => setTipo(e.target.value as TipoPaciente | "")}>
                <option value="">Todos</option>
                <option value="propio">Propios</option>
                <option value="externo">Externos</option>
              </select>
            </label>
            <label>
              <span>Registrado en</span>
              <select value={sucursalId} onChange={(e) => setSucursalId(e.target.value)}>
                <option value="">Todas las sucursales</option>
                {sucursales.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nombre}
                    {s.tipo === "campana" ? " (campaña)" : ""}
                    {!s.activo ? " (inactiva)" : ""}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Estado</span>
              <select value={estado} onChange={(e) => setEstado(e.target.value as EstadoFiltro)}>
                <option value="activos">Activos</option>
                <option value="inactivos">Inactivos</option>
                <option value="todos">Todos</option>
              </select>
            </label>
          </div>
        }
        ruta="/pacientes"
        etiqueta="Pacientes"
        columnas={COLUMNAS}
        claveFila={(p) => p.id}
        buscador="Nombre, apellido, C.I. o celular"
        alBuscar={setBusqueda}
        ordenInicial={{ columna: "apellidos", direccion: "asc" }}
        filtros={filtros}
        filtrosActivos={[tipo, sucursalId, estado !== "activos"].filter(Boolean).length}
        vacio={{
          titulo: estado === "inactivos" ? "No hay pacientes inactivos" : "No hay pacientes con estos filtros",
          descripcion: puede("pacientes.crear") ? "Registra uno con «Nuevo paciente»." : undefined,
        }}
        acciones={
          <BotonExportar alExportar={(formato) => api.descargar("/pacientes/exportar", { formato, busqueda: busqueda || undefined, ...filtros })} />
        }
      />
    </>
  );
}
