import Link from "next/link";
import type { ReactNode } from "react";

export type Miga = { texto: ReactNode; href?: string };

/**
 * Encabezado común de las páginas del sistema: migas de pan, título, descripción breve y la
 * acción principal a la derecha (debajo, a todo el ancho, en el celular).
 * `editorial`: título en Cinzel (solo inicio y páginas principales de módulo).
 */
export function EncabezadoPagina({
  titulo,
  descripcion,
  migas,
  acciones,
  editorial = false,
  antetitulo,
  children,
}: {
  titulo: ReactNode;
  descripcion?: ReactNode;
  migas?: Miga[];
  acciones?: ReactNode;
  editorial?: boolean;
  /** Línea corta sobre el título (p. ej. la fecha en el inicio). */
  antetitulo?: ReactNode;
  /** Contenido extra bajo el título (insignias, datos de la ficha). */
  children?: ReactNode;
}) {
  return (
    <header className="encabezado-pagina">
      {migas && migas.length > 0 && (
        <nav aria-label="Migas de pan" className="migas">
          <ol>
            {migas.map((m, i) => (
              <li key={i}>
                {m.href && i < migas.length - 1 ? <Link href={m.href}>{m.texto}</Link> : <span aria-current={i === migas.length - 1 ? "page" : undefined}>{m.texto}</span>}
              </li>
            ))}
          </ol>
        </nav>
      )}
      <div className="encabezado-pagina-fila">
        <div className="encabezado-pagina-texto">
          {antetitulo && <p className="antetitulo">{antetitulo}</p>}
          <h1 className={editorial ? "titulo-editorial" : undefined}>{titulo}</h1>
          {descripcion && <p className="encabezado-pagina-descripcion">{descripcion}</p>}
          {children}
        </div>
        {acciones && <div className="encabezado-pagina-acciones">{acciones}</div>}
      </div>
    </header>
  );
}
