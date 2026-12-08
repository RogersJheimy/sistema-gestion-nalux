"use client";

import Link from "next/link";
import { Icono } from "@/components/Iconos";
import { useSesion } from "@/components/sistema/SesionProvider";
import { PanelInicio } from "@/components/reportes/PanelInicio";
import { EstadoVacio } from "@/components/ui/Estados";
import { MODULOS } from "@/lib/modulos";
import type { NombreIcono } from "@/components/Iconos";

/** Accesos directos a los flujos diarios de la óptica (basta uno de los permisos). */
const ACCESOS: { titulo: string; ruta: string; icono: NombreIcono; permisos: string[] }[] = [
  { titulo: "Buscar paciente", ruta: "/sistema/pacientes", icono: "pacientes", permisos: ["pacientes.ver"] },
  { titulo: "Nueva consulta", ruta: "/sistema/consulta-clinica/nueva", icono: "clinica", permisos: ["clinica.registrar"] },
  { titulo: "Cotizar", ruta: "/sistema/cotizador", icono: "cotizador", permisos: ["cotizador.usar"] },
  { titulo: "Nueva venta", ruta: "/sistema/ventas-ordenes/nueva", icono: "ventas", permisos: ["ventas.registrar"] },
  { titulo: "Ver caja", ruta: "/sistema/caja", icono: "caja", permisos: ["caja.ver_propia", "caja.ver_sucursal"] },
];

export default function InicioSistema() {
  const { sesion, puede } = useSesion();
  const modulos = MODULOS.filter((m) => puede(...m.permisos));
  const nombre = sesion.usuario.nombreCompleto.split(" ")[0];
  const accesos = ACCESOS.filter((a) => puede(...a.permisos));

  return (
    <>
      <div>
        <h1>Hola, {nombre}</h1>
        <p className="texto-suave subtitulo-pagina">Lo de hoy en tu sucursal y accesos directos a lo que más usas.</p>
      </div>

      {accesos.length > 0 && (
        <nav aria-label="Accesos directos" className="accesos-rapidos">
          {accesos.map((a, i) => (
            <Link key={a.ruta} href={a.ruta} className={`acceso-rapido${i === 0 ? " acceso-rapido-principal" : ""}`}>
              <span className="icono-modulo" aria-hidden="true">
                <Icono nombre={a.icono} tamano={20} />
              </span>
              {a.titulo}
            </Link>
          ))}
        </nav>
      )}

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
        <section className="pila" aria-labelledby="titulo-modulos">
        <h2 id="titulo-modulos" className="titulo-seccion">Módulos</h2>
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
        </section>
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
