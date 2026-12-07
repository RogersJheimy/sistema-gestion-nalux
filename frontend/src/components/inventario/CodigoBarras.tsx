"use client";

import JsBarcode from "jsbarcode";
import { useEffect, useRef, useState } from "react";

/**
 * Código de barras Code128 dibujado en el navegador (SVG) con JsBarcode.
 * Se imprime nítido a cualquier tamaño. Si el valor no se puede codificar, muestra el texto.
 */
export function CodigoBarras({ valor, alto = 40, ancho = 1.4 }: { valor: string; alto?: number; ancho?: number }) {
  const ref = useRef<SVGSVGElement>(null);
  const [valido, setValido] = useState(true);

  useEffect(() => {
    if (!ref.current) return;
    try {
      JsBarcode(ref.current, valor, { format: "CODE128", height: alto, width: ancho, margin: 0, fontSize: 12, displayValue: true, background: "#ffffff", lineColor: "#000000" });
      setValido(true);
    } catch {
      setValido(false);
    }
  }, [valor, alto, ancho]);

  return (
    <>
      <svg ref={ref} role="img" aria-label={`Código de barras ${valor}`} className="codigo-barras" style={{ display: valido ? undefined : "none" }} />
      {!valido && <span className="codigo-barras-texto">{valor}</span>}
    </>
  );
}
