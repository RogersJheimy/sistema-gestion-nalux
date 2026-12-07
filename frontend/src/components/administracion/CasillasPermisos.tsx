"use client";

import { useId } from "react";
import type { GrupoPermisos } from "@/lib/administracion";

type Props = {
  grupos: GrupoPermisos[];
  marcados: string[];
  alCambiar: (marcados: string[]) => void;
  /** Permisos que no se pueden cambiar (p. ej. los que quien edita no tiene): se muestran deshabilitados. */
  bloqueados?: Set<string>;
  deshabilitado?: boolean;
  error?: string;
};

/**
 * Casillas de permisos agrupadas por módulo (U1): cada módulo con "marcar todo".
 * Solo interfaz: el backend valida que cada permiso exista y que quien guarda pueda otorgarlo.
 */
export function CasillasPermisos({ grupos, marcados, alCambiar, bloqueados, deshabilitado, error }: Props) {
  const id = useId();
  const marcado = new Set(marcados);
  const bloqueado = (codigo: string) => deshabilitado || !!bloqueados?.has(codigo);

  function alternar(codigo: string) {
    const nuevo = new Set(marcado);
    if (nuevo.has(codigo)) nuevo.delete(codigo);
    else nuevo.add(codigo);
    alCambiar([...nuevo]);
  }

  function alternarModulo(grupo: GrupoPermisos, todos: boolean) {
    const nuevo = new Set(marcado);
    for (const p of grupo.permisos) {
      if (bloqueado(p.codigo)) continue;
      if (todos) nuevo.add(p.codigo);
      else nuevo.delete(p.codigo);
    }
    alCambiar([...nuevo]);
  }

  return (
    <div className="casillas-grupos" aria-describedby={error ? `${id}-error` : undefined}>
      {grupos.map((grupo) => {
        const libres = grupo.permisos.filter((p) => !bloqueado(p.codigo));
        const todos = libres.length > 0 && libres.every((p) => marcado.has(p.codigo));
        return (
          <fieldset key={grupo.modulo} className="casillas-modulo">
            <legend>
              <label className="casilla casilla-modulo">
                <input
                  type="checkbox"
                  checked={todos}
                  disabled={libres.length === 0}
                  onChange={() => alternarModulo(grupo, !todos)}
                  aria-label={`Marcar todo ${grupo.modulo}`}
                />
                <span>{grupo.modulo}</span>
              </label>
            </legend>
            {grupo.permisos.map((p) => (
              <label key={p.codigo} className={`casilla${bloqueado(p.codigo) ? " casilla-bloqueada" : ""}`} title={p.codigo}>
                <input type="checkbox" checked={marcado.has(p.codigo)} disabled={bloqueado(p.codigo)} onChange={() => alternar(p.codigo)} />
                <span>{p.descripcion}</span>
              </label>
            ))}
          </fieldset>
        );
      })}
      {error && (
        <span id={`${id}-error`} className="campo-error">
          {error}
        </span>
      )}
    </div>
  );
}
