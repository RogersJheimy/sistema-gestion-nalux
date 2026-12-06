"use client";

import { cloneElement, isValidElement, useCallback, useId, useState, type FormEvent, type ReactElement, type ReactNode } from "react";
import { ErrorApi, mensajeDeError } from "@/lib/api";

/**
 * Formularios con validación en el navegador y errores del backend junto a cada campo.
 *
 *   const f = useFormulario({ inicial: { nombres: "" }, validar: (v) => ({ nombres: v.nombres ? undefined : "Obligatorio" }),
 *                             alEnviar: (v) => api.post("/pacientes", v) });
 *   <form onSubmit={f.enviar} noValidate>
 *     <Campo etiqueta="Nombres" error={f.errores.nombres} requerido>
 *       <input value={f.valores.nombres} onChange={(e) => f.cambiar("nombres", e.target.value)} />
 *     </Campo>
 *
 * La validación del navegador es solo comodidad: el backend vuelve a validar todo.
 */

export type Errores<T> = Partial<Record<keyof T & string, string>>;

type Opciones<T> = {
  inicial: T;
  /** Devuelve los errores por campo; undefined o "" = sin error. */
  validar?: (valores: T) => Errores<T>;
  alEnviar: (valores: T) => Promise<unknown> | unknown;
};

export function useFormulario<T extends Record<string, unknown>>({ inicial, validar, alEnviar }: Opciones<T>) {
  const [valores, setValores] = useState<T>(inicial);
  const [errores, setErrores] = useState<Errores<T>>({});
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const cambiar = useCallback(<K extends keyof T & string>(campo: K, valor: T[K]) => {
    setValores((v) => ({ ...v, [campo]: valor }));
    setErrores((e) => (e[campo] ? { ...e, [campo]: undefined } : e));
  }, []);

  const enviar = useCallback(
    async (evento?: FormEvent) => {
      evento?.preventDefault();
      setErrorGeneral(null);
      const encontrados = Object.fromEntries(Object.entries(validar?.(valores) ?? {}).filter(([, m]) => !!m)) as Errores<T>;
      setErrores(encontrados);
      if (Object.keys(encontrados).length > 0) {
        setErrorGeneral("Revisa los campos marcados.");
        return false;
      }
      setEnviando(true);
      try {
        await alEnviar(valores);
        return true;
      } catch (e) {
        if (e instanceof ErrorApi && e.errores.length > 0) setErrores(e.porCampo() as Errores<T>);
        setErrorGeneral(mensajeDeError(e));
        return false;
      } finally {
        setEnviando(false);
      }
    },
    [valores, validar, alEnviar],
  );

  const reiniciar = useCallback(
    (nuevos: T = inicial) => {
      setValores(nuevos);
      setErrores({});
      setErrorGeneral(null);
    },
    [inicial],
  );

  return { valores, errores, errorGeneral, enviando, cambiar, enviar, reiniciar };
}

type PropsCampo = {
  etiqueta: string;
  error?: string;
  ayuda?: string;
  requerido?: boolean;
  /** Un único control (input, select, textarea): recibe id, aria-invalid y aria-describedby. */
  children: ReactElement<Record<string, unknown>>;
  className?: string;
};

/** Etiqueta + control + ayuda + error, enlazados para lectores de pantalla. */
export function Campo({ etiqueta, error, ayuda, requerido, children, className }: PropsCampo) {
  const id = useId();
  const idAyuda = `${id}-ayuda`;
  const idError = `${id}-error`;
  const describe = [ayuda ? idAyuda : null, error ? idError : null].filter(Boolean).join(" ") || undefined;
  const control = isValidElement(children)
    ? cloneElement(children, {
        id,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": describe,
        "aria-required": requerido || undefined,
      })
    : children;

  return (
    <div className={`campo${error ? " campo-con-error" : ""}${className ? ` ${className}` : ""}`}>
      <label htmlFor={id}>
        {etiqueta}
        {requerido && (
          <span className="obligatorio" aria-hidden="true">
            {" "}
            *
          </span>
        )}
      </label>
      {control}
      {ayuda && (
        <span id={idAyuda} className="campo-ayuda">
          {ayuda}
        </span>
      )}
      {error && (
        <span id={idError} className="campo-error">
          {error}
        </span>
      )}
    </div>
  );
}

/** Mensaje general del formulario (arriba de los botones). */
export function ErrorFormulario({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <p className="mensaje-error" role="alert">
      {children}
    </p>
  );
}
