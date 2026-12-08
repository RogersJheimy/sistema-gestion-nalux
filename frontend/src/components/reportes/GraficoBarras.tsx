"use client";

type Punto = { etiqueta: string; valor: number };

/**
 * Gráfico de barras simple en SVG (sin librerías). Marca el pico (R6) con el color profundo.
 * El detalle exacto va en la tabla que lo acompaña; aquí solo el resumen para lectores de pantalla.
 */
export function GraficoBarras({ puntos, formato, titulo }: { puntos: Punto[]; formato: (n: number) => string; titulo: string }) {
  if (puntos.length === 0) return null;
  const maximo = Math.max(...puntos.map((p) => p.valor), 0);
  const indicePico = maximo > 0 ? puntos.findIndex((p) => p.valor === maximo) : -1;
  const ancho = 640;
  const alto = 220;
  const margen = { arriba: 22, abajo: 28, izquierda: 8, derecha: 8 };
  const util = ancho - margen.izquierda - margen.derecha;
  const paso = util / puntos.length;
  const barra = Math.max(1, Math.min(48, paso * 0.7));
  const altoUtil = alto - margen.arriba - margen.abajo;
  // Con muchos periodos, solo algunas etiquetas.
  const cadaCuanto = Math.ceil(puntos.length / 12);
  const resumen =
    indicePico >= 0
      ? `${titulo}: ${puntos.length} periodos; el pico es ${puntos[indicePico].etiqueta} con ${formato(maximo)}.`
      : `${titulo}: sin datos en el periodo.`;

  return (
    <figure className="grafico" style={{ margin: 0 }}>
      <svg viewBox={`0 0 ${ancho} ${alto}`} role="img" aria-label={resumen} className="grafico-svg">
        <line x1={margen.izquierda} x2={ancho - margen.derecha} y1={alto - margen.abajo} y2={alto - margen.abajo} className="grafico-eje" />
        {puntos.map((p, i) => {
          const h = maximo > 0 ? (p.valor / maximo) * altoUtil : 0;
          const x = margen.izquierda + i * paso + (paso - barra) / 2;
          const y = alto - margen.abajo - h;
          return (
            <g key={`${p.etiqueta}-${i}`}>
              <rect x={x} y={y} width={barra} height={Math.max(h, p.valor > 0 ? 1 : 0)} rx={2} className={i === indicePico ? "grafico-barra grafico-pico" : "grafico-barra"}>
                <title>{`${p.etiqueta}: ${formato(p.valor)}`}</title>
              </rect>
              {i === indicePico && (
                <text x={x + barra / 2} y={Math.max(12, y - 6)} textAnchor="middle" className="grafico-texto grafico-texto-pico">
                  {formato(p.valor)}
                </text>
              )}
              {i % cadaCuanto === 0 && (
                <text x={margen.izquierda + i * paso + paso / 2} y={alto - 8} textAnchor="middle" className="grafico-texto">
                  {p.etiqueta}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {indicePico >= 0 && (
        <figcaption className="texto-suave" style={{ fontSize: 13 }}>
          Pico: <strong>{puntos[indicePico].etiqueta}</strong> con {formato(maximo)}
        </figcaption>
      )}
    </figure>
  );
}
