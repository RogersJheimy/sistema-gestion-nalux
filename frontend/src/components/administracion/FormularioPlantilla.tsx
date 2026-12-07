"use client";

import { useEffect, useState } from "react";
import { EstadoCarga, EstadoError } from "@/components/ui/Estados";
import { Campo, useFormulario } from "@/components/ui/Formulario";
import { api, mensajeDeError } from "@/lib/api";
import type { GrupoPermisos, Plantilla } from "@/lib/administracion";
import { CasillasPermisos } from "./CasillasPermisos";

type Datos = { nombre: string; descripcion: string; permisos: string[] };

type Props = { plantilla?: Plantilla; alGuardar: (p: Plantilla) => void; alCancelar: () => void };

/** Crear o editar una plantilla de rol: nombre, descripción y casillas agrupadas por módulo. */
export function FormularioPlantilla({ plantilla, alGuardar, alCancelar }: Props) {
  const [grupos, setGrupos] = useState<GrupoPermisos[] | null>(null);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [reintento, setReintento] = useState(0);

  useEffect(() => {
    setErrorCarga(null);
    api
      .get<GrupoPermisos[]>("/permisos")
      .then(setGrupos)
      .catch((e) => setErrorCarga(mensajeDeError(e)));
  }, [reintento]);

  const f = useFormulario<Datos>({
    inicial: { nombre: plantilla?.nombre ?? "", descripcion: plantilla?.descripcion ?? "", permisos: plantilla?.permisos ?? [] },
    validar: (v) => ({ nombre: v.nombre.trim() ? undefined : "El nombre es obligatorio" }),
    alEnviar: async (v) => {
      const cuerpo = { nombre: v.nombre, descripcion: v.descripcion.trim() || null, permisos: v.permisos };
      const r = plantilla ? await api.patch<Plantilla>(`/plantillas/${plantilla.id}`, cuerpo) : await api.post<Plantilla>("/plantillas", cuerpo);
      alGuardar(r);
    },
  });

  if (errorCarga) return <EstadoError mensaje={errorCarga} alReintentar={() => setReintento((n) => n + 1)} />;
  if (!grupos) return <EstadoCarga />;

  return (
    <form className="formulario-grilla" onSubmit={f.enviar} noValidate>
      <Campo etiqueta="Nombre" error={f.errores.nombre} requerido>
        <input value={f.valores.nombre} onChange={(e) => f.cambiar("nombre", e.target.value)} maxLength={80} />
      </Campo>
      <Campo etiqueta="Descripción" error={f.errores.descripcion} className="campo-doble">
        <input value={f.valores.descripcion} onChange={(e) => f.cambiar("descripcion", e.target.value)} maxLength={200} />
      </Campo>
      <div className="campo-ancho">
        <h3 className="subtitulo-formulario">Casillas que premarca</h3>
        <CasillasPermisos grupos={grupos} marcados={f.valores.permisos} alCambiar={(p) => f.cambiar("permisos", p)} error={f.errores.permisos} />
      </div>
      <div className="formulario-pie">
        {f.errorGeneral && (
          <p className="mensaje-error" role="alert">
            {f.errorGeneral}
          </p>
        )}
        {plantilla && (
          <p className="texto-suave" style={{ margin: 0, fontSize: 14 }}>
            Los cambios solo se usarán al crear usuarios nuevos; los usuarios ya creados conservan sus permisos.
          </p>
        )}
        <div className="botones-fila">
          <button type="submit" className="btn btn-principal" disabled={f.enviando}>
            {f.enviando ? "Guardando…" : plantilla ? "Guardar cambios" : "Crear plantilla"}
          </button>
          <button type="button" className="btn btn-borde" onClick={alCancelar} disabled={f.enviando}>
            Cancelar
          </button>
        </div>
      </div>
    </form>
  );
}
