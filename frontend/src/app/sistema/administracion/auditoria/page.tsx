"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { SinAcceso } from "@/components/sistema/SinAcceso";
import { useSesion } from "@/components/sistema/SesionProvider";
import { Insignia } from "@/components/ui/Insignia";
import { TablaDatos, type Columna } from "@/components/ui/TablaDatos";
import { api } from "@/lib/api";
import { fechaHora, NOMBRE_ACCION, NOMBRE_ENTIDAD, type RegistroAuditoria } from "@/lib/administracion";

type Filtros = { usuarios: { id: string; nombre_completo: string; activo: boolean }[]; entidades: string[]; acciones: string[] };

const accion = (a: string) => NOMBRE_ACCION[a] ?? a;
const entidad = (e: string) => NOMBRE_ENTIDAD[e] ?? e;

const COLUMNAS: Columna<RegistroAuditoria>[] = [
  { clave: "creado_en", sinCorte: true, titulo: "Fecha y hora", ordenable: true, celda: (r) => fechaHora(r.creado_en) },
  { clave: "usuario", titulo: "Quién", celda: (r) => r.usuario ?? "—" },
  {
    clave: "accion",
    titulo: "Qué hizo",
    celda: (r) => <Insignia tono={r.accion === "ingreso_fallido" ? "error" : r.accion === "desactivar" ? "atencion" : "neutro"}>{accion(r.accion)}</Insignia>,
  },
  {
    clave: "entidad", prioridad: "secundaria",
    titulo: "Sobre",
    celda: (r) => (
      <span>
        {entidad(r.entidad)}
        {r.entidad_nombre ? <span className="texto-suave">: {r.entidad_nombre}</span> : null}
      </span>
    ),
  },
  { clave: "detalle", titulo: "Detalle", celda: (r) => <Detalle detalle={r.detalle} /> },
];

/** Detalle del registro (qué cambió, IP, filtros de una exportación…), plegado por defecto. */
function Detalle({ detalle }: { detalle: Record<string, unknown> }) {
  const claves = Object.keys(detalle ?? {});
  if (claves.length === 0) return <span className="texto-suave">—</span>;
  return (
    <details className="detalle-auditoria">
      <summary>Ver ({claves.join(", ")})</summary>
      <pre>{JSON.stringify(detalle, null, 2)}</pre>
    </details>
  );
}

/** Visor de auditoría (auditoria.ver): quién hizo qué y cuándo. Solo lectura. */
export default function AuditoriaPage() {
  const { puede } = useSesion();
  const permitido = puede("auditoria.ver");
  const [opciones, setOpciones] = useState<Filtros>({ usuarios: [], entidades: [], acciones: [] });
  const [usuarioId, setUsuarioId] = useState("");
  const [tipoEntidad, setTipoEntidad] = useState("");
  const [tipoAccion, setTipoAccion] = useState("");
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  /** Historial de un registro (enlace "Ver historial" de un usuario): ?entidadId=<uuid>. */
  const [entidadId, setEntidadId] = useState("");

  useEffect(() => {
    if (!permitido) return;
    const id = new URLSearchParams(window.location.search).get("entidadId") ?? "";
    if (/^[0-9a-f-]{36}$/i.test(id)) setEntidadId(id);
    api.get<Filtros>("/auditoria/filtros").then(setOpciones).catch(() => undefined);
  }, [permitido]);

  if (!permitido) return <SinAcceso seccion="Auditoría" />;

  return (
    <>
      <div className="pagina-encabezado">
        <div>
          <Link href="/sistema/administracion" className="enlace-volver">
            ← Administración
          </Link>
          <h1>Auditoría</h1>
          <p className="texto-suave subtitulo-pagina">
            Registro de lo que se hace en el sistema. No se puede editar ni borrar.
          </p>
        </div>
      </div>
      <TablaDatos<RegistroAuditoria>
        panelFiltros={
          <div className="barra-filtros" role="group" aria-label="Filtros de la auditoría">
            <label>
              <span>Usuario</span>
              <select value={usuarioId} onChange={(e) => setUsuarioId(e.target.value)}>
                <option value="">Todos</option>
                {opciones.usuarios.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.nombre_completo}
                    {!u.activo ? " (inactivo)" : ""}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Sobre</span>
              <select value={tipoEntidad} onChange={(e) => setTipoEntidad(e.target.value)}>
                <option value="">Todo</option>
                {opciones.entidades.map((e) => (
                  <option key={e} value={e}>
                    {entidad(e)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Acción</span>
              <select value={tipoAccion} onChange={(e) => setTipoAccion(e.target.value)}>
                <option value="">Todas</option>
                {opciones.acciones.map((a) => (
                  <option key={a} value={a}>
                    {accion(a)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Desde</span>
              <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} />
            </label>
            <label>
              <span>Hasta</span>
              <input type="date" value={hasta} min={desde || undefined} onChange={(e) => setHasta(e.target.value)} />
            </label>
            {entidadId && (
              <button type="button" className="btn btn-borde btn-compacto" onClick={() => setEntidadId("")}>
                Quitar filtro de registro
              </button>
            )}
          </div>
        }
        ruta="/auditoria"
        etiqueta="Registro de auditoría"
        columnas={COLUMNAS}
        claveFila={(r) => r.id}
        ordenInicial={{ columna: "creado_en", direccion: "desc" }}
        tamanoInicial={50}
        filtros={{
          usuarioId: usuarioId || undefined,
          entidad: tipoEntidad || undefined,
          accion: tipoAccion || undefined,
          desde: desde || undefined,
          hasta: hasta || undefined,
          entidadId: entidadId || undefined,
        }}
        vacio={{ titulo: "No hay registros con estos filtros" }}
      />
    </>
  );
}
