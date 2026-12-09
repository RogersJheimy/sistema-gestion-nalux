"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Icono } from "@/components/Iconos";
import { useSesion } from "@/components/sistema/SesionProvider";
import { Esqueleto } from "@/components/ui/Esqueleto";
import { api, mensajeDeError } from "@/lib/api";
import { bolivianos } from "@/lib/inventario";
import { atajoFechas, INTERVALO_INICIO_MS, PERMISO_REPORTES, type DatosInicio, type ReportePacientes, type ReporteVentas } from "@/lib/reportes";
import { MiniBarras, MiniTendencia, Variacion } from "./Tendencia";

const hora = (iso: string) => new Date(iso).toLocaleTimeString("es-BO", { timeZone: "America/La_Paz", hour: "2-digit", minute: "2-digit" });
const entero = (n: number) => new Intl.NumberFormat("es-BO").format(n);
const DIAS_TENDENCIA = 14;

/** Cantidad de días del mes en curso (La Paz). */
function diasDelMesActual(): number {
  const [a, m] = atajoFechas("hoy").desde.split("-").map(Number);
  return new Date(Date.UTC(a, m, 0)).getUTCDate();
}

/** Series diarias de la sucursal activa (desde el 1 del mes pasado hasta hoy), de /api/reportes. */
type Tendencias = {
  ventas: number[];
  cobrado: number[];
  pacientes: number[];
  /** Totales de este mes y del mismo tramo de días del mes anterior. */
  mes: { ventas: number; ventasAnterior: number; cobrado: number; cobradoAnterior: number; pacientes: number; pacientesAnterior: number };
  ventasDelMes: number[];
};

function calcular(ventas: ReporteVentas, pacientes: ReportePacientes): Tendencias {
  const hoy = atajoFechas("hoy").desde;
  const mesActual = hoy.slice(0, 7);
  const dia = Number(hoy.slice(8, 10));
  const mesAnterior = atajoFechas("mes_pasado").desde.slice(0, 7);
  const enTramo = (periodo: string, mes: string) => periodo.startsWith(mes) && Number(periodo.slice(8, 10)) <= dia;
  const suma = <T,>(filas: T[], filtro: (f: T) => boolean, valor: (f: T) => number) => filas.filter(filtro).reduce((s, f) => s + valor(f), 0);
  const fv = ventas.filas;
  const fp = pacientes.filas;
  return {
    ventas: fv.slice(-DIAS_TENDENCIA).map((f) => f.total),
    cobrado: fv.slice(-DIAS_TENDENCIA).map((f) => f.cobrado),
    pacientes: fp.slice(-DIAS_TENDENCIA).map((f) => f.pacientes),
    ventasDelMes: fv.filter((f) => f.periodo.startsWith(mesActual)).map((f) => f.total),
    mes: {
      ventas: suma(fv, (f) => f.periodo.startsWith(mesActual), (f) => f.total),
      ventasAnterior: suma(fv, (f) => enTramo(f.periodo, mesAnterior), (f) => f.total),
      cobrado: suma(fv, (f) => f.periodo.startsWith(mesActual), (f) => f.cobrado),
      cobradoAnterior: suma(fv, (f) => enTramo(f.periodo, mesAnterior), (f) => f.cobrado),
      pacientes: suma(fp, (f) => f.periodo.startsWith(mesActual), (f) => f.pacientes),
      pacientesAnterior: suma(fp, (f) => enTramo(f.periodo, mesAnterior), (f) => f.pacientes),
    },
  };
}

/** Penúltimo valor de una serie (ayer), o 0. */
const ayer = (serie: number[]) => serie[serie.length - 2] ?? 0;
const hoyDe = (serie: number[]) => serie[serie.length - 1] ?? 0;

/**
 * Tablero del inicio (R5, E4): cifras del día y del mes de la sucursal activa, con comparación
 * (hoy frente a ayer; el mes frente al mismo tramo del mes anterior) y mini gráficos de 14 días.
 * Las comparaciones y tendencias salen de /api/reportes: solo con reportes.ver; sin ese permiso,
 * las tarjetas muestran las cifras sin comparar. Se actualiza cada 30 s con la pestaña visible.
 */
export function PanelInicio() {
  const { sucursalActiva, puede } = useSesion();
  const [datos, setDatos] = useState<DatosInicio | null>(null);
  const [tendencias, setTendencias] = useState<Tendencias | null>(null);
  const [error, setError] = useState<string | null>(null);
  const verReportes = puede(PERMISO_REPORTES);

  const cargar = useCallback(async () => {
    try {
      setDatos(await api.get<DatosInicio>("/inicio"));
      setError(null);
    } catch (e) {
      setError(mensajeDeError(e));
    }
    if (verReportes && sucursalActiva) {
      const consulta = { desde: atajoFechas("mes_pasado").desde, hasta: atajoFechas("hoy").hasta, agrupacion: "dia", sucursalId: sucursalActiva.id };
      try {
        const [v, p] = await Promise.all([api.get<ReporteVentas>("/reportes/ventas", { consulta }), api.get<ReportePacientes>("/reportes/pacientes", { consulta })]);
        setTendencias(calcular(v, p));
      } catch {
        setTendencias(null); // sin tendencias, las tarjetas siguen con sus cifras
      }
    }
  }, [verReportes, sucursalActiva]);

  useEffect(() => {
    setDatos(null);
    setTendencias(null);
    void cargar();
    const intervalo = window.setInterval(() => {
      if (document.visibilityState === "visible") void cargar();
    }, INTERVALO_INICIO_MS);
    const alVolver = () => document.visibilityState === "visible" && void cargar();
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      window.clearInterval(intervalo);
      document.removeEventListener("visibilitychange", alVolver);
    };
  }, [cargar]);

  if (!datos) {
    return error ? (
      <p className="mensaje-error" role="alert">
        No se pudieron cargar los indicadores. {error}
      </p>
    ) : (
      <div className="kpis" aria-busy="true" aria-label="Cargando indicadores">
        {[0, 1, 2, 3, 4, 5].map((n) => (
          <div key={n} className={`kpi${n === 0 || n === 3 ? " kpi-ancho" : ""}`}>
            <Esqueleto ancho="40%" />
            <Esqueleto ancho="60%" alto={30} />
            <Esqueleto ancho="80%" />
          </div>
        ))}
      </div>
    );
  }
  if (!datos.sucursal) return null;
  const { ventas, cobrado, ordenes, pacientes, monturas } = datos;
  if (!ventas && !cobrado && !ordenes && !pacientes) return null;
  const t = tendencias;
  const cobradoSucursal = cobrado?.alcance === "sucursal";

  return (
    <section className="tablero" aria-labelledby="titulo-tablero">
      <div className="tablero-encabezado">
        <h2 id="titulo-tablero" className="titulo-seccion m-0">
          Hoy en {datos.sucursal.nombre}
        </h2>
        <span className="tablero-actualizado" aria-live="polite">
          <span className={`punto-vivo${error ? " punto-vivo-error" : ""}`} aria-hidden="true" />
          {error ? `Sin conexión · datos de las ${hora(datos.generadoEn)}` : `En vivo · ${hora(datos.generadoEn)}`}
        </span>
      </div>

      <div className="kpis">
        {ventas && (
          <Kpi
            ancho
            principal
            titulo="Ventas de hoy"
            valor={bolivianos(ventas.hoy.total)}
            enlace={{ href: "/sistema/ventas-ordenes", texto: "Ver ventas" }}
            detalle={
              <>
                <span>
                  {entero(ventas.hoy.cantidad)} venta{ventas.hoy.cantidad === 1 ? "" : "s"}
                </span>
                {t && <Variacion actual={hoyDe(t.ventas)} anterior={ayer(t.ventas)} contra="ayer" formato={bolivianos} />}
              </>
            }
            grafico={t && <MiniTendencia valores={t.ventas} descripcion={`Ventas de los últimos ${DIAS_TENDENCIA} días, de ${bolivianos(t.ventas[0])} a ${bolivianos(hoyDe(t.ventas))}`} />}
          />
        )}
        {cobrado && (
          <Kpi
            titulo={cobrado.alcance === "propia" ? "Cobrado por mí hoy" : "Cobrado hoy"}
            valor={bolivianos(cobrado.hoy)}
            enlace={{ href: "/sistema/caja", texto: "Caja" }}
            detalle={t && cobradoSucursal ? <Variacion actual={hoyDe(t.cobrado)} anterior={ayer(t.cobrado)} contra="ayer" formato={bolivianos} /> : <span>Mes: {bolivianos(cobrado.mes)}</span>}
            grafico={t && cobradoSucursal && <MiniTendencia valores={t.cobrado} descripcion={`Cobrado en los últimos ${DIAS_TENDENCIA} días`} />}
          />
        )}
        {ordenes && (
          <Kpi
            titulo="Órdenes pendientes"
            valor={entero(ordenes.pendientes)}
            alerta={ordenes.atrasadas > 0}
            enlace={{ href: "/sistema/ventas-ordenes/ordenes", texto: "Órdenes" }}
            detalle={
              ordenes.atrasadas > 0 ? (
                <span className="kpi-alerta">
                  <Icono nombre="reloj" tamano={14} /> {ordenes.atrasadas} con fecha prometida vencida
                </span>
              ) : (
                <span>Ninguna atrasada</span>
              )
            }
          />
        )}
        {ventas && (
          <Kpi
            ancho
            titulo="Ventas del mes"
            valor={bolivianos(ventas.mes.total)}
            detalle={
              <>
                <span>
                  {entero(ventas.mes.cantidad)} venta{ventas.mes.cantidad === 1 ? "" : "s"}
                </span>
                {t && <Variacion actual={t.mes.ventas} anterior={t.mes.ventasAnterior} contra="el mismo tramo del mes anterior" formato={bolivianos} />}
              </>
            }
            grafico={t && <MiniBarras valores={t.ventasDelMes} diasDelMes={diasDelMesActual()} descripcion={`Ventas por día de este mes: ${t.ventasDelMes.length} de ${diasDelMesActual()} días`} />}
          />
        )}
        {pacientes && (
          <Kpi
            titulo="Pacientes nuevos hoy"
            valor={entero(pacientes.hoy)}
            enlace={puede("pacientes.ver") ? { href: "/sistema/pacientes", texto: "Pacientes" } : undefined}
            detalle={
              t ? (
                <Variacion actual={hoyDe(t.pacientes)} anterior={ayer(t.pacientes)} contra="ayer" formato={entero} />
              ) : (
                <span>Mes: {entero(pacientes.mes)}</span>
              )
            }
            pie={t ? `Mes: ${entero(pacientes.mes)}` : undefined}
          />
        )}
        {monturas && <Kpi titulo={`${monturas.categoria} vendidas hoy`} valor={entero(monturas.hoy)} detalle={<span>Mes: {entero(monturas.mes)}</span>} />}
      </div>
      {!verReportes && <p className="texto-suave fs-sm m-0">Las comparaciones y tendencias se ven con el permiso de reportes.</p>}
    </section>
  );
}

function Kpi({
  titulo,
  valor,
  detalle,
  grafico,
  enlace,
  alerta,
  ancho,
  principal,
  pie,
}: {
  titulo: string;
  valor: string;
  detalle?: ReactNode;
  grafico?: ReactNode;
  enlace?: { href: string; texto: string };
  alerta?: boolean;
  ancho?: boolean;
  principal?: boolean;
  pie?: string;
}) {
  return (
    <article className={`kpi${ancho ? " kpi-ancho" : ""}${principal ? " kpi-principal" : ""}${alerta ? " kpi-con-alerta" : ""}`}>
      <div className="kpi-cabeza">
        <h3 className="kpi-titulo">{titulo}</h3>
        {enlace && (
          <Link href={enlace.href} className="kpi-enlace">
            {enlace.texto}
            <Icono nombre="flechaDerecha" tamano={14} />
          </Link>
        )}
      </div>
      <div className="kpi-cuerpo">
        <div className="kpi-cifras">
          <strong className="kpi-valor">{valor}</strong>
          {detalle && <div className="kpi-detalle">{detalle}</div>}
          {pie && <div className="kpi-pie">{pie}</div>}
        </div>
        {grafico && <div className="kpi-grafico">{grafico}</div>}
      </div>
    </article>
  );
}
