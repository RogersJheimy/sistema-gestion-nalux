import Link from "next/link";
import { IconoOjo } from "@/components/IconoOjo";
import { MODULOS } from "@/lib/modulos";

export default function InicioSistema() {
  return (
    <>
      <div>
        <h1>Bienvenida al sistema</h1>
        <p className="texto-suave" style={{ margin: "6px 0 0" }}>
          Estos son los módulos del sistema de Óptica NALUX. Los indicadores del día se mostrarán
          aquí cuando haya datos reales.
        </p>
      </div>

      <div className="grilla-modulos">
        {MODULOS.map((m) => (
          <Link key={m.slug} href={`/sistema/${m.slug}`} className="tarjeta tarjeta-modulo">
            <span className="icono-modulo">
              <IconoOjo />
            </span>
            <h2>{m.nombre}</h2>
            <p>{m.descripcion}</p>
          </Link>
        ))}
      </div>

      <section className="panel-negro">
        <h2>Para configurar el sistema necesitamos de NALUX</h2>
        <ul>
          <li>Ficha de consulta que usan hoy (en blanco)</li>
          <li>Lista de precios de monturas, cristales y tratamientos</li>
          <li>Reglas que usan para armar una cotización</li>
          <li>Etapas de una orden de laboratorio</li>
          <li>Cómo abren, registran y cierran caja</li>
          <li>Reportes que más necesitan</li>
        </ul>
      </section>
    </>
  );
}
