"use client";

import Link from "next/link";
import { useState } from "react";
import { SinAcceso } from "@/components/sistema/SinAcceso";
import { useSesion } from "@/components/sistema/SesionProvider";
import { Insignia } from "@/components/ui/Insignia";
import { TablaDatos, type Columna } from "@/components/ui/TablaDatos";
import type { EstadoFiltro, Plantilla } from "@/lib/administracion";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";

const COLUMNAS: Columna<Plantilla>[] = [
  {
    clave: "nombre",
    titulo: "Plantilla",
    ordenable: true,
    celda: (p) => (
      <Link href={`/sistema/administracion/plantillas/${p.id}`} className="enlace-fila">
        {p.nombre}
      </Link>
    ),
  },
  { clave: "descripcion", titulo: "Descripción", celda: (p) => p.descripcion ?? "—" },
  { clave: "permisos", titulo: "Casillas", alinear: "derecha", celda: (p) => p.permisos.length },
  { clave: "usuarios", titulo: "Usuarios activos", alinear: "derecha", celda: (p) => p.cantidad_usuarios },
  { clave: "estado", titulo: "Estado", celda: (p) => <Insignia tono={p.activo ? "exito" : "neutro"}>{p.activo ? "Activa" : "Desactivada"}</Insignia> },
];

/** Plantillas de rol (usuarios.administrar): solo premarcan casillas al crear un usuario. */
export default function PlantillasPage() {
  const { puede } = useSesion();
  const [estado, setEstado] = useState<EstadoFiltro>("activos");
  if (!puede("usuarios.administrar")) return <SinAcceso seccion="Plantillas de rol" />;

  return (
    <>
      <EncabezadoPagina
        titulo="Plantillas de rol"
        migas={[{ texto: "Inicio", href: "/sistema" }, { texto: "Administración", href: "/sistema/administracion" }, { texto: "Plantillas de rol" }]}
        descripcion={<>Cambiar una plantilla no cambia a los usuarios ya creados: sus permisos se guardan en cada usuario.</>}
        acciones={<><Link href="/sistema/administracion/plantillas/nueva" className="btn btn-principal">
          Nueva plantilla
        </Link></>}
      />
      <div className="barra-filtros" role="group" aria-label="Filtros del listado">
        <label>
          <span>Estado</span>
          <select value={estado} onChange={(e) => setEstado(e.target.value as EstadoFiltro)}>
            <option value="activos">Activas</option>
            <option value="inactivos">Desactivadas</option>
            <option value="todos">Todas</option>
          </select>
        </label>
      </div>
      <TablaDatos<Plantilla>
        ruta="/plantillas"
        etiqueta="Plantillas de rol"
        columnas={COLUMNAS}
        claveFila={(p) => p.id}
        buscador="Nombre o descripción"
        ordenInicial={{ columna: "nombre", direccion: "asc" }}
        filtros={{ estado }}
        vacio={{ titulo: "No hay plantillas", descripcion: "Crea una con «Nueva plantilla»." }}
      />
    </>
  );
}
