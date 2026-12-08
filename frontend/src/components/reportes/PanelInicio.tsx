"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useSesion } from "@/components/sistema/SesionProvider";
import { api, mensajeDeError } from "@/lib/api";
import { bolivianos } from "@/lib/inventario";
import { INTERVALO_INICIO_MS, type DatosInicio } from "@/lib/reportes";

const hora = (iso: string) => new Date(iso).toLocaleTimeString("es-BO", { timeZone: "America/La_Paz", hour: "2-digit", minute: "2-digit", second: "2-digit" });

/**
 * Tarjetas del día y del mes de la sucursal activa (R5, E4). Se actualizan solas cada 30 s
 * mientras la pestaña está visible, y al volver a ella. Cada tarjeta aparece solo con su permiso.
 */
export function PanelInicio() {
  const { sucursalActiva, puede } = useSesion();
  const [datos, setDatos] = useState<DatosInicio | null>(null);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    try {
      setDatos(await api.get<DatosInicio>("/inicio"));
      setError(null);
    } catch (e) {
      setError(mensajeDeError(e));
    }
  }, []);

  useEffect(() => {
    setDatos(null);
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
  }, [cargar, sucursalActiva?.id]);

  if (!datos) {
    return error ? (
      <p className="mensaje-error" role="alert">
        No se pudieron cargar los indicadores. {error}
      </p>
    ) : (
      <div className="grilla-cifras" aria-busy="true" aria-label="Cargando indicadores">
        {[1, 2, 3, 4].map((n) => (
          <div key={n} className="tarjeta cifra cifra-cargando" />
        ))}
      </div>
    );
  }
  if (!datos.sucursal) return null;
  const { ventas, cobrado, ordenes, pacientes, monturas } = datos;
  if (!ventas && !cobrado && !ordenes && !pacientes) return null;

  return (
    <section className="pila" aria-label={`Indicadores de ${datos.sucursal.nombre}`}>
      <div className="encabezado-indicadores">
        <h2 className="subtitulo-formulario" style={{ margin: 0 }}>
          Hoy en {datos.sucursal.nombre}
        </h2>
        <span className="texto-suave" style={{ fontSize: 13 }} aria-live="polite">
          {error ? `Sin conexión: datos de las ${hora(datos.generadoEn)}` : `Actualizado a las ${hora(datos.generadoEn)}`}
        </span>
      </div>
      <div className="grilla-cifras">
        {ventas && (
          <Indicador titulo="Ventas de hoy" valor={bolivianos(ventas.hoy.total)} detalle={`${ventas.hoy.cantidad} venta(s) · mes: ${bolivianos(ventas.mes.total)}`} enlace="/sistema/ventas-ordenes" />
        )}
        {cobrado && (
          <Indicador
            titulo={cobrado.alcance === "propia" ? "Cobrado por mí hoy" : "Cobrado hoy"}
            valor={bolivianos(cobrado.hoy)}
            detalle={`Mes: ${bolivianos(cobrado.mes)}`}
            enlace="/sistema/caja"
          />
        )}
        {ordenes && (
          <Indicador
            titulo="Órdenes pendientes"
            valor={String(ordenes.pendientes)}
            detalle={ordenes.atrasadas ? `${ordenes.atrasadas} con fecha prometida vencida` : "Ninguna atrasada"}
            alerta={ordenes.atrasadas > 0}
            enlace="/sistema/ventas-ordenes/ordenes"
          />
        )}
        {pacientes && (
          <Indicador titulo="Pacientes nuevos hoy" valor={String(pacientes.hoy)} detalle={`Mes: ${pacientes.mes}`} enlace={puede("pacientes.ver") ? "/sistema/pacientes" : undefined} />
        )}
        {monturas && <Indicador titulo={`${monturas.categoria} vendidas hoy`} valor={String(monturas.hoy)} detalle={`Mes: ${monturas.mes}`} />}
      </div>
    </section>
  );
}

function Indicador({ titulo, valor, detalle, enlace, alerta }: { titulo: string; valor: string; detalle: string; enlace?: string; alerta?: boolean }) {
  const contenido = (
    <>
      <span className="texto-suave">{titulo}</span>
      <strong>{valor}</strong>
      <span className={alerta ? "cifra-detalle cifra-alerta" : "cifra-detalle"}>{detalle}</span>
    </>
  );
  return enlace ? (
    <Link href={enlace} className="tarjeta cifra cifra-enlace">
      {contenido}
    </Link>
  ) : (
    <div className="tarjeta cifra">{contenido}</div>
  );
}
