import Link from "next/link";
import type { ReactNode } from "react";
import { Avatar } from "./Avatar";
import type { Miga } from "./EncabezadoPagina";

export type DatoPerfil = { titulo: string; valor: ReactNode };

/**
 * Cabecera tipo perfil de las fichas (paciente, venta, consulta): migas de pan, avatar o icono,
 * título con insignias, los datos clave en una fila y las acciones a la derecha.
 */
export function CabeceraPerfil({
  migas,
  titulo,
  antetitulo,
  avatar,
  icono,
  insignias,
  datos,
  acciones,
}: {
  migas: Miga[];
  titulo: ReactNode;
  antetitulo?: ReactNode;
  /** Nombre para el avatar con iniciales (pacientes, usuarios). */
  avatar?: string;
  /** Icono cuando no hay persona (venta, consulta). */
  icono?: ReactNode;
  insignias?: ReactNode;
  datos?: DatoPerfil[];
  acciones?: ReactNode;
}) {
  return (
    <header className="perfil">
      <nav aria-label="Migas de pan" className="migas">
        <ol>
          {migas.map((m, i) => (
            <li key={i}>
              {m.href && i < migas.length - 1 ? <Link href={m.href}>{m.texto}</Link> : <span aria-current={i === migas.length - 1 ? "page" : undefined}>{m.texto}</span>}
            </li>
          ))}
        </ol>
      </nav>
      <div className="perfil-tarjeta">
        <div className="perfil-principal">
          {avatar ? <Avatar nombre={avatar} tamano="lg" /> : icono ? <span className="perfil-icono" aria-hidden="true">{icono}</span> : null}
          <div className="perfil-identidad">
            {antetitulo && <p className="antetitulo">{antetitulo}</p>}
            <h1>{titulo}</h1>
            {insignias && <div className="ficha-insignias">{insignias}</div>}
          </div>
          {acciones && <div className="perfil-acciones">{acciones}</div>}
        </div>
        {datos && datos.length > 0 && (
          <dl className="perfil-datos">
            {datos.map((d) => (
              <div key={d.titulo}>
                <dt>{d.titulo}</dt>
                <dd>{d.valor}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </header>
  );
}
