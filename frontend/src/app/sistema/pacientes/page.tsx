"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Icono } from "@/components/Iconos";
import { useSesion } from "@/components/sistema/SesionProvider";
import { Avatar } from "@/components/ui/Avatar";
import { BotonExportar } from "@/components/ui/BotonExportar";
import { GrupoChips } from "@/components/ui/Chips";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";
import { Insignia } from "@/components/ui/Insignia";
import { TablaDatos, type Columna } from "@/components/ui/TablaDatos";
import { api } from "@/lib/api";
import { NOMBRE_TIPO, textoEdad, type EstadoFiltro, type PacienteListado, type SucursalFiltro, type TipoPaciente } from "@/lib/pacientes";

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
  const puedeEditar = puede("pacientes.editar");
  const puedeConsulta = puede("clinica.registrar");
  const puedeVender = puede("ventas.registrar");

  const columnas = useMemo<Columna<PacienteListado>[]>(
    () => [
      {
        clave: "apellidos",
        titulo: "Paciente",
        ordenable: true,
        celda: (p) => (
          <span className="celda-persona">
            <Avatar nombre={`${p.nombres} ${p.apellidos}`} />
            <Link href={`/sistema/pacientes/${p.id}`} className="enlace-fila">
              {p.apellidos}, {p.nombres}
            </Link>
          </span>
        ),
      },
      { clave: "ci", sinCorte: true, titulo: "C.I.", ordenable: true, celda: (p) => p.ci ?? "—" },
      { clave: "celular", prioridad: "secundaria", sinCorte: true, titulo: "Celular", celda: (p) => p.celular ?? "—" },
      { clave: "edad", sinCorte: true, titulo: "Edad", ordenable: true, celda: (p) => textoEdad(p.edad) },
      {
        clave: "tipo",
        prioridad: "secundaria",
        titulo: "Tipo",
        ordenable: true,
        celda: (p) => <Insignia tono={p.tipo === "propio" ? "dorado" : "info"}>{NOMBRE_TIPO[p.tipo]}</Insignia>,
      },
      { clave: "sucursal", prioridad: "terciaria", titulo: "Registrado en", celda: (p) => p.sucursal_registro ?? "—" },
      {
        clave: "estado",
        titulo: "Estado",
        celda: (p) => <Insignia tono={p.activo ? "exito" : "neutro"}>{p.activo ? "Activo" : "Inactivo"}</Insignia>,
      },
      {
        clave: "acciones",
        titulo: "Acciones",
        acciones: true,
        celda: (p) => {
          const nombre = `${p.nombres} ${p.apellidos}`;
          return (
            <div className="acciones-fila">
              {puedeConsulta && p.activo && (
                <Link href={`/sistema/consulta-clinica/nueva?paciente=${p.id}`} className="boton-icono" aria-label={`Nueva consulta de ${nombre}`} title="Nueva consulta">
                  <Icono nombre="clinica" tamano={18} />
                </Link>
              )}
              {puedeVender && p.activo && (
                <Link href={`/sistema/ventas-ordenes/nueva?paciente=${p.id}`} className="boton-icono" aria-label={`Nueva venta para ${nombre}`} title="Nueva venta">
                  <Icono nombre="ventas" tamano={18} />
                </Link>
              )}
              {puedeEditar && (
                <Link href={`/sistema/pacientes/${p.id}/editar`} className="boton-icono" aria-label={`Editar a ${nombre}`} title="Editar">
                  <Icono nombre="editar" tamano={18} />
                </Link>
              )}
              <Link href={`/sistema/pacientes/${p.id}`} className="boton-icono" aria-label={`Abrir la ficha de ${nombre}`} title="Abrir ficha">
                <Icono nombre="flechaDerecha" tamano={18} />
              </Link>
            </div>
          );
        },
      },
    ],
    [puedeConsulta, puedeVender, puedeEditar],
  );

  return (
    <>
      <EncabezadoPagina
        editorial
        migas={[{ texto: "Inicio", href: "/sistema" }, { texto: "Pacientes" }]}
        titulo="Pacientes"
        descripcion="Pacientes de la óptica, compartidos entre sus sucursales."
        acciones={
          <>
            <BotonExportar alExportar={(formato) => api.descargar("/pacientes/exportar", { formato, busqueda: busqueda || undefined, ...filtros })} />
            {puede("pacientes.crear") && (
              <Link href="/sistema/pacientes/nuevo" className="btn btn-principal">
                <Icono nombre="mas" tamano={18} />
                Nuevo paciente
              </Link>
            )}
          </>
        }
      />

      <TablaDatos<PacienteListado>
        panelFiltros={
          <div className="barra-filtros barra-chips" role="group" aria-label="Filtros del listado">
            <GrupoChips<TipoPaciente | "">
              etiqueta="Tipo"
              valor={tipo}
              alCambiar={setTipo}
              opciones={[
                { valor: "", texto: "Todos" },
                { valor: "propio", texto: "Propios" },
                { valor: "externo", texto: "Externos" },
              ]}
            />
            <GrupoChips<EstadoFiltro>
              etiqueta="Estado"
              valor={estado}
              alCambiar={setEstado}
              opciones={[
                { valor: "activos", texto: "Activos" },
                { valor: "inactivos", texto: "Inactivos" },
                { valor: "todos", texto: "Todos" },
              ]}
            />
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
          </div>
        }
        ruta="/pacientes"
        etiqueta="Pacientes"
        columnas={columnas}
        claveFila={(p) => p.id}
        buscador="Nombre, apellido, C.I. o celular"
        alBuscar={setBusqueda}
        ordenInicial={{ columna: "apellidos", direccion: "asc" }}
        filtros={filtros}
        filtrosActivos={[tipo, sucursalId, estado !== "activos"].filter(Boolean).length}
        vacio={{
          titulo: estado === "inactivos" ? "No hay pacientes inactivos" : "No hay pacientes con estos filtros",
          descripcion: puede("pacientes.crear") ? "Cambia los filtros o registra el primero." : "Cambia los filtros para ver otros pacientes.",
          ilustracion: "lentes",
          accion: puede("pacientes.crear") ? (
            <Link href="/sistema/pacientes/nuevo" className="btn btn-principal">
              <Icono nombre="mas" tamano={18} />
              Nuevo paciente
            </Link>
          ) : undefined,
        }}
      />
    </>
  );
}
