"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useSesion } from "@/components/sistema/SesionProvider";
import { EstadoError } from "@/components/ui/Estados";
import { api, mensajeDeError, type Pagina } from "@/lib/api";
import { fechaHora as fechaHoraConsulta, type ConsultaListado } from "@/lib/clinica";
import { bolivianos } from "@/lib/inventario";
import { fechaHora as fechaHoraVenta, type VentaListado } from "@/lib/ventas";

const CANTIDAD = 5;

type Estado<T> = { filas: T[]; total: number } | { error: string } | null;

/** Pide una lista corta a un listado paginado existente (mismo permiso y visibilidad que su pantalla). */
function useLista<T>(activa: boolean, ruta: string, consulta: Record<string, string | number | undefined>): Estado<T> {
  const [estado, setEstado] = useState<Estado<T>>(null);
  const clave = JSON.stringify(consulta);
  useEffect(() => {
    if (!activa) return;
    const control = new AbortController();
    setEstado(null);
    api
      .get<Pagina<T>>(ruta, { senal: control.signal, consulta: { ...(JSON.parse(clave) as Record<string, string>), pagina: 1, tamano: CANTIDAD } })
      .then((r) => setEstado({ filas: r.datos, total: r.total }))
      .catch((e) => {
        if (e instanceof DOMException && e.name === "AbortError") return;
        setEstado({ error: mensajeDeError(e) });
      });
    return () => control.abort();
  }, [activa, ruta, clave]);
  return estado;
}

/**
 * "Para continuar": trabajo pendiente real, tomado de listados que ya existen.
 * - Borradores de consulta abiertos por la persona (clinica.ver).
 * - Ventas vigentes con saldo de la sucursal activa, las más antiguas primero (ventas.ver).
 */
export function ParaContinuar() {
  const { sesion, puede, sucursalActiva } = useSesion();
  const verClinica = puede("clinica.ver");
  const verVentas = puede("ventas.ver") && !!sucursalActiva;

  const borradores = useLista<ConsultaListado>(verClinica, "/consultas", {
    estado: "borrador",
    profesionalId: sesion.usuario.id,
    orden: "fecha_hora",
    direccion: "asc",
  });
  const conSaldo = useLista<VentaListado>(verVentas, "/ventas", {
    estado: "vigentes",
    saldo: "con_saldo",
    sucursalId: sucursalActiva?.id,
    orden: "fecha",
    direccion: "asc",
  });

  if (!verClinica && !verVentas) return null;

  return (
    <section className="pila" aria-labelledby="titulo-continuar">
      <h2 id="titulo-continuar" className="titulo-seccion">
        Para continuar
      </h2>
      <div className="grilla-continuar">
        {verClinica && (
          <Bloque
            titulo="Mis consultas en borrador"
            estado={borradores}
            vacio="No tienes consultas en borrador."
            verTodo={{ ruta: "/sistema/consulta-clinica", texto: "Ver consultas" }}
            fila={(c) => (
              <Link href={`/sistema/consulta-clinica/${c.id}`} className="fila-continuar">
                <span className="fila-continuar-titulo">{c.paciente}</span>
                <span className="texto-suave fs-sm">Abierta el {fechaHoraConsulta(c.fecha_hora)}</span>
              </Link>
            )}
          />
        )}
        {verVentas && (
          <Bloque
            titulo={`Ventas con saldo en ${sucursalActiva?.nombre ?? "la sucursal"}`}
            estado={conSaldo}
            vacio="No hay ventas con saldo pendiente."
            verTodo={{ ruta: "/sistema/ventas-ordenes", texto: "Ver ventas" }}
            fila={(v) => (
              <Link href={`/sistema/ventas-ordenes/${v.id}`} className="fila-continuar">
                <span className="fila-continuar-titulo">
                  Nº {v.numero} · {v.paciente ?? "Sin paciente"}
                </span>
                <span className="texto-suave fs-sm">
                  {fechaHoraVenta(v.creado_en)} · saldo <strong className="num">{bolivianos(v.saldo)}</strong>
                </span>
              </Link>
            )}
          />
        )}
      </div>
    </section>
  );
}

function Bloque<T extends { id: string }>({
  titulo,
  estado,
  vacio,
  verTodo,
  fila,
}: {
  titulo: string;
  estado: Estado<T>;
  vacio: string;
  verTodo: { ruta: string; texto: string };
  fila: (f: T) => React.ReactNode;
}) {
  return (
    <div className="tarjeta pila bloque-continuar">
      <h3 className="m-0 fs-base">{titulo}</h3>
      {estado === null ? (
        <div className="pila" aria-busy="true" aria-label="Cargando">
          <div className="esqueleto" style={{ height: 40 }} />
          <div className="esqueleto" style={{ height: 40 }} />
        </div>
      ) : "error" in estado ? (
        <EstadoError mensaje={estado.error} />
      ) : estado.filas.length === 0 ? (
        <p className="texto-suave m-0 fs-md">{vacio}</p>
      ) : (
        <ul className="lista-continuar">
          {estado.filas.map((f) => (
            <li key={f.id}>{fila(f)}</li>
          ))}
        </ul>
      )}
      {estado && !("error" in estado) && estado.total > 0 && (
        <Link href={verTodo.ruta} className="fs-md">
          {verTodo.texto}
          {estado.total > CANTIDAD ? ` (${estado.total})` : ""}
        </Link>
      )}
    </div>
  );
}
