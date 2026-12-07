"use client";

import { Campo, useFormulario, type Errores } from "@/components/ui/Formulario";
import { api } from "@/lib/api";
import type { Sucursal, TipoSucursal } from "@/lib/administracion";

type Datos = { nombre: string; tipo: TipoSucursal; direccion: string; telefono: string; fechaInicio: string; fechaFin: string };

type Props = { sucursal?: Sucursal; alGuardar: (s: Sucursal) => void; alCancelar: () => void };

/**
 * Crear o editar una sucursal o campaña (sucursales.administrar).
 * Las fechas solo existen en las campañas (D5); una campaña con fecha de fin pasada deja de
 * elegirse como sucursal activa, pero sigue en la base y en los reportes (D16).
 */
export function FormularioSucursal({ sucursal, alGuardar, alCancelar }: Props) {
  const f = useFormulario<Datos>({
    inicial: {
      nombre: sucursal?.nombre ?? "",
      tipo: sucursal?.tipo ?? "sucursal",
      direccion: sucursal?.direccion ?? "",
      telefono: sucursal?.telefono ?? "",
      fechaInicio: sucursal?.fecha_inicio ?? "",
      fechaFin: sucursal?.fecha_fin ?? "",
    },
    validar: (v) => {
      const e: Errores<Datos> = {};
      if (!v.nombre.trim()) e.nombre = "El nombre es obligatorio";
      if (v.telefono.trim() && !/^(?=.*\d)[0-9+\- ]+$/.test(v.telefono.trim())) e.telefono = "Solo números, espacios, \"+\" y \"-\"";
      if (v.tipo === "campana" && v.fechaInicio && v.fechaFin && v.fechaFin < v.fechaInicio) e.fechaFin = "No puede ser anterior a la fecha de inicio";
      return e;
    },
    alEnviar: async (v) => {
      const campana = v.tipo === "campana";
      const cuerpo = {
        nombre: v.nombre,
        tipo: v.tipo,
        direccion: v.direccion.trim() || null,
        telefono: v.telefono.trim() || null,
        fechaInicio: campana ? v.fechaInicio || null : null,
        fechaFin: campana ? v.fechaFin || null : null,
      };
      const r = sucursal ? await api.patch<Sucursal>(`/sucursales/${sucursal.id}`, cuerpo) : await api.post<Sucursal>("/sucursales", cuerpo);
      alGuardar(r);
    },
  });
  const v = f.valores;

  return (
    <form className="formulario-grilla" onSubmit={f.enviar} noValidate>
      <Campo etiqueta="Tipo" error={f.errores.tipo} requerido>
        <select value={v.tipo} onChange={(e) => f.cambiar("tipo", e.target.value as TipoSucursal)}>
          <option value="sucursal">Sucursal</option>
          <option value="campana">Campaña</option>
        </select>
      </Campo>
      <Campo etiqueta="Nombre" error={f.errores.nombre} requerido>
        <input value={v.nombre} onChange={(e) => f.cambiar("nombre", e.target.value)} maxLength={120} />
      </Campo>
      <Campo etiqueta="Teléfono" error={f.errores.telefono}>
        <input type="tel" value={v.telefono} onChange={(e) => f.cambiar("telefono", e.target.value)} maxLength={30} />
      </Campo>
      <Campo etiqueta="Dirección" error={f.errores.direccion} className="campo-ancho">
        <input value={v.direccion} onChange={(e) => f.cambiar("direccion", e.target.value)} maxLength={300} />
      </Campo>
      {v.tipo === "campana" && (
        <>
          <Campo etiqueta="Fecha de inicio" error={f.errores.fechaInicio} ayuda="Opcional">
            <input type="date" value={v.fechaInicio} onChange={(e) => f.cambiar("fechaInicio", e.target.value)} />
          </Campo>
          <Campo etiqueta="Fecha de fin" error={f.errores.fechaFin} ayuda="Opcional. Después de esta fecha ya no se puede elegir para trabajar.">
            <input type="date" value={v.fechaFin} onChange={(e) => f.cambiar("fechaFin", e.target.value)} />
          </Campo>
        </>
      )}
      <div className="formulario-pie">
        {f.errorGeneral && (
          <p className="mensaje-error" role="alert">
            {f.errorGeneral}
          </p>
        )}
        <div className="botones-fila">
          <button type="submit" className="btn btn-principal" disabled={f.enviando}>
            {f.enviando ? "Guardando…" : sucursal ? "Guardar cambios" : v.tipo === "campana" ? "Crear campaña" : "Crear sucursal"}
          </button>
          <button type="button" className="btn btn-borde" onClick={alCancelar} disabled={f.enviando}>
            Cancelar
          </button>
        </div>
      </div>
    </form>
  );
}
