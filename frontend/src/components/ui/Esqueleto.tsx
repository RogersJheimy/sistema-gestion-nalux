/** Esqueletos de carga: bloques grises con un brillo suave (sin brillo con movimiento reducido). */

export function Esqueleto({ ancho = "100%", alto = 14, className }: { ancho?: string | number; alto?: string | number; className?: string }) {
  return <span className={`esqueleto${className ? ` ${className}` : ""}`} style={{ width: ancho, height: alto }} aria-hidden="true" />;
}

/** Filas de una tabla mientras llegan los datos. */
export function EsqueletoTabla({ filas = 6, columnas = 5 }: { filas?: number; columnas?: number }) {
  return (
    <div className="esqueleto-tabla" role="status" aria-label="Cargando…">
      {Array.from({ length: filas }, (_, i) => (
        <div key={i} className="esqueleto-fila">
          <Esqueleto ancho={32} alto={32} className="esqueleto-circulo" />
          {Array.from({ length: columnas - 1 }, (_, j) => (
            <Esqueleto key={j} ancho={`${j === 0 ? 28 : 12 + ((i + j) % 3) * 4}%`} />
          ))}
        </div>
      ))}
    </div>
  );
}
