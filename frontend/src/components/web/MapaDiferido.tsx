"use client";

import { useState } from "react";

/**
 * Mapa de Google incrustado que se carga solo cuando el visitante lo pide: la página no
 * descarga Google Maps al abrirse (rendimiento y privacidad).
 */
export function MapaDiferido({ src, enlace }: { src: string | null; enlace: string | null }) {
  const [cargado, setCargado] = useState(false);
  if (cargado && src) {
    return (
      <iframe
        src={src}
        title="Ubicación en Google Maps"
        className="w-mapa-marco"
        loading="lazy"
        referrerPolicy="no-referrer-when-downgrade"
        allowFullScreen
      />
    );
  }
  return (
    <div className="w-mapa-marco w-mapa-portada">
      <svg viewBox="0 0 48 48" width="40" height="40" fill="none" stroke="currentColor" strokeWidth="1.2" aria-hidden="true">
        <path d="M24 44s14-13 14-24a14 14 0 0 0-28 0c0 11 14 24 14 24z" />
        <circle cx="24" cy="20" r="5" />
      </svg>
      {src ? (
        <button type="button" className="w-boton w-boton-tinta" onClick={() => setCargado(true)}>
          Ver el mapa
        </button>
      ) : enlace ? null : (
        <span className="w-marcador">[Mapa de Google Maps · se configura desde el sistema]</span>
      )}
      {enlace && (
        <a href={enlace} className="w-enlace-subrayado" target="_blank" rel="noopener noreferrer">
          Abrir en Google Maps
        </a>
      )}
    </div>
  );
}
