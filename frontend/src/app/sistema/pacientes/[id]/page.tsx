"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useId, useState, type KeyboardEvent, type ReactNode } from "react";
import { useSesion } from "@/components/sistema/SesionProvider";
import { useAvisos } from "@/components/ui/Avisos";
import { EstadoCarga, EstadoError, EstadoVacio } from "@/components/ui/Estados";
import { Insignia } from "@/components/ui/Insignia";
import { ModalConfirmacion } from "@/components/ui/ModalConfirmacion";
import { api, ErrorApi, mensajeDeError } from "@/lib/api";
import { fechaCorta, NOMBRE_TIPO, textoEdad, type PacienteFicha } from "@/lib/pacientes";

type Pestana = { clave: string; titulo: string };

function fechaHora(iso: string): string {
  return new Date(iso).toLocaleString("es-BO", { dateStyle: "short", timeStyle: "short" });
}

/**
 * Ficha del paciente: encabezado con sus datos y edad, y pestañas.
 * "Historia clínica" (solo con clinica.ver) y "Órdenes y pagos" (solo con ventas.ver) quedan
 * preparadas: se llenarán cuando se activen esos módulos (H6 y H8).
 */
export default function FichaPacientePage() {
  const { id } = useParams<{ id: string }>();
  const { puede } = useSesion();
  const avisos = useAvisos();
  const idPestanas = useId();
  const [paciente, setPaciente] = useState<PacienteFicha | null>(null);
  const [error, setError] = useState<{ estado: number; mensaje: string } | null>(null);
  const [reintento, setReintento] = useState(0);
  const [pestana, setPestana] = useState("datos");
  const [cambiarEstado, setCambiarEstado] = useState(false);

  useEffect(() => {
    setError(null);
    api
      .get<PacienteFicha>(`/pacientes/${id}`)
      .then(setPaciente)
      .catch((e) => setError({ estado: e instanceof ErrorApi ? e.estado : 0, mensaje: mensajeDeError(e) }));
  }, [id, reintento]);

  const pestanas: Pestana[] = [
    { clave: "datos", titulo: "Datos" },
    ...(puede("clinica.ver") ? [{ clave: "clinica", titulo: "Historia clínica" }] : []),
    ...(puede("ventas.ver") ? [{ clave: "ordenes", titulo: "Órdenes y pagos" }] : []),
  ];

  function moverPestana(e: KeyboardEvent<HTMLButtonElement>) {
    const i = pestanas.findIndex((p) => p.clave === pestana);
    const destino = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : null;
    if (destino === null) return;
    const siguiente = pestanas[(destino + pestanas.length) % pestanas.length];
    setPestana(siguiente.clave);
    document.getElementById(`${idPestanas}-${siguiente.clave}`)?.focus();
  }

  if (error) {
    return (
      <>
        <Link href="/sistema/pacientes" className="enlace-volver">
          ← Pacientes
        </Link>
        <div className="tarjeta">
          {error.estado === 404 ? (
            <EstadoVacio icono="buscar" titulo="Paciente no encontrado" descripcion="No existe o no pertenece a tu óptica." />
          ) : (
            <EstadoError mensaje={error.mensaje} alReintentar={() => setReintento((n) => n + 1)} />
          )}
        </div>
      </>
    );
  }
  if (!paciente) return <EstadoCarga />;

  const p = paciente;
  return (
    <>
      <div className="pagina-encabezado">
        <div>
          <Link href="/sistema/pacientes" className="enlace-volver">
            ← Pacientes
          </Link>
          <h1>
            {p.apellidos}, {p.nombres}
          </h1>
          <div className="ficha-insignias">
            <Insignia tono={p.tipo === "propio" ? "dorado" : "info"}>{NOMBRE_TIPO[p.tipo]}</Insignia>
            <Insignia tono={p.activo ? "exito" : "neutro"}>{p.activo ? "Activo" : "Inactivo"}</Insignia>
          </div>
        </div>
        {puede("pacientes.editar") && (
          <div className="botones-fila">
            <Link href={`/sistema/pacientes/${p.id}/editar`} className="btn btn-principal">
              Editar
            </Link>
            <button type="button" className="btn btn-borde" onClick={() => setCambiarEstado(true)}>
              {p.activo ? "Desactivar" : "Reactivar"}
            </button>
          </div>
        )}
      </div>

      <dl className="tarjeta ficha-resumen" aria-label="Resumen del paciente">
        <Dato titulo="Nº HC">{p.nro_historia ?? "—"}</Dato>
        <Dato titulo="C.I.">{p.ci ?? "—"}</Dato>
        <Dato titulo="Edad">{textoEdad(p.edad)}</Dato>
        <Dato titulo="Celular">{p.celular ?? "—"}</Dato>
        <Dato titulo="Ocupación">{p.ocupacion ?? "—"}</Dato>
      </dl>

      <div className="pestanas" role="tablist" aria-label="Secciones de la ficha">
        {pestanas.map((t) => (
          <button
            key={t.clave}
            id={`${idPestanas}-${t.clave}`}
            type="button"
            role="tab"
            aria-selected={pestana === t.clave}
            aria-controls={`${idPestanas}-${t.clave}-panel`}
            tabIndex={pestana === t.clave ? 0 : -1}
            className="pestana"
            onClick={() => setPestana(t.clave)}
            onKeyDown={moverPestana}
          >
            {t.titulo}
          </button>
        ))}
      </div>

      <section
        className="tarjeta"
        role="tabpanel"
        id={`${idPestanas}-${pestana}-panel`}
        aria-labelledby={`${idPestanas}-${pestana}`}
        tabIndex={0}
      >
        {pestana === "datos" && (
          <dl className="datos-lista">
            <Dato titulo="Nombres">{p.nombres}</Dato>
            <Dato titulo="Apellidos">{p.apellidos}</Dato>
            <Dato titulo="Tipo">{NOMBRE_TIPO[p.tipo]}</Dato>
            <Dato titulo="C.I.">{p.ci ?? "—"}</Dato>
            <Dato titulo="Fecha de nacimiento">{fechaCorta(p.fecha_nacimiento)}</Dato>
            <Dato titulo="Edad">{textoEdad(p.edad)}</Dato>
            <Dato titulo="Celular">{p.celular ?? "—"}</Dato>
            <Dato titulo="Ocupación">{p.ocupacion ?? "—"}</Dato>
            <Dato titulo="Dirección">{p.direccion ?? "—"}</Dato>
            <Dato titulo="Nº de historia clínica">{p.nro_historia ?? "—"}</Dato>
            <Dato titulo="Registrado en">{p.sucursal_registro ?? "—"}</Dato>
            <Dato titulo="Registrado por">
              {p.creado_por ?? "—"} · {fechaHora(p.creado_en)}
            </Dato>
            <Dato titulo="Última actualización">{fechaHora(p.actualizado_en)}</Dato>
          </dl>
        )}
        {pestana === "clinica" && (
          <EstadoVacio
            icono="clinica"
            titulo="Disponible cuando se active el módulo"
            descripcion="Aquí aparecerán las consultas, evaluaciones y refracciones del paciente."
          />
        )}
        {pestana === "ordenes" && (
          <EstadoVacio
            icono="ventas"
            titulo="Disponible cuando se active el módulo"
            descripcion="Aquí aparecerán las visitas con el lente encargado, la medida, el material y lo que pagó."
          />
        )}
      </section>

      <ModalConfirmacion
        abierto={cambiarEstado}
        titulo={p.activo ? "¿Desactivar paciente?" : "¿Reactivar paciente?"}
        textoConfirmar={p.activo ? "Desactivar" : "Reactivar"}
        peligro={p.activo}
        alCancelar={() => setCambiarEstado(false)}
        alConfirmar={async () => {
          const actualizado = await api.patch<PacienteFicha>(`/pacientes/${p.id}/estado`, { activo: !p.activo });
          setPaciente(actualizado);
          setCambiarEstado(false);
          avisos.mostrar({ tipo: "exito", mensaje: actualizado.activo ? "Paciente reactivado." : "Paciente desactivado." });
        }}
      >
        <p style={{ margin: 0 }}>
          {p.activo
            ? "No se borra: deja de aparecer en el listado de activos, pero conserva su ficha e historial. Puedes reactivarlo cuando quieras."
            : "Volverá a aparecer en el listado de pacientes activos."}
        </p>
      </ModalConfirmacion>
    </>
  );
}

function Dato({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div className="dato">
      <dt>{titulo}</dt>
      <dd>{children}</dd>
    </div>
  );
}
