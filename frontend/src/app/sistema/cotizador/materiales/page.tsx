"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { FormularioMaterial } from "@/components/cotizador/Formularios";
import { NavCotizador } from "@/components/cotizador/NavCotizador";
import { SinAcceso } from "@/components/sistema/SinAcceso";
import { useSesion } from "@/components/sistema/SesionProvider";
import { Insignia } from "@/components/ui/Insignia";
import { TablaDatos, type Columna } from "@/components/ui/TablaDatos";
import { api } from "@/lib/api";
import { PERMISO_ADMINISTRAR, PERMISO_USAR, type MaterialListado, type OpcionesCotizador } from "@/lib/cotizador";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";

type EstadoFiltro = "activos" | "inactivos" | "todos";

/**
 * Materiales de cristal con su tabla de precios. Búsqueda en el servidor (miles de materiales): por el
 * inicio del código o por palabras del nombre, sin tildes. Quien solo cotiza ve los activos, sin editar.
 */
export default function MaterialesPage() {
  const router = useRouter();
  const { puede } = useSesion();
  const [opciones, setOpciones] = useState<OpcionesCotizador>({ tipo_lente: [], tratamiento: [] });
  const [tipoLenteId, setTipoLenteId] = useState("");
  const [tratamientoId, setTratamientoId] = useState("");
  const [estado, setEstado] = useState<EstadoFiltro>("activos");
  const [sinTarifas, setSinTarifas] = useState(false);
  const [nuevo, setNuevo] = useState(false);
  const permitido = puede(PERMISO_USAR, PERMISO_ADMINISTRAR);
  const administrar = puede(PERMISO_ADMINISTRAR);

  useEffect(() => {
    if (!permitido) return;
    api
      .get<OpcionesCotizador>("/cotizador/opciones")
      .then(setOpciones)
      .catch(() => undefined);
  }, [permitido]);

  if (!permitido) return <SinAcceso seccion="Materiales del cotizador" />;

  const columnas: Columna<MaterialListado>[] = [
    { clave: "codigo", sinCorte: true, titulo: "Código", ordenable: true, celda: (m) => <strong>{m.codigo}</strong> },
    { clave: "nombre", titulo: "Nombre", ordenable: true, celda: (m) => <Link href={`/sistema/cotizador/materiales/${m.id}`}>{m.nombre}</Link> },
    { clave: "tipo_lente", prioridad: "secundaria", titulo: "Tipo de lente", celda: (m) => m.tipo_lente ?? "—" },
    { clave: "tratamiento", prioridad: "secundaria", titulo: "Tratamiento", celda: (m) => m.tratamiento ?? "—" },
    {
      clave: "tarifas_vigentes",
      titulo: "Tarifas vigentes",
      alinear: "derecha",
      celda: (m) => (m.tarifas_vigentes > 0 ? m.tarifas_vigentes : <Insignia tono="atencion">Sin precios</Insignia>),
    },
    ...(administrar
      ? [{ clave: "estado", titulo: "Estado", celda: (m: MaterialListado) => <Insignia tono={m.activo ? "exito" : "neutro"}>{m.activo ? "Activo" : "Inactivo"}</Insignia> }]
      : []),
  ];

  return (
    <>
      <EncabezadoPagina
        titulo="Materiales y precios"
        migas={[{ texto: "Inicio", href: "/sistema" }, { texto: "Cotizador", href: "/sistema/cotizador" }, { texto: "Materiales y precios" }]}
        descripcion={<>Cada material tiene su tabla de precios por rangos de esfera y cilindro. Abre un material para ver o editar sus tarifas.</>}
      />
      <NavCotizador />

      {nuevo && (
        <div className="tarjeta">
          <h2 className="subtitulo-formulario">Nuevo material</h2>
          <FormularioMaterial
            material={null}
            opciones={opciones}
            alCancelar={() => setNuevo(false)}
            alGuardar={(m) => router.push(`/sistema/cotizador/materiales/${m.id}`)}
          />
        </div>
      )}

      <TablaDatos<MaterialListado>
        panelFiltros={
          <div className="barra-filtros" role="group" aria-label="Filtros">
            <label>
              <span>Tipo de lente</span>
              <select value={tipoLenteId} onChange={(e) => setTipoLenteId(e.target.value)}>
                <option value="">Todos</option>
                {opciones.tipo_lente.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.nombre}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Tratamiento</span>
              <select value={tratamientoId} onChange={(e) => setTratamientoId(e.target.value)}>
                <option value="">Todos</option>
                {opciones.tratamiento.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.nombre}
                  </option>
                ))}
              </select>
            </label>
            {administrar && (
              <label>
                <span>Estado</span>
                <select value={estado} onChange={(e) => setEstado(e.target.value as EstadoFiltro)}>
                  <option value="activos">Activos</option>
                  <option value="inactivos">Inactivos</option>
                  <option value="todos">Todos</option>
                </select>
              </label>
            )}
            <label className="casilla self-fin">
              <input type="checkbox" checked={sinTarifas} onChange={(e) => setSinTarifas(e.target.checked)} />
              Solo sin precios vigentes
            </label>
          </div>
        }
        ruta="/cotizador/materiales"
        etiqueta="Materiales"
        columnas={columnas}
        claveFila={(m) => m.id}
        buscador="Código o nombre"
        ordenInicial={{ columna: "codigo", direccion: "asc" }}
        filtros={{
          tipoLenteId: tipoLenteId || undefined,
          tratamientoId: tratamientoId || undefined,
          estado: administrar ? estado : undefined,
          sinTarifas: sinTarifas || undefined,
        }}
        vacio={{ titulo: "No hay materiales", descripcion: administrar ? "Créalos uno por uno o súbelos con la carga masiva." : undefined }}
        acciones={
          administrar ? (
            <button type="button" className="btn btn-principal" onClick={() => setNuevo(true)}>
              Nuevo material
            </button>
          ) : undefined
        }
      />
    </>
  );
}
