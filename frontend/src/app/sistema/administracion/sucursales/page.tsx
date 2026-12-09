"use client";

import Link from "next/link";
import { useState } from "react";
import { SinAcceso } from "@/components/sistema/SinAcceso";
import { useSesion } from "@/components/sistema/SesionProvider";
import { Insignia } from "@/components/ui/Insignia";
import { TablaDatos, type Columna } from "@/components/ui/TablaDatos";
import { estadoSucursal, fechaCorta, NOMBRE_TIPO_SUCURSAL, type EstadoFiltro, type Sucursal, type TipoSucursal } from "@/lib/administracion";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";

const COLUMNAS: Columna<Sucursal>[] = [
  {
    clave: "nombre",
    titulo: "Nombre",
    ordenable: true,
    celda: (s) => (
      <Link href={`/sistema/administracion/sucursales/${s.id}`} className="enlace-fila">
        {s.nombre}
      </Link>
    ),
  },
  { clave: "tipo", titulo: "Tipo", ordenable: true, celda: (s) => <Insignia tono={s.tipo === "campana" ? "info" : "dorado"}>{NOMBRE_TIPO_SUCURSAL[s.tipo]}</Insignia> },
  { clave: "fecha_inicio", sinCorte: true, titulo: "Desde", ordenable: true, celda: (s) => fechaCorta(s.fecha_inicio) },
  { clave: "fecha_fin", sinCorte: true, titulo: "Hasta", ordenable: true, celda: (s) => fechaCorta(s.fecha_fin) },
  { clave: "direccion", prioridad: "terciaria", titulo: "Dirección", celda: (s) => s.direccion ?? "—" },
  { clave: "usuarios", titulo: "Usuarios", alinear: "derecha", celda: (s) => s.cantidad_usuarios },
  {
    clave: "estado",
    titulo: "Estado",
    celda: (s) => {
      const e = estadoSucursal(s);
      return <Insignia tono={e.tono}>{e.texto}</Insignia>;
    },
  },
];

/** Sucursales y campañas de la óptica (sucursales.administrar). */
export default function SucursalesPage() {
  const { puede } = useSesion();
  const [tipo, setTipo] = useState<TipoSucursal | "">("");
  const [estado, setEstado] = useState<EstadoFiltro>("activos");
  if (!puede("sucursales.administrar")) return <SinAcceso seccion="Sucursales y campañas" />;

  return (
    <>
      <EncabezadoPagina
        titulo="Sucursales y campañas"
        migas={[{ texto: "Inicio", href: "/sistema" }, { texto: "Administración", href: "/sistema/administracion" }, { texto: "Sucursales y campañas" }]}
        descripcion={<>Una campaña funciona como otra sucursal; cuando termina, deja de poder elegirse para trabajar.</>}
        acciones={<><Link href="/sistema/administracion/sucursales/nueva" className="btn btn-principal">
          Nueva sucursal o campaña
        </Link></>}
      />
      <div className="barra-filtros" role="group" aria-label="Filtros del listado">
        <label>
          <span>Tipo</span>
          <select value={tipo} onChange={(e) => setTipo(e.target.value as TipoSucursal | "")}>
            <option value="">Todos</option>
            <option value="sucursal">Sucursales</option>
            <option value="campana">Campañas</option>
          </select>
        </label>
        <label>
          <span>Estado</span>
          <select value={estado} onChange={(e) => setEstado(e.target.value as EstadoFiltro)}>
            <option value="activos">Activas</option>
            <option value="inactivos">Inactivas</option>
            <option value="todos">Todas</option>
          </select>
        </label>
      </div>
      <TablaDatos<Sucursal>
        ruta="/sucursales"
        etiqueta="Sucursales y campañas"
        columnas={COLUMNAS}
        claveFila={(s) => s.id}
        buscador="Nombre o dirección"
        ordenInicial={{ columna: "tipo", direccion: "asc" }}
        filtros={{ tipo: tipo || undefined, estado }}
        vacio={{ titulo: "No hay sucursales con estos filtros" }}
      />
    </>
  );
}
