"use client";

import Link from "next/link";
import { useState } from "react";
import { SinAcceso } from "@/components/sistema/SinAcceso";
import { useSesion } from "@/components/sistema/SesionProvider";
import { useAvisos } from "@/components/ui/Avisos";
import { Campo, useFormulario, type Errores } from "@/components/ui/Formulario";
import { Insignia } from "@/components/ui/Insignia";
import { ModalConfirmacion } from "@/components/ui/ModalConfirmacion";
import { TablaDatos, type Columna } from "@/components/ui/TablaDatos";
import { api } from "@/lib/api";
import { PERMISO_ADMINISTRAR_CAJA as PERMISO_ADMINISTRAR, type TipoEgreso } from "@/lib/caja";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";

type EstadoFiltro = "activos" | "inactivos" | "todos";

/**
 * Tipos de egreso de caja (catálogo editable de cada óptica, H9). La lista real está pendiente de la dueña.
 * Nada se borra: un tipo desactivado deja de ofrecerse, y los egresos ya registrados lo conservan.
 */
export default function TiposEgresoPage() {
  const { puede } = useSesion();
  const avisos = useAvisos();
  const [estado, setEstado] = useState<EstadoFiltro>("activos");
  const [editando, setEditando] = useState<{ fila: TipoEgreso | null } | null>(null);
  const [cambiando, setCambiando] = useState<TipoEgreso | null>(null);
  const [recargar, setRecargar] = useState(0);
  if (!puede(PERMISO_ADMINISTRAR)) return <SinAcceso seccion="Tipos de egreso" />;

  const columnas: Columna<TipoEgreso>[] = [
    { clave: "nombre", titulo: "Nombre", ordenable: true, celda: (f) => <strong>{f.nombre}</strong> },
    { clave: "cantidad_egresos", titulo: "Egresos registrados", alinear: "derecha", celda: (f) => f.cantidad_egresos },
    { clave: "estado", titulo: "Estado", celda: (f) => <Insignia tono={f.activo ? "exito" : "neutro"}>{f.activo ? "Activo" : "Inactivo"}</Insignia> },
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
      <Link href="/sistema/administracion" className="enlace-volver">
        ← Administración
      </Link>
      <EncabezadoPagina
        titulo="Tipos de egreso"
        migas={[{ texto: "Inicio", href: "/sistema" }, { texto: "Administración", href: "/sistema/administracion" }, { texto: "Tipos de egreso" }]}
        descripcion={<>Conceptos que se eligen al registrar un egreso de caja (gastos menores, compra de insumos…).</>}
      />

      {editando && (
        <div className="tarjeta">
          <h2 className="subtitulo-formulario">{editando.fila ? "Editar tipo de egreso" : "Nuevo tipo de egreso"}</h2>
          <FormularioTipo
            key={editando.fila?.id ?? "nuevo"}
            fila={editando.fila}
            alCancelar={() => setEditando(null)}
            alGuardar={(m) => {
              setEditando(null);
              setRecargar((n) => n + 1);
              avisos.mostrar({ tipo: "exito", mensaje: `Se guardó «${m.nombre}».` });
            }}
          />
        </div>
      )}
      <div className="barra-filtros" role="group" aria-label="Filtros">
        <label>
          <span>Estado</span>
          <select value={estado} onChange={(e) => setEstado(e.target.value as EstadoFiltro)}>
            <option value="activos">Activos</option>
            <option value="inactivos">Inactivos</option>
            <option value="todos">Todos</option>
          </select>
        </label>
      </div>
      <TablaDatos<TipoEgreso>
        ruta="/tipos-egreso"
        etiqueta="Tipos de egreso"
        columnas={columnas}
        claveFila={(f) => f.id}
        buscador="Buscar por nombre"
        ordenInicial={{ columna: "nombre", direccion: "asc" }}
        filtros={{ estado }}
        recargar={recargar}
        vacio={{ titulo: estado === "inactivos" ? "No hay tipos de egreso inactivos" : "No hay tipos de egreso registrados", descripcion: "Agrega los conceptos de gasto de tu óptica." }}
        acciones={
          <button type="button" className="btn btn-principal" onClick={() => setEditando({ fila: null })}>
            Agregar
          </button>
        }
      />

      <ModalConfirmacion
        abierto={cambiando !== null}
        titulo={cambiando?.activo ? `¿Desactivar «${cambiando?.nombre}»?` : `¿Reactivar «${cambiando?.nombre}»?`}
        textoConfirmar={cambiando?.activo ? "Desactivar" : "Reactivar"}
        peligro={!!cambiando?.activo}
        alCancelar={() => setCambiando(null)}
        alConfirmar={async () => {
          if (!cambiando) return;
          await api.patch(`/tipos-egreso/${cambiando.id}/estado`, { activo: !cambiando.activo });
          avisos.mostrar({ tipo: "exito", mensaje: cambiando.activo ? `«${cambiando.nombre}» desactivado.` : `«${cambiando.nombre}» reactivado.` });
          setCambiando(null);
          setRecargar((n) => n + 1);
        }}
      >
        <p className="m-0">
          {cambiando?.activo
            ? `Ya no se ofrecerá al registrar egresos. Los ${cambiando.cantidad_egresos} egreso(s) registrados con este tipo lo conservan.`
            : "Volverá a ofrecerse al registrar egresos."}
        </p>
      </ModalConfirmacion>
    </>
  );
}

function FormularioTipo({ fila, alGuardar, alCancelar }: { fila: TipoEgreso | null; alGuardar: (m: TipoEgreso) => void; alCancelar: () => void }) {
  const f = useFormulario<{ nombre: string }>({
    inicial: { nombre: fila?.nombre ?? "" },
    validar: (v) => {
      const e: Errores<{ nombre: string }> = {};
      if (!v.nombre.trim()) e.nombre = "El nombre es obligatorio";
      return e;
    },
    alEnviar: async (v) => {
      alGuardar(fila ? await api.patch<TipoEgreso>(`/tipos-egreso/${fila.id}`, { nombre: v.nombre }) : await api.post<TipoEgreso>("/tipos-egreso", { nombre: v.nombre }));
    },
  });
  return (
    <form className="formulario-grilla" onSubmit={f.enviar} noValidate>
      <Campo etiqueta="Nombre" error={f.errores.nombre} requerido>
        <input value={f.valores.nombre} onChange={(e) => f.cambiar("nombre", e.target.value)} maxLength={60} autoFocus />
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
