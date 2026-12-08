"use client";

import { useEffect } from "react";

/**
 * En el celular las tablas (.tabla) se muestran como tarjetas (globals.css) y cada celda
 * necesita el título de su columna. Este componente lo copia del encabezado a data-titulo
 * en todas las tablas del sistema, también en las que aparecen o cambian después.
 * Una celda que ocupa varias columnas (mensajes, campos generales) va a todo el ancho.
 */
export function EtiquetasTablas() {
  useEffect(() => {
    let pendiente = 0;
    const etiquetar = () => {
      pendiente = 0;
      document.querySelectorAll<HTMLTableElement>("table.tabla").forEach((tabla) => {
        const encabezados = tabla.tHead?.rows[tabla.tHead.rows.length - 1];
        if (!encabezados) return;
        const titulos: string[] = [];
        for (const th of Array.from(encabezados.cells)) {
          const copia = th.cloneNode(true) as HTMLElement;
          copia.querySelectorAll(".solo-lector").forEach((n) => n.remove());
          const texto = (copia.textContent ?? "").trim();
          for (let i = 0; i < th.colSpan; i++) titulos.push(texto);
        }
        for (const cuerpo of [...Array.from(tabla.tBodies), ...(tabla.tFoot ? [tabla.tFoot] : [])]) {
          for (const fila of Array.from(cuerpo.rows)) {
            let columna = 0;
            for (const celda of Array.from(fila.cells)) {
              if (celda.colSpan > 1) {
                celda.setAttribute("data-completa", "");
                celda.removeAttribute("data-titulo");
              } else {
                const titulo = titulos[columna];
                if (titulo && celda.tagName === "TD") {
                  if (celda.getAttribute("data-titulo") !== titulo) celda.setAttribute("data-titulo", titulo);
                } else celda.removeAttribute("data-titulo");
              }
              columna += celda.colSpan;
            }
          }
        }
      });
    };
    // Solo observa cambios de nodos (no de atributos): poner data-titulo no vuelve a disparar.
    const observador = new MutationObserver(() => {
      if (!pendiente) pendiente = window.requestAnimationFrame(etiquetar);
    });
    observador.observe(document.body, { childList: true, subtree: true, characterData: true });
    etiquetar();
    return () => {
      observador.disconnect();
      if (pendiente) window.cancelAnimationFrame(pendiente);
    };
  }, []);
  return null;
}
