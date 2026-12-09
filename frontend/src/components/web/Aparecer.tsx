"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Aparición suave al entrar en pantalla (una sola vez). Sin JavaScript o con
 * prefers-reduced-motion, el contenido se ve desde el principio.
 */
export function Aparecer({ children, className = "", retraso = 0, como: Etiqueta = "div" }: {
  children: ReactNode;
  className?: string;
  retraso?: number;
  como?: "div" | "section" | "li" | "article";
}) {
  const ref = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) return;
    const r = el.getBoundingClientRect();
    if (r.top < window.innerHeight) return; // ya visible al cargar: sin animación
    el.classList.add("w-revelar");
    const observador = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        el.classList.add("w-revelado");
        observador.disconnect();
      },
      { rootMargin: "0px 0px -8% 0px" },
    );
    observador.observe(el);
    return () => observador.disconnect();
  }, []);
  return (
    <Etiqueta ref={ref as never} className={className} style={retraso ? { transitionDelay: `${retraso}ms` } : undefined}>
      {children}
    </Etiqueta>
  );
}
