/**
 * Piezas del tablero de inicio: mini gráfico de tendencia (SVG propio, sin librerías) y la
 * variación frente a un periodo anterior. Datos reales de /api/reportes (no se inventan cifras).
 */

/** Mini gráfico de línea con área suave; el último punto, en dorado. */
export function MiniTendencia({ valores, descripcion, alto = 44 }: { valores: number[]; descripcion: string; alto?: number }) {
  const ancho = 160;
  if (valores.length < 2) return null;
  const max = Math.max(...valores, 0);
  const min = Math.min(...valores, 0);
  const rango = max - min || 1;
  const pasoX = ancho / (valores.length - 1);
  const puntos = valores.map((v, i) => [i * pasoX, alto - 4 - ((v - min) / rango) * (alto - 8)] as const);
  const linea = puntos.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const area = `${linea} L${ancho} ${alto} L0 ${alto} Z`;
  const [ux, uy] = puntos[puntos.length - 1];
  // El SVG se estira al ancho de la tarjeta; el punto final va aparte para que siga siendo redondo.
  return (
    <div className="mini-tendencia-caja">
      <svg className="mini-tendencia" viewBox={`0 0 ${ancho} ${alto}`} preserveAspectRatio="none" role="img" aria-label={descripcion}>
        <path className="mini-tendencia-area" d={area} />
        <path className="mini-tendencia-linea" d={linea} vectorEffect="non-scaling-stroke" />
      </svg>
      <span className="mini-tendencia-punto" style={{ left: `${(ux / ancho) * 100}%`, top: `${(uy / alto) * 100}%` }} aria-hidden="true" />
    </div>
  );
}

/**
 * Mini barras de los días del mes: los días que ya pasaron con su valor y los que faltan como una
 * marca tenue en la base (así se lee cuánto del mes va). El día de hoy, en dorado.
 */
export function MiniBarras({ valores, diasDelMes, descripcion, alto = 56 }: { valores: number[]; diasDelMes: number; descripcion: string; alto?: number }) {
  if (valores.length === 0) return null;
  const max = Math.max(...valores) || 1;
  const paso = 8;
  const ancho = Math.max(diasDelMes, valores.length) * paso;
  return (
    <svg className="mini-barras" viewBox={`0 0 ${ancho} ${alto}`} preserveAspectRatio="none" role="img" aria-label={descripcion}>
      {Array.from({ length: Math.max(diasDelMes, valores.length) }, (_, i) => {
        if (i >= valores.length) return <rect key={i} className="mini-barra-futura" x={i * paso + 1} y={alto - 2} width={paso - 2} height="2" rx="1" />;
        const v = valores[i];
        const h = Math.max(v > 0 ? 3 : 2, (v / max) * (alto - 2));
        return <rect key={i} className={i === valores.length - 1 ? "mini-barra-actual" : "mini-barra"} x={i * paso + 1} y={alto - h} width={paso - 2} height={h} rx="1.5" />;
      })}
    </svg>
  );
}

/**
 * "▲ 12 % vs. ayer". Si el periodo anterior es 0 no hay porcentaje: se muestra el valor anterior.
 * Subir es bueno salvo que `menosEsMejor` (p. ej. órdenes atrasadas).
 */
export function Variacion({
  actual,
  anterior,
  contra,
  formato,
  menosEsMejor = false,
}: {
  actual: number;
  anterior: number;
  /** "ayer", "el mismo periodo del mes anterior"… */
  contra: string;
  formato: (n: number) => string;
  menosEsMejor?: boolean;
}) {
  if (anterior === 0 && actual === 0) {
    return <span className="variacion variacion-neutra">Igual que {contra}</span>;
  }
  if (anterior === 0) {
    return (
      <span className="variacion variacion-neutra">
        {contra[0].toUpperCase() + contra.slice(1)}: {formato(0)}
      </span>
    );
  }
  const cambio = ((actual - anterior) / anterior) * 100;
  const redondeado = Math.round(cambio);
  if (redondeado === 0) return <span className="variacion variacion-neutra">Igual que {contra}</span>;
  const sube = cambio > 0;
  const bueno = menosEsMejor ? !sube : sube;
  return (
    <span className={`variacion ${bueno ? "variacion-buena" : "variacion-mala"}`}>
      <span aria-hidden="true">{sube ? "▲" : "▼"}</span>
      <span className="solo-lector">{sube ? "Subió" : "Bajó"}</span> {Math.abs(redondeado)} % <span className="variacion-contra">vs. {contra}</span>
    </span>
  );
}
