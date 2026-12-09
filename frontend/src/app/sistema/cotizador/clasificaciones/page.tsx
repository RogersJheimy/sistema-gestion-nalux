"use client";

import { useId, useState, type KeyboardEvent } from "react";
import { NavCotizador } from "@/components/cotizador/NavCotizador";
import { SinAcceso } from "@/components/sistema/SinAcceso";
import { useSesion } from "@/components/sistema/SesionProvider";
import { useAvisos } from "@/components/ui/Avisos";
import { Campo, useFormulario, type Errores } from "@/components/ui/Formulario";
import { Insignia } from "@/components/ui/Insignia";
import { ModalConfirmacion } from "@/components/ui/ModalConfirmacion";
import { TablaDatos, type Columna } from "@/components/ui/TablaDatos";
import { api } from "@/lib/api";
import {
  NOMBRE_CLASIFICACION,
  NOMBRE_CLASIFICACION_PLURAL,
  PERMISO_ADMINISTRAR,
  TIPOS_CLASIFICACION,
  type Clasificacion,
  type TipoClasificacion,
} from "@/lib/cotizador";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";

type EstadoFiltro = "activos" | "inactivos" | "todos";

/**
 * Clasificación de los materiales (catálogo editable de cada óptica): tipos de lente y tratamientos.
 * Nada se borra: una clasificación desactivada deja de ofrecerse, pero los materiales la conservan.
 */
export default function ClasificacionesPage() {
  const { puede } = useSesion();
  const avisos = useAvisos();
  const idPestanas = useId();
  const [tipo, setTipo] = useState<TipoClasificacion>("tipo_lente");
  const [estado, setEstado] = useState<EstadoFiltro>("activos");
  const [editando, setEditando] = useState<{ fila: Clasificacion | null } | null>(null);
  const [cambiando, setCambiando] = useState<Clasificacion | null>(null);
  const [recargar, setRecargar] = useState(0);
  if (!puede(PERMISO_ADMINISTRAR)) return <SinAcceso seccion="Clasificaciones del cotizador" />;

  function elegir(t: TipoClasificacion) {
    setTipo(t);
    setEditando(null);
  }
  function mover(e: KeyboardEvent<HTMLButtonElement>) {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const siguiente = TIPOS_CLASIFICACION.find((t) => t !== tipo)!;
    elegir(siguiente);
    document.getElementById(`${idPestanas}-${siguiente}`)?.focus();
  }

  const columnas: Columna<Clasificacion>[] = [
    { clave: "nombre", titulo: "Nombre", ordenable: true, celda: (f) => <strong>{f.nombre}</strong> },
    { clave: "cantidad_materiales", titulo: "Materiales", alinear: "derecha", celda: (f) => f.cantidad_materiales },
    { clave: "estado", titulo: "Estado", celda: (f) => <Insignia tono={f.activo ? "exito" : "neutro"}>{f.activo ? "Activa" : "Inactiva"}</Insignia> },
    {
      clave: "acciones",
      titulo: "Acciones",
      celda: (f) => (
        <div className="botones-fila">
          <button type="button" className="btn btn-borde btn-compacto" onClick={() => setEditando({ fila: f })}>
            Editar
          </button>
          <button type="button" className="btn btn-borde btn-compacto" onClick={() => setCambiando(f)}>
            {f.activo ? "Desactivar" : "Reactivar"}
          </button>
        </div>
      ),
    },
  ];

  return (
    <>
      <EncabezadoPagina
        titulo="Clasificaciones"
        migas={[{ texto: "Inicio", href: "/sistema" }, { texto: "Cotizador", href: "/sistema/cotizador" }, { texto: "Clasificaciones" }]}
        descripcion={<>Tipos de lente y tratamientos para agrupar y filtrar los materiales. Son de tu óptica y opcionales en cada material.</>}
      />
      <NavCotizador />

      <div className="pestanas pestanas-secundarias" role="tablist" aria-label="Clasificaciones">
        {TIPOS_CLASIFICACION.map((t) => (
          <button
            key={t}
            id={`${idPestanas}-${t}`}
            type="button"
            role="tab"
            aria-selected={tipo === t}
            aria-controls={`${idPestanas}-panel`}
            tabIndex={tipo === t ? 0 : -1}
            className="pestana"
            onClick={() => elegir(t)}
            onKeyDown={mover}
          >
            {NOMBRE_CLASIFICACION_PLURAL[t]}
          </button>
        ))}
      </div>

      <section id={`${idPestanas}-panel`} role="tabpanel" aria-labelledby={`${idPestanas}-${tipo}`} className="pila">
        {editando && (
          <div className="tarjeta">
            <h2 className="subtitulo-formulario">{editando.fila ? "Editar clasificación" : `Nuevo: ${NOMBRE_CLASIFICACION[tipo].toLowerCase()}`}</h2>
            <FormularioClasificacion
              key={`${tipo}-${editando.fila?.id ?? "nueva"}`}
              tipo={tipo}
              fila={editando.fila}
              alCancelar={() => setEditando(null)}
              alGuardar={(c) => {
                setEditando(null);
                setRecargar((n) => n + 1);
                avisos.mostrar({ tipo: "exito", mensaje: `Se guardó «${c.nombre}».` });
              }}
            />
          </div>
        )}
        <div className="barra-filtros" role="group" aria-label="Filtros">
          <label>
            <span>Estado</span>
            <select value={estado} onChange={(e) => setEstado(e.target.value as EstadoFiltro)}>
              <option value="activos">Activas</option>
              <option value="inactivos">Inactivas</option>
              <option value="todos">Todas</option>
            </select>
          </label>
        </div>
        <TablaDatos<Clasificacion>
          key={tipo}
          ruta="/cotizador/clasificaciones"
          etiqueta={NOMBRE_CLASIFICACION_PLURAL[tipo]}
          columnas={columnas}
          claveFila={(f) => f.id}
          buscador="Buscar por nombre"
          ordenInicial={{ columna: "nombre", direccion: "asc" }}
          filtros={{ estado, tipo }}
          recargar={recargar}
          vacio={{ titulo: `No hay ${NOMBRE_CLASIFICACION_PLURAL[tipo].toLowerCase()} ${estado === "inactivos" ? "inactivos" : "registrados"}` }}
          acciones={
            <button type="button" className="btn btn-principal" onClick={() => setEditando({ fila: null })}>
              Agregar
            </button>
          }
        />
      </section>

      <ModalConfirmacion
        abierto={cambiando !== null}
        titulo={cambiando?.activo ? `¿Desactivar «${cambiando?.nombre}»?` : `¿Reactivar «${cambiando?.nombre}»?`}
        textoConfirmar={cambiando?.activo ? "Desactivar" : "Reactivar"}
        peligro={!!cambiando?.activo}
        alCancelar={() => setCambiando(null)}
        alConfirmar={async () => {
          if (!cambiando) return;
          await api.patch(`/cotizador/clasificaciones/${cambiando.id}/estado`, { activo: !cambiando.activo });
          avisos.mostrar({ tipo: "exito", mensaje: cambiando.activo ? `«${cambiando.nombre}» desactivada.` : `«${cambiando.nombre}» reactivada.` });
          setCambiando(null);
          setRecargar((n) => n + 1);
        }}
      >
        <p className="m-0">
          {cambiando?.activo
            ? `Ya no se ofrecerá al registrar materiales. Los ${cambiando.cantidad_materiales} material(es) que la usan la conservan.`
            : "Volverá a ofrecerse al registrar materiales."}
        </p>
      </ModalConfirmacion>
    </>
  );
}

function FormularioClasificacion({
  tipo,
  fila,
  alGuardar,
  alCancelar,
}: {
  tipo: TipoClasificacion;
  fila: Clasificacion | null;
  alGuardar: (c: Clasificacion) => void;
  alCancelar: () => void;
}) {
  const f = useFormulario<{ nombre: string }>({
    inicial: { nombre: fila?.nombre ?? "" },
    validar: (v) => {
      const e: Errores<{ nombre: string }> = {};
      if (!v.nombre.trim()) e.nombre = "El nombre es obligatorio";
      return e;
    },
    alEnviar: async (v) => {
      alGuardar(
        fila
          ? await api.patch<Clasificacion>(`/cotizador/clasificaciones/${fila.id}`, { nombre: v.nombre })
          : await api.post<Clasificacion>("/cotizador/clasificaciones", { tipo, nombre: v.nombre }),
      );
    },
  });
  return (
    <form className="formulario-grilla" onSubmit={f.enviar} noValidate>
      <Campo etiqueta="Nombre" error={f.errores.nombre} requerido>
        <input value={f.valores.nombre} onChange={(e) => f.cambiar("nombre", e.target.value)} maxLength={80} autoFocus />
      </Campo>
      <div className="formulario-pie">
        {f.errorGeneral && (
          <p className="mensaje-error" role="alert">
            {f.errorGeneral}
          </p>
        )}
        <div className="botones-fila">
          <button type="submit" className="btn btn-principal" disabled={f.enviando}>
            {f.enviando ? "Guardando…" : fila ? "Guardar cambios" : "Agregar"}
          </button>
          <button type="button" className="btn btn-borde" onClick={alCancelar} disabled={f.enviando}>
            Cancelar
          </button>
        </div>
      </div>
    </form>
  );
}
