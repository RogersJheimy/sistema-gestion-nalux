"use client";

import Link from "next/link";
import { useState } from "react";
import { useSesion } from "@/components/sistema/SesionProvider";
import { Insignia } from "@/components/ui/Insignia";
import { TablaDatos, type Columna } from "@/components/ui/TablaDatos";
import { fechaHora, NOMBRE_ESTADO, type ConsultaListado, type EstadoConsulta } from "@/lib/clinica";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";
import { GrupoChips } from "@/components/ui/Chips";

const COLUMNAS: Columna<ConsultaListado>[] = [
  {
    clave: "fecha_hora", sinCorte: true,
    titulo: "Fecha",
    ordenable: true,
    celda: (c) => (
      <Link href={`/sistema/consulta-clinica/${c.id}`} className="enlace-fila sin-corte">
        {fechaHora(c.fecha_hora)}
      </Link>
    ),
  },
  { clave: "paciente", sinCorte: true, titulo: "Paciente", ordenable: true, celda: (c) => c.paciente },
  { clave: "profesional", prioridad: "secundaria", titulo: "Profesional", ordenable: true, celda: (c) => c.profesional },
  { clave: "sucursal", prioridad: "terciaria", titulo: "Sucursal", celda: (c) => c.sucursal },
  {
    clave: "estado",
    titulo: "Estado",
    ordenable: true,
    celda: (c) => <Insignia tono={c.estado === "cerrada" ? "exito" : "atencion"}>{NOMBRE_ESTADO[c.estado]}</Insignia>,
  },
];

/**
 * Consultas de la óptica. El listado no muestra datos clínicos (motivo, diagnóstico):
 * se ven al abrir la consulta, y abrirla queda en la auditoría.
 */
export default function ConsultasPage() {
  const { puede, sesion } = useSesion();
  const [estado, setEstado] = useState<EstadoConsulta | "">("");
  const [mias, setMias] = useState(false);
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");

  const filtros = {
    estado: estado || undefined,
    profesionalId: mias ? sesion.usuario.id : undefined,
    desde: desde || undefined,
    hasta: hasta || undefined,
  };

  return (
    <>
      <EncabezadoPagina
        titulo="Consulta clínica"
        editorial
        migas={[{ texto: "Inicio", href: "/sistema" }, { texto: "Consulta clínica" }]}
        descripcion={<>Consultas de la óptica. Un borrador lo completa quien lo abrió; una consulta cerrada ya no se edita, solo admite notas.</>}
        acciones={<>{puede("clinica.registrar") && (
          <Link href="/sistema/consulta-clinica/nueva" className="btn btn-principal">
            Nueva consulta
          </Link>
        )}</>}
      />

      <TablaDatos<ConsultaListado>
        panelFiltros={
          <div className="barra-filtros barra-chips" role="group" aria-label="Filtros del listado">
            <GrupoChips etiqueta="Estado" valor={estado} alCambiar={(x) => setEstado(x as typeof estado)} opciones={[{ valor: "", texto: "Todos" }, { valor: "borrador", texto: "Borradores" }, { valor: "cerrada", texto: "Cerradas" }]} />
            <label>
              <span>Desde</span>
              <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} />
            </label>
            <label>
              <span>Hasta</span>
              <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} />
            </label>
            <label className="casilla filtro-casilla">
              <input type="checkbox" checked={mias} onChange={(e) => setMias(e.target.checked)} />
              <span>Solo mis consultas</span>
            </label>
          </div>
        }
        ruta="/consultas"
        etiqueta="Consultas"
        columnas={COLUMNAS}
        claveFila={(c) => c.id}
        buscador="Nombre, apellido o C.I. del paciente"
        ordenInicial={{ columna: "fecha_hora", direccion: "desc" }}
        filtros={filtros}
        filtrosActivos={Object.values(filtros).filter(Boolean).length}
        vacio={{
          titulo: "No hay consultas con estos filtros",
          descripcion: puede("clinica.registrar") ? "Abre una con «Nueva consulta» o desde la ficha del paciente." : undefined,
        }}
      />
    </>
  );
}
