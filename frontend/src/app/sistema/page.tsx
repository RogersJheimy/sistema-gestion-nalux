"use client";

import Link from "next/link";
import { Icono } from "@/components/Iconos";
import { useSesion } from "@/components/sistema/SesionProvider";
import { PanelInicio } from "@/components/reportes/PanelInicio";
import { EstadoVacio } from "@/components/ui/Estados";
import { MODULOS } from "@/lib/modulos";

export default function InicioSistema() {
  const { sesion, puede } = useSesion();
  const modulos = MODULOS.filter((m) => puede(...m.permisos));
  const nombre = sesion.usuario.nombreCompleto.split(" ")[0];

  return (
    <>
      <div>
        <h1>Hola, {nombre}</h1>
        <p className="texto-suave" style={{ margin: "6px 0 0" }}>
          Indicadores de la sucursal activa, que se actualizan solos, y los módulos a los que tienes acceso.
        </p>
      </div>

      <PanelInicio />

      {modulos.length === 0 ? (
        <div className="tarjeta">
          <EstadoVacio
            icono="candado"
            titulo="Todavía no tienes módulos asignados"
            descripcion="Pide a la administración de la óptica que marque las secciones a las que necesitas entrar."
          />
        </div>
      ) : (
        <div className="grilla-modulos">
          {modulos.map((m) => (
            <Link key={m.slug} href={`/sistema/${m.slug}`} className="tarjeta tarjeta-modulo">
              <span className="icono-modulo">
                <Icono nombre={m.icono} />
              </span>
              <h2>{m.nombre}</h2>
              <p>{m.descripcion}</p>
            </Link>
          ))}
        </div>
      )}

      {puede("configuracion.administrar") && (
        <section className="panel-negro">
          <h2>Para configurar el sistema necesitamos de NALUX</h2>
          <ul>
            <li>Ficha de consulta que usan hoy (en blanco)</li>
            <li>Lista de precios de monturas, cristales y tratamientos</li>
            <li>Reglas que usan para armar una cotización</li>
            <li>Etapas de una orden de laboratorio</li>
            <li>Cómo abren, registran y cierran caja</li>
            <li>Regla de las comisiones (los reportes ya muestran el rendimiento por persona)</li>
          </ul>
        </section>
      )}
    </>
  );
}
