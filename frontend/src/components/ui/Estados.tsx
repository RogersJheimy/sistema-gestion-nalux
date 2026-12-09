import type { ReactNode } from "react";
import { Icono, type NombreIcono } from "@/components/Iconos";
import { Ilustracion, type NombreIlustracion } from "./Ilustracion";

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
  ilustracion,
  accion,
}: {
  titulo: string;
  descripcion?: string;
  icono?: NombreIcono;
  /** Dibujo lineal grande en lugar del ícono (listados y pantallas vacías). */
  ilustracion?: NombreIlustracion;
  /** Acción sugerida (p. ej. el botón para crear el primero). */
  accion?: ReactNode;
}) {
  return (
    <div className={`estado${ilustracion ? " estado-ilustrado" : ""}`}>
      {ilustracion ? (
        <Ilustracion nombre={ilustracion} />
      ) : (
        <span className="estado-icono">
          <Icono nombre={icono} tamano={28} />
        </span>
      )}
      <strong>{titulo}</strong>
      {descripcion && <p className="texto-suave">{descripcion}</p>}
      {accion && <div className="estado-accion">{accion}</div>}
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
