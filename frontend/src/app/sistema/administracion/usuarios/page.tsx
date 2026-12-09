"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { SinAcceso } from "@/components/sistema/SinAcceso";
import { useSesion } from "@/components/sistema/SesionProvider";
import { Avatar } from "@/components/ui/Avatar";
import { Insignia } from "@/components/ui/Insignia";
import { TablaDatos, type Columna } from "@/components/ui/TablaDatos";
import { api, type Pagina } from "@/lib/api";
import { fechaHora, type EstadoFiltro, type Plantilla, type Sucursal, type UsuarioListado } from "@/lib/administracion";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";

const COLUMNAS: Columna<UsuarioListado>[] = [
  {
    clave: "nombre_completo",
    titulo: "Nombre",
    ordenable: true,
    celda: (u) => (
      <span className="celda-persona">
        <Avatar nombre={u.nombre_completo} tamano="sm" />
        <span className="celda-persona-texto">
          <Link href={`/sistema/administracion/usuarios/${u.id}`} className="enlace-fila">
            {u.nombre_completo}
          </Link>
          <span className="celda-persona-detalle">{u.correo}</span>
        </span>
      </span>
    ),
  },
  { clave: "nombre_usuario", sinCorte: true, titulo: "Usuario", ordenable: true, celda: (u) => u.nombre_usuario ?? "—" },
  {
    clave: "plantilla",
    titulo: "Rol",
    ordenable: true,
    celda: (u) => (u.es_administrador_general ? <Insignia tono="dorado">Administrador general</Insignia> : (u.plantilla ?? "Personalizado")),
  },
  { clave: "sucursales", prioridad: "terciaria", titulo: "Sucursales", celda: (u) => (u.sucursales.length ? u.sucursales.map((s) => s.nombre).join(", ") : "—") },
  { clave: "ultimo_ingreso_en", prioridad: "secundaria", sinCorte: true, titulo: "Último ingreso", ordenable: true, celda: (u) => fechaHora(u.ultimo_ingreso_en) },
  { clave: "estado", titulo: "Estado", celda: (u) => <Insignia tono={u.activo ? "exito" : "neutro"}>{u.activo ? "Activo" : "Inactivo"}</Insignia> },
];

/** Listado de usuarios de la óptica (usuarios.administrar), con búsqueda y filtros en el servidor. */
export default function UsuariosPage() {
  const { puede } = useSesion();
  const permitido = puede("usuarios.administrar");
  const [estado, setEstado] = useState<EstadoFiltro>("activos");
  const [plantillaId, setPlantillaId] = useState("");
  const [sucursalId, setSucursalId] = useState("");
  const [plantillas, setPlantillas] = useState<Plantilla[]>([]);
  const [sucursales, setSucursales] = useState<Sucursal[]>([]);

  useEffect(() => {
    if (!permitido) return;
    api.get<Pagina<Plantilla>>("/plantillas", { consulta: { estado: "todos", tamano: 100 } }).then((r) => setPlantillas(r.datos)).catch(() => setPlantillas([]));
    api.get<Pagina<Sucursal>>("/sucursales", { consulta: { estado: "todos", tamano: 100 } }).then((r) => setSucursales(r.datos)).catch(() => setSucursales([]));
  }, [permitido]);

  if (!permitido) return <SinAcceso seccion="Usuarios" />;

  return (
    <>
      <EncabezadoPagina
        titulo="Usuarios"
        migas={[{ texto: "Inicio", href: "/sistema" }, { texto: "Administración", href: "/sistema/administracion" }, { texto: "Usuarios" }]}
        acciones={<><Link href="/sistema/administracion/usuarios/nuevo" className="btn btn-principal">
          Nuevo usuario
        </Link></>}
      />

      <TablaDatos<UsuarioListado>
        panelFiltros={
          <div className="barra-filtros" role="group" aria-label="Filtros del listado">
            <label>
              <span>Plantilla</span>
              <select value={plantillaId} onChange={(e) => setPlantillaId(e.target.value)}>
                <option value="">Todas</option>
                {plantillas.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nombre}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Sucursal</span>
              <select value={sucursalId} onChange={(e) => setSucursalId(e.target.value)}>
                <option value="">Todas</option>
                {sucursales.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nombre}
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
        ruta="/usuarios"
        etiqueta="Usuarios"
        columnas={COLUMNAS}
        claveFila={(u) => u.id}
        buscador="Nombre, correo o usuario"
        ordenInicial={{ columna: "nombre_completo", direccion: "asc" }}
        filtros={{ estado, plantillaId: plantillaId || undefined, sucursalId: sucursalId || undefined }}
        vacio={{ titulo: estado === "inactivos" ? "No hay usuarios inactivos" : "No hay usuarios con estos filtros" }}
      />
    </>
  );
}
