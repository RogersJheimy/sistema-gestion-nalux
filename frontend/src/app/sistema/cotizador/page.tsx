"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState, type FormEvent } from "react";
import { NavCotizador } from "@/components/cotizador/NavCotizador";
import { SinAcceso } from "@/components/sistema/SinAcceso";
import { useSesion } from "@/components/sistema/SesionProvider";
import { Insignia } from "@/components/ui/Insignia";
import { api, ErrorApi, mensajeDeError, type Pagina } from "@/lib/api";
import {
  comoCampo,
  dioptria,
  PERMISO_ADMINISTRAR,
  PERMISO_USAR,
  type ConfiguracionCotizador,
  type Cotizacion,
  type MaterialListado,
  type MedidaParaCotizar,
  type OjoCotizado,
} from "@/lib/cotizador";
import { bolivianos } from "@/lib/inventario";
import type { PacienteListado } from "@/lib/pacientes";
import { CLAVE_DESDE_COTIZADOR, PERMISO_REGISTRAR, type CristalDesdeCotizador } from "@/lib/ventas";

type Ojo = { esfera: string; cilindro: string; eje: string };
const OJO_VACIO: Ojo = { esfera: "", cilindro: "", eje: "" };
const FORMATO_DIOPTRIAS = /^[+-]?\d{1,3}([.,]\d{1,2})?$/;
const FORMATO_EJE = /^\d{1,3}$/;

/**
 * Cotización rápida (H7): elegir el material (búsqueda en el servidor por código o nombre), escribir la
 * medida o traer la última del paciente, y ver el precio de cada ojo. El total solo aparece si la óptica
 * activó una regla para combinarlos; si no, se muestra el aviso. No guarda la cotización ni toca el inventario.
 */
export default function CotizadorPage() {
  const { puede } = useSesion();
  if (!puede(PERMISO_USAR)) {
    if (puede(PERMISO_ADMINISTRAR)) {
      return (
        <>
          <Encabezado />
          <NavCotizador />
          <p className="tarjeta">
            Puedes administrar materiales y precios, pero no cotizar. <Link href="/sistema/cotizador/materiales">Ir a Materiales y precios</Link>
          </p>
        </>
      );
    }
    return <SinAcceso seccion="Cotizador" />;
  }
  return <Cotizar />;
}

function Encabezado() {
  return (
    <div className="pagina-encabezado">
      <div>
        <h1>Cotizador</h1>
        <p className="texto-suave" style={{ margin: "6px 0 0", fontSize: 14 }}>
          Precio del cristal por ojo según el material y la medida. No guarda la cotización ni descuenta stock.
        </p>
      </div>
    </div>
  );
}

function Cotizar() {
  const { puede } = useSesion();
  const router = useRouter();
  const idMaterial = useId();
  const [config, setConfig] = useState<ConfiguracionCotizador | null>(null);
  const [material, setMaterial] = useState<MaterialListado | null>(null);
  const [busqueda, setBusqueda] = useState("");
  const [materiales, setMateriales] = useState<MaterialListado[] | null>(null);
  const [od, setOd] = useState<Ojo>(OJO_VACIO);
  const [oi, setOi] = useState<Ojo>(OJO_VACIO);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [resultado, setResultado] = useState<Cotizacion | null>(null);
  const [cotizando, setCotizando] = useState(false);
  const [medida, setMedida] = useState<{ paciente: PacienteListado; medida: MedidaParaCotizar | null } | null>(null);

  useEffect(() => {
    api
      .get<ConfiguracionCotizador>("/cotizador/configuracion")
      .then(setConfig)
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    const texto = busqueda.trim();
    if (!texto) {
      setMateriales(null);
      return;
    }
    const control = new AbortController();
    const espera = window.setTimeout(() => {
      api
        .get<Pagina<MaterialListado>>("/cotizador/materiales", { consulta: { busqueda: texto, tamano: 10 }, senal: control.signal })
        .then((r) => setMateriales(r.datos))
        .catch(() => undefined);
    }, 200);
    return () => {
      window.clearTimeout(espera);
      control.abort();
    };
  }, [busqueda]);

  function cambiarOjo(lado: "od" | "oi", campo: keyof Ojo, valor: string) {
    (lado === "od" ? setOd : setOi)((o) => ({ ...o, [campo]: valor }));
    setResultado(null);
  }

  function usarMedida(paciente: PacienteListado, m: MedidaParaCotizar | null) {
    setMedida({ paciente, medida: m });
    if (!m) return;
    setOd({ esfera: comoCampo(m.esfera_od), cilindro: comoCampo(m.cilindro_od), eje: comoCampo(m.eje_od, 0) });
    setOi({ esfera: comoCampo(m.esfera_oi), cilindro: comoCampo(m.cilindro_oi), eje: comoCampo(m.eje_oi, 0) });
    setResultado(null);
    setErrores({});
  }

  function validar(): Record<string, string> {
    const e: Record<string, string> = {};
    if (!material) e.materialId = "Elige el material";
    for (const [lado, ojo] of [
      ["od", od],
      ["oi", oi],
    ] as const) {
      if (ojo.esfera.trim() && !FORMATO_DIOPTRIAS.test(ojo.esfera.trim())) e[`${lado}.esfera`] = "Número con hasta 2 decimales (ej. -1.25)";
      if (ojo.cilindro.trim() && !FORMATO_DIOPTRIAS.test(ojo.cilindro.trim())) e[`${lado}.cilindro`] = "Número con hasta 2 decimales (ej. -0.75)";
      if (ojo.eje.trim() && !FORMATO_EJE.test(ojo.eje.trim())) e[`${lado}.eje`] = "Entero de hasta 3 cifras";
    }
    const vacio = (o: Ojo) => !o.esfera.trim() && !o.cilindro.trim() && !o.eje.trim();
    if (vacio(od) && vacio(oi)) e["od.esfera"] = "Ingresa la medida de al menos un ojo";
    return e;
  }

  async function cotizar(ev: FormEvent) {
    ev.preventDefault();
    const e = validar();
    setErrores(e);
    setErrorGeneral(null);
    if (Object.keys(e).length) return;
    setCotizando(true);
    try {
      const cuerpo = (o: Ojo) => ({ esfera: o.esfera.trim() || null, cilindro: o.cilindro.trim() || null, eje: o.eje.trim() || null });
      setResultado(await api.post<Cotizacion>("/cotizador/cotizar", { materialId: material!.id, od: cuerpo(od), oi: cuerpo(oi) }));
    } catch (err) {
      if (err instanceof ErrorApi && err.errores.length) {
        setErrores(Object.fromEntries(err.errores.map((x) => [x.campo, x.mensajes[0]])));
      } else setErrorGeneral(mensajeDeError(err));
    } finally {
      setCotizando(false);
    }
  }

  /** "Convertir en venta": deja el cristal cotizado (y el paciente, si se usó su medida) para la venta nueva. No guarda la cotización. */
  function convertirEnVenta() {
    if (!material || !resultado) return;
    const datos: CristalDesdeCotizador = {
      material: { id: material.id, codigo: material.codigo, nombre: material.nombre },
      od: resultado.od ? od : OJO_VACIO,
      oi: resultado.oi ? oi : OJO_VACIO,
      paciente: medida ? { id: medida.paciente.id, nombre: `${medida.paciente.apellidos}, ${medida.paciente.nombres}` } : null,
      medidaId: medida?.medida?.id ?? null,
    };
    window.sessionStorage.setItem(CLAVE_DESDE_COTIZADOR, JSON.stringify(datos));
    router.push("/sistema/ventas-ordenes/nueva");
  }

  function limpiar() {
    setOd(OJO_VACIO);
    setOi(OJO_VACIO);
    setResultado(null);
    setErrores({});
    setMedida(null);
  }

  return (
    <>
      <Encabezado />
      <NavCotizador />

      <form className="pila" onSubmit={cotizar} noValidate>
        <section className="tarjeta pila" aria-labelledby="paso-material">
          <h2 id="paso-material" className="subtitulo-formulario">
            1. Material
          </h2>
          {material ? (
            <div className="botones-fila" style={{ alignItems: "center" }}>
              <strong>
                {material.codigo} · {material.nombre}
              </strong>
              <span className="texto-suave">{[material.tipo_lente, material.tratamiento].filter(Boolean).join(" · ") || "Sin clasificación"}</span>
              {material.tarifas_vigentes === 0 && <Insignia tono="atencion">Sin precios vigentes</Insignia>}
              <button
                type="button"
                className="btn btn-borde btn-compacto"
                onClick={() => {
                  setMaterial(null);
                  setResultado(null);
                }}
              >
                Cambiar
              </button>
            </div>
          ) : (
            <div className="campo">
              <label htmlFor={idMaterial}>Buscar por código o nombre</label>
              <input
                id={idMaterial}
                type="search"
               
                placeholder="Ej. 101 o «antirreflejo»"
                value={busqueda}
                autoFocus
                onChange={(e) => setBusqueda(e.target.value)}
                aria-invalid={errores.materialId ? true : undefined}
              />
              {errores.materialId && <span className="campo-error">{errores.materialId}</span>}
              {materiales && (
                <ul className="lista-notas" aria-label="Materiales encontrados" style={{ marginTop: 8 }}>
                  {materiales.length === 0 && <li className="texto-suave">Sin resultados.</li>}
                  {materiales.map((m) => (
                    <li key={m.id}>
                      <button
                        type="button"
                        className="btn btn-borde btn-compacto"
                        onClick={() => {
                          setMaterial(m);
                          setBusqueda("");
                          setErrores((e) => ({ ...e, materialId: "" }));
                        }}
                      >
                        Elegir
                      </button>{" "}
                      <strong>{m.codigo}</strong> · {m.nombre}
                      <span className="texto-suave">
                        {[m.tipo_lente, m.tratamiento].filter(Boolean).map((t) => ` · ${t}`)}
                        {m.tarifas_vigentes === 0 ? " · sin precios vigentes" : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>

        <section className="tarjeta pila" aria-labelledby="paso-medida">
          <div className="botones-fila" style={{ justifyContent: "space-between", alignItems: "center" }}>
            <h2 id="paso-medida" className="subtitulo-formulario" style={{ margin: 0 }}>
              2. Medida
            </h2>
            {puede("pacientes.ver") && <UsarMedida alElegir={usarMedida} />}
          </div>
          {medida && (
            <p className={`aviso-carga ${medida.medida ? "aviso-carga-info" : "aviso-carga-atencion"}`} style={{ margin: 0 }} role="status">
              {medida.medida ? (
                <>
                  Medida de <strong>{`${medida.paciente.apellidos}, ${medida.paciente.nombres}`}</strong>:{" "}
                  {medida.medida.origen === "receta_externa" ? "receta externa" : "consulta"} del{" "}
                  {new Date(medida.medida.fecha).toLocaleDateString("es-BO", { timeZone: "America/La_Paz" })}.
                  {(medida.medida.add_od !== null || medida.medida.add_oi !== null) &&
                    ` ADD OD ${dioptria(medida.medida.add_od)} · OI ${dioptria(medida.medida.add_oi)} (no cambia el precio).`}
                  {medida.medida.dip_total !== null && ` DIP ${medida.medida.dip_total}.`} Puedes corregir los valores antes de cotizar.
                </>
              ) : (
                <>
                  <strong>{`${medida.paciente.apellidos}, ${medida.paciente.nombres}`}</strong> no tiene medidas registradas. Escribe la medida a mano.
                </>
              )}
            </p>
          )}
          <div className="tabla-caja">
            <table className="tabla tabla-ojos">
              <caption className="solo-lector">Medida por ojo</caption>
              <thead>
                <tr>
                  <th scope="col">Ojo</th>
                  <th scope="col">Esfera</th>
                  <th scope="col">Cilindro</th>
                  <th scope="col">Eje</th>
                </tr>
              </thead>
              <tbody>
                {(
                  [
                    ["od", "OD (derecho)", od],
                    ["oi", "OI (izquierdo)", oi],
                  ] as const
                ).map(([lado, nombre, ojo]) => (
                  <tr key={lado}>
                    <th scope="row">{nombre}</th>
                    {(["esfera", "cilindro", "eje"] as const).map((campo) => {
                      const error = errores[`${lado}.${campo}`];
                      return (
                        <td key={campo}>
                          <input
                            inputMode={campo === "eje" ? "numeric" : "decimal"}
                            aria-label={`${campo[0].toUpperCase()}${campo.slice(1)} ${lado.toUpperCase()}`}
                            value={ojo[campo]}
                            maxLength={campo === "eje" ? 3 : 7}
                            onChange={(e) => cambiarOjo(lado, campo, e.target.value)}
                            aria-invalid={error ? true : undefined}
                          />
                          {error && <span className="campo-error">{error}</span>}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="texto-suave" style={{ margin: 0, fontSize: 13 }}>
            Sin esfera o sin cilindro se cotiza con 0.00. El eje no cambia el precio.
          </p>
          {errorGeneral && (
            <p className="mensaje-error" role="alert">
              {errorGeneral}
            </p>
          )}
          <div className="botones-fila">
            <button type="submit" className="btn btn-principal" disabled={cotizando}>
              {cotizando ? "Cotizando…" : "Cotizar"}
            </button>
            <button type="button" className="btn btn-borde" onClick={limpiar}>
              Limpiar medida
            </button>
          </div>
        </section>
      </form>

      {resultado && <Resultado cotizacion={resultado} alConvertir={puede(PERMISO_REGISTRAR) ? convertirEnVenta : null} />}
      {!resultado && config && !config.reglaTotal && (
        <p className="texto-suave" style={{ fontSize: 13 }}>
          {config.avisoTotal}
        </p>
      )}
    </>
  );
}

function Resultado({ cotizacion, alConvertir }: { cotizacion: Cotizacion; alConvertir: (() => void) | null }) {
  const sinTarifa = [cotizacion.od, cotizacion.oi].some((o) => o && o.precio === null);
  return (
    <section className="tarjeta pila" aria-labelledby="titulo-resultado" aria-live="polite">
      <h2 id="titulo-resultado" className="subtitulo-formulario">
        3. Precio — {cotizacion.material.codigo} · {cotizacion.material.nombre}
      </h2>
      <div className="tabla-caja">
        <table className="tabla">
          <thead>
            <tr>
              <th scope="col">Ojo</th>
              <th scope="col">Medida</th>
              <th scope="col">Tarifa aplicada</th>
              <th scope="col" style={{ textAlign: "right" }}>
                Precio
              </th>
            </tr>
          </thead>
          <tbody>
            <FilaOjo nombre="OD" ojo={cotizacion.od} />
            <FilaOjo nombre="OI" ojo={cotizacion.oi} />
          </tbody>
          {cotizacion.total !== null && (
            <tfoot>
              <tr>
                <th scope="row" colSpan={3}>
                  Total (suma de ambos ojos)
                </th>
                <td style={{ textAlign: "right", fontWeight: 700 }}>{bolivianos(cotizacion.total)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {cotizacion.avisoTotal && (
        <p className={`aviso-carga ${cotizacion.reglaTotal ? "aviso-carga-atencion" : "aviso-carga-info"}`} style={{ margin: 0 }} role="status">
          {cotizacion.avisoTotal}
        </p>
      )}
      {alConvertir && (
        <div className="botones-fila">
          <button type="button" className="btn btn-principal" onClick={alConvertir} disabled={sinTarifa}>
            Convertir en venta
          </button>
          <span className="texto-suave" style={{ fontSize: 13, alignSelf: "center" }}>
            {sinTarifa ? "Falta la tarifa de algún ojo: no se puede vender así." : "Abre una venta nueva con este cristal; la cotización no se guarda."}
          </span>
        </div>
      )}
    </section>
  );
}

function FilaOjo({ nombre, ojo }: { nombre: string; ojo: OjoCotizado | null }) {
  if (!ojo) {
    return (
      <tr>
        <th scope="row">{nombre}</th>
        <td colSpan={3} className="texto-suave">
          Sin medida
        </td>
      </tr>
    );
  }
  return (
    <tr>
      <th scope="row">{nombre}</th>
      <td>
        Esf. {dioptria(ojo.esfera)} · Cil. {dioptria(ojo.cilindro)}
        {ojo.eje !== null ? ` · Eje ${ojo.eje}°` : ""}
      </td>
      <td>{ojo.tarifa ? `Esf. ${ojo.tarifa.esfera} · Cil. ${ojo.tarifa.cilindro}` : <span className="mensaje-error">{ojo.mensaje}</span>}</td>
      <td style={{ textAlign: "right", fontWeight: 600 }}>{ojo.precio !== null ? bolivianos(ojo.precio) : "—"}</td>
    </tr>
  );
}

/** Buscar un paciente y traer su última medida (consulta o receta externa). Queda auditado. */
function UsarMedida({ alElegir }: { alElegir: (p: PacienteListado, m: MedidaParaCotizar | null) => void }) {
  const [abierto, setAbierto] = useState(false);
  const [busqueda, setBusqueda] = useState("");
  const [resultados, setResultados] = useState<PacienteListado[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState<string | null>(null);

  useEffect(() => {
    const texto = busqueda.trim();
    if (texto.length < 2) {
      setResultados(null);
      return;
    }
    const control = new AbortController();
    const espera = window.setTimeout(() => {
      api
        .get<Pagina<PacienteListado>>("/pacientes", { consulta: { busqueda: texto, tamano: 8 }, senal: control.signal })
        .then((r) => setResultados(r.datos))
        .catch(() => undefined);
    }, 250);
    return () => {
      window.clearTimeout(espera);
      control.abort();
    };
  }, [busqueda]);

  async function elegir(p: PacienteListado) {
    setCargando(p.id);
    setError(null);
    try {
      const r = await api.get<{ medida: MedidaParaCotizar | null }>(`/cotizador/medida-paciente/${p.id}`);
      alElegir(p, r.medida);
      setAbierto(false);
      setBusqueda("");
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setCargando(null);
    }
  }

  if (!abierto) {
    return (
      <button type="button" className="btn btn-borde btn-compacto" onClick={() => setAbierto(true)}>
        Usar medida del paciente
      </button>
    );
  }
  return (
    <div className="campo campo-ancho" style={{ width: "100%" }}>
      <div className="botones-fila" style={{ alignItems: "center" }}>
        <input
          type="search"
         
          aria-label="Buscar paciente"
          placeholder="Nombre, apellido o C.I. (al menos 2 letras)"
          value={busqueda}
          autoFocus
          onChange={(e) => setBusqueda(e.target.value)}
          style={{ flex: 1 }}
        />
        <button type="button" className="btn btn-borde btn-compacto" onClick={() => setAbierto(false)}>
          Cancelar
        </button>
      </div>
      {error && <span className="campo-error">{error}</span>}
      {resultados && (
        <ul className="lista-notas" aria-label="Pacientes encontrados" style={{ marginTop: 8 }}>
          {resultados.length === 0 && <li className="texto-suave">Sin resultados.</li>}
          {resultados.map((p) => (
            <li key={p.id}>
              <button type="button" className="btn btn-borde btn-compacto" onClick={() => elegir(p)} disabled={cargando !== null}>
                {cargando === p.id ? "Trayendo…" : "Usar su medida"}
              </button>{" "}
              {p.apellidos}, {p.nombres}
              <span className="texto-suave">
                {p.ci ? ` · C.I. ${p.ci}` : ""}
                {p.tipo === "externo" ? " · externo" : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
