"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Icono, type NombreIcono } from "@/components/Iconos";
import { Avatar } from "@/components/ui/Avatar";
import { api, type Pagina } from "@/lib/api";
import { bolivianos } from "@/lib/inventario";
import type { PacienteListado } from "@/lib/pacientes";
import { useSesion } from "./SesionProvider";

const EVENTO = "nalux:buscar";
const POR_GRUPO = 5;

/** Abre el buscador global desde cualquier botón (además de Ctrl+K / ⌘K). */
export function abrirBuscadorGlobal() {
  window.dispatchEvent(new Event(EVENTO));
}

type Resultado = { id: string; grupo: string; titulo: string; detalle?: string; href: string; icono?: NombreIcono; persona?: string };

type FilaProducto = { id: string; producto_id: string; codigo_modelo: string; descripcion: string; categoria: string; color: string | null; talla: string | null; codigo_interno: string };
type FilaVenta = { id: string; numero: string; creado_en: string; estado: string; paciente: string | null; total: number; saldo: number };

const ATAJOS: { titulo: string; href: string; icono: NombreIcono; permisos: string[] }[] = [
  { titulo: "Nueva venta", href: "/sistema/ventas-ordenes/nueva", icono: "ventas", permisos: ["ventas.registrar"] },
  { titulo: "Nueva consulta", href: "/sistema/consulta-clinica/nueva", icono: "clinica", permisos: ["clinica.registrar"] },
  { titulo: "Nuevo paciente", href: "/sistema/pacientes/nuevo", icono: "pacientes", permisos: ["pacientes.crear"] },
  { titulo: "Cotizar", href: "/sistema/cotizador", icono: "cotizador", permisos: ["cotizador.usar"] },
  { titulo: "Caja", href: "/sistema/caja", icono: "caja", permisos: ["caja.ver_propia", "caja.ver_sucursal"] },
];

/**
 * Búsqueda global (Ctrl+K): pacientes, productos y ventas, cada grupo con el permiso de su
 * listado y con la misma búsqueda del servidor que su pantalla. Sin texto, muestra atajos.
 */
export function BuscadorGlobal() {
  const router = useRouter();
  const { puede } = useSesion();
  const dialogo = useRef<HTMLDialogElement>(null);
  const entrada = useRef<HTMLInputElement>(null);
  const idLista = useId();
  const [abierto, setAbierto] = useState(false);
  const [texto, setTexto] = useState("");
  const [resultados, setResultados] = useState<Resultado[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [activo, setActivo] = useState(0);

  const verPacientes = puede("pacientes.ver");
  const verProductos = puede("inventario.ver");
  const verVentas = puede("ventas.ver");
  const atajos = useMemo<Resultado[]>(
    () => ATAJOS.filter((a) => puede(...a.permisos)).map((a) => ({ id: a.href, grupo: "Ir a", titulo: a.titulo, href: a.href, icono: a.icono })),
    [puede],
  );

  const abrir = useCallback(() => {
    setAbierto(true);
    setTexto("");
    setResultados([]);
    setActivo(0);
  }, []);

  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        abrir();
      }
    };
    window.addEventListener("keydown", alTeclear);
    window.addEventListener(EVENTO, abrir);
    return () => {
      window.removeEventListener("keydown", alTeclear);
      window.removeEventListener(EVENTO, abrir);
    };
  }, [abrir]);

  useEffect(() => {
    const d = dialogo.current;
    if (!d) return;
    if (abierto && !d.open) {
      d.showModal();
      entrada.current?.focus();
    } else if (!abierto && d.open) d.close();
  }, [abierto]);

  useEffect(() => {
    const q = texto.trim();
    if (q.length < 2) {
      setResultados([]);
      setBuscando(false);
      return;
    }
    const control = new AbortController();
    setBuscando(true);
    const t = window.setTimeout(async () => {
      const opciones = { senal: control.signal, consulta: { busqueda: q, tamano: POR_GRUPO, pagina: 1 } };
      const [pacientes, productos, ventas] = await Promise.all([
        verPacientes ? api.get<Pagina<PacienteListado>>("/pacientes", opciones).catch(() => null) : null,
        verProductos ? api.get<Pagina<FilaProducto>>("/inventario", opciones).catch(() => null) : null,
        verVentas ? api.get<Pagina<FilaVenta>>("/ventas", opciones).catch(() => null) : null,
      ]);
      if (control.signal.aborted) return;
      const lista: Resultado[] = [];
      for (const p of pacientes?.datos ?? []) {
        const nombre = `${p.nombres} ${p.apellidos}`;
        lista.push({ id: `p-${p.id}`, grupo: "Pacientes", titulo: `${p.apellidos}, ${p.nombres}`, detalle: [p.ci && `C.I. ${p.ci}`, p.celular].filter(Boolean).join(" · "), href: `/sistema/pacientes/${p.id}`, persona: nombre });
      }
      // El inventario lista variantes: se muestra un producto una sola vez.
      const vistos = new Set<string>();
      for (const v of productos?.datos ?? []) {
        if (vistos.has(v.producto_id)) continue;
        vistos.add(v.producto_id);
        lista.push({ id: `i-${v.producto_id}`, grupo: "Productos", titulo: v.descripcion, detalle: `${v.codigo_modelo} · ${v.categoria}`, href: `/sistema/inventario/productos/${v.producto_id}`, icono: "inventario" });
      }
      for (const v of ventas?.datos ?? []) {
        lista.push({
          id: `v-${v.id}`,
          grupo: "Ventas",
          titulo: `Venta Nº ${v.numero}`,
          detalle: [v.paciente ?? "Sin paciente", bolivianos(v.total), v.estado === "anulada" ? "anulada" : v.saldo > 0 ? `saldo ${bolivianos(v.saldo)}` : null].filter(Boolean).join(" · "),
          href: `/sistema/ventas-ordenes/${v.id}`,
          icono: "ventas",
        });
      }
      setResultados(lista);
      setActivo(0);
      setBuscando(false);
    }, 250);
    return () => {
      control.abort();
      window.clearTimeout(t);
    };
  }, [texto, verPacientes, verProductos, verVentas]);

  const visibles = texto.trim().length < 2 ? atajos : resultados;

  function ir(r: Resultado | undefined) {
    if (!r) return;
    setAbierto(false);
    router.push(r.href);
  }

  function alTecla(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActivo((a) => Math.min(a + 1, visibles.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActivo((a) => Math.max(a - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      ir(visibles[activo]);
    }
  }

  const grupos = visibles.reduce<Record<string, { r: Resultado; i: number }[]>>((g, r, i) => {
    (g[r.grupo] ??= []).push({ r, i });
    return g;
  }, {});
  const idOpcion = (i: number) => `${idLista}-${i}`;

  return (
    <dialog ref={dialogo} className="buscador-global" aria-label="Buscar en el sistema" onClose={() => setAbierto(false)} onClick={(e) => e.target === dialogo.current && setAbierto(false)}>
      <div className="buscador-global-caja">
        <div className="buscador-global-entrada">
          <Icono nombre="buscar" tamano={20} />
          <input
            ref={entrada}
            type="search"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={alTecla}
            placeholder={[verPacientes && "pacientes", verProductos && "productos", verVentas && "ventas"].filter(Boolean).join(", ").replace(/^./, (c) => `Buscar ${c}`) || "Ir a…"}
            role="combobox"
            aria-expanded={visibles.length > 0}
            aria-controls={idLista}
            aria-activedescendant={visibles.length ? idOpcion(activo) : undefined}
            aria-autocomplete="list"
            maxLength={100}
          />
          <kbd className="atajo-teclado">Esc</kbd>
        </div>
        <div className="buscador-global-resultados" id={idLista} role="listbox" aria-label="Resultados">
          {buscando && visibles.length === 0 && <p className="buscador-global-vacio">Buscando…</p>}
          {!buscando && texto.trim().length >= 2 && resultados.length === 0 && <p className="buscador-global-vacio">Sin resultados para «{texto.trim()}».</p>}
          {Object.entries(grupos).map(([grupo, filas]) => (
            <div key={grupo} role="group" aria-label={grupo}>
              <p className="buscador-global-grupo" aria-hidden="true">
                {grupo}
              </p>
              {filas.map(({ r, i }) => (
                <div
                  key={r.id}
                  id={idOpcion(i)}
                  role="option"
                  aria-selected={i === activo}
                  className="buscador-global-opcion"
                  onMouseMove={() => setActivo(i)}
                  onClick={() => ir(r)}
                >
                  {r.persona ? (
                    <Avatar nombre={r.persona} tamano="sm" />
                  ) : (
                    <span className="buscador-global-icono" aria-hidden="true">
                      <Icono nombre={r.icono ?? "flechaDerecha"} tamano={16} />
                    </span>
                  )}
                  <span className="buscador-global-texto">
                    <span className="buscador-global-titulo">{r.titulo}</span>
                    {r.detalle && <span className="buscador-global-detalle">{r.detalle}</span>}
                  </span>
                  <Icono nombre="flechaDerecha" tamano={14} className="buscador-global-ir" />
                </div>
              ))}
            </div>
          ))}
        </div>
        <p className="buscador-global-pie" aria-hidden="true">
          <kbd className="atajo-teclado">↑</kbd>
          <kbd className="atajo-teclado">↓</kbd> moverse · <kbd className="atajo-teclado">Enter</kbd> abrir
        </p>
      </div>
    </dialog>
  );
}
