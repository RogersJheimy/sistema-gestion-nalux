"use client";

import Link from "next/link";
import { Icono, type NombreIcono } from "@/components/Iconos";
import { useSesion } from "@/components/sistema/SesionProvider";
import { PanelInicio } from "@/components/reportes/PanelInicio";
import { ParaContinuar } from "@/components/reportes/ParaContinuar";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";
import { EstadoVacio } from "@/components/ui/Estados";
import { MODULOS } from "@/lib/modulos";

/** Accesos directos a los flujos diarios (basta uno de los permisos). Orden: pregunta D7 a la dueña. */
const ACCESOS: { titulo: string; detalle: string; ruta: string; icono: NombreIcono; permisos: string[] }[] = [
  { titulo: "Buscar paciente", detalle: "Por nombre, C.I. o celular", ruta: "/sistema/pacientes", icono: "pacientes", permisos: ["pacientes.ver"] },
  { titulo: "Nueva consulta", detalle: "Historia clínica del paciente", ruta: "/sistema/consulta-clinica/nueva", icono: "clinica", permisos: ["clinica.registrar"] },
  { titulo: "Cotizar", detalle: "Cristales según la medida", ruta: "/sistema/cotizador", icono: "cotizador", permisos: ["cotizador.usar"] },
  { titulo: "Nueva venta", detalle: "Productos, cristales y anticipo", ruta: "/sistema/ventas-ordenes/nueva", icono: "ventas", permisos: ["ventas.registrar"] },
  { titulo: "Ver caja", detalle: "Lo cobrado y los egresos", ruta: "/sistema/caja", icono: "caja", permisos: ["caja.ver_propia", "caja.ver_sucursal"] },
];

const ZONA = "America/La_Paz";

function saludo(): string {
  const h = Number(new Intl.DateTimeFormat("es-BO", { timeZone: ZONA, hour: "numeric", hourCycle: "h23" }).format(new Date()));
  return h < 12 ? "Buenos días" : h < 19 ? "Buenas tardes" : "Buenas noches";
}

function fechaLarga(): string {
  const texto = new Intl.DateTimeFormat("es-BO", { timeZone: ZONA, weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date());
  return texto[0].toUpperCase() + texto.slice(1);
}

export default function InicioSistema() {
  const { sesion, puede, sucursalActiva } = useSesion();
  const modulos = MODULOS.filter((m) => puede(...m.permisos));
  const nombre = sesion.usuario.nombreCompleto.split(" ")[0];
  const accesos = ACCESOS.filter((a) => puede(...a.permisos));

  return (
    <>
      <EncabezadoPagina
        editorial
        antetitulo={
          <>
            {fechaLarga()}
            {sucursalActiva && (
              <span className="antetitulo-sucursal">
                <span aria-hidden="true"> · </span>
                {sucursalActiva.nombre}
              </span>
            )}
          </>
        }
        titulo={`${saludo()}, ${nombre}`}
        descripcion="Lo de hoy en tu sucursal, cómo va frente a ayer y al mes anterior, y lo que quedó pendiente."
      />

      {accesos.length > 0 && (
        <nav aria-label="Accesos directos" className="accesos">
          {accesos.map((a, i) => (
            <Link key={a.ruta} href={a.ruta} className={`acceso${i === 0 ? " acceso-principal" : ""}`}>
              <span className="acceso-icono" aria-hidden="true">
                <Icono nombre={a.icono} tamano={22} />
              </span>
              <span className="acceso-texto">
                <span className="acceso-titulo">{a.titulo}</span>
                <span className="acceso-detalle">{a.detalle}</span>
              </span>
              <Icono nombre="flechaDerecha" tamano={16} className="acceso-flecha" />
            </Link>
          ))}
        </nav>
      )}

      <PanelInicio />

      {modulos.length === 0 ? (
        <div className="tarjeta">
          <EstadoVacio
            ilustracion="candado"
            titulo="Todavía no tienes módulos asignados"
            descripcion="Pide a la administración de la óptica que marque las secciones a las que necesitas entrar."
          />
        </div>
      ) : (
        <ParaContinuar />
      )}

      {puede("configuracion.administrar") && (
        <section className="nota-configuracion" aria-labelledby="titulo-configurar">
          <h2 id="titulo-configurar">Para configurar el sistema necesitamos de NALUX</h2>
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
