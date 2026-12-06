import type { ReactNode } from "react";
import { Icono, type NombreIcono } from "@/components/Iconos";

/** Estados comunes de toda pantalla: cargando, vacío y error. */

export function EstadoCarga({ texto = "Cargando…", compacto = false }: { texto?: string; compacto?: boolean }) {
  return (
    <div className={`estado${compacto ? " estado-compacto" : ""}`} role="status" aria-live="polite">
      <span className="girador" aria-hidden="true" />
      <span className="texto-suave">{texto}</span>
    </div>
  );
}

export function EstadoVacio({
  titulo,
  descripcion,
  icono = "vacio",
  accion,
}: {
  titulo: string;
  descripcion?: string;
  icono?: NombreIcono;
  accion?: ReactNode;
}) {
  return (
    <div className="estado">
      <span className="estado-icono">
        <Icono nombre={icono} tamano={28} />
      </span>
      <strong>{titulo}</strong>
      {descripcion && <p className="texto-suave">{descripcion}</p>}
      {accion}
    </div>
  );
}

export function EstadoError({ mensaje, alReintentar }: { mensaje: string; alReintentar?: () => void }) {
  return (
    <div className="estado estado-error" role="alert">
      <span className="estado-icono">
        <Icono nombre="alerta" tamano={28} />
      </span>
      <strong>No se pudo cargar la información</strong>
      <p className="texto-suave">{mensaje}</p>
      {alReintentar && (
        <button type="button" className="btn btn-borde" onClick={alReintentar}>
          Reintentar
        </button>
      )}
    </div>
  );
}
