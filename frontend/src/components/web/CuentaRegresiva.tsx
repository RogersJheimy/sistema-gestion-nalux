"use client";

import { useEffect, useState } from "react";

/**
 * Cuenta regresiva discreta hasta el final del último día de la promoción (hora de La Paz, UTC−4).
 * Se actualiza cada minuto; en el servidor muestra solo la fecha.
 */
export function CuentaRegresiva({ hasta }: { hasta: string }) {
  const fin = new Date(`${hasta}T23:59:59-04:00`).getTime();
  const [ahora, setAhora] = useState<number | null>(null);
  useEffect(() => {
    setAhora(Date.now());
    const t = window.setInterval(() => setAhora(Date.now()), 60_000);
    return () => window.clearInterval(t);
  }, []);
  if (ahora === null) return null;
  const resta = Math.max(0, fin - ahora);
  const dias = Math.floor(resta / 86_400_000);
  const horas = Math.floor((resta % 86_400_000) / 3_600_000);
  const minutos = Math.floor((resta % 3_600_000) / 60_000);
  const partes = [
    { n: dias, t: dias === 1 ? "día" : "días" },
    { n: horas, t: "h" },
    { n: minutos, t: "min" },
  ];
  return (
    <p className="w-cuenta" aria-label={`Termina en ${dias} días, ${horas} horas y ${minutos} minutos`}>
      <span className="w-cuenta-etiqueta">Termina en</span>
      {partes.map((p) => (
        <span key={p.t} className="w-cuenta-parte">
          <strong>{String(p.n).padStart(2, "0")}</strong> {p.t}
        </span>
      ))}
    </p>
  );
}
