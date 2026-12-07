"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { FormularioConsulta } from "@/components/clinica/FormularioConsulta";
import { VistaConsulta } from "@/components/clinica/VistaConsulta";
import { EstadoCarga, EstadoError, EstadoVacio } from "@/components/ui/Estados";
import { Insignia } from "@/components/ui/Insignia";
import { api, ErrorApi, mensajeDeError } from "@/lib/api";
import { fechaLarga, hayRefraccion, NOMBRE_ESTADO, type FichaConsulta } from "@/lib/clinica";
import { textoEdad } from "@/lib/pacientes";

/**
 * Una consulta. Borrador propio (o de cualquiera, para la administradora general): formulario en
 * pasos. Cerrada o borrador ajeno: solo lectura, con notas, fotos y receta.
 * Abrir esta página queda en la auditoría (ver_historia).
 */
export default function ConsultaPage() {
  const { id } = useParams<{ id: string }>();
  const [ficha, setFicha] = useState<FichaConsulta | null>(null);
  const [error, setError] = useState<{ estado: number; mensaje: string } | null>(null);
  const [reintento, setReintento] = useState(0);

  useEffect(() => {
    setError(null);
    api
      .get<FichaConsulta>(`/consultas/${id}`)
      .then(setFicha)
      .catch((e) => setError({ estado: e instanceof ErrorApi ? e.estado : 0, mensaje: mensajeDeError(e) }));
  }, [id, reintento]);

  if (error) {
    return (
      <>
        <Link href="/sistema/consulta-clinica" className="enlace-volver">
          ← Consulta clínica
        </Link>
        <div className="tarjeta">
          {error.estado === 404 ? (
            <EstadoVacio icono="buscar" titulo="Consulta no encontrada" descripcion="No existe o no pertenece a tu óptica." />
          ) : (
            <EstadoError mensaje={error.mensaje} alReintentar={() => setReintento((n) => n + 1)} />
          )}
        </div>
      </>
    );
  }
  if (!ficha) return <EstadoCarga />;

  const p = ficha.paciente;
  const editable = ficha.estado === "borrador" && ficha.puede_editar;
  return (
    <>
      <div className="pagina-encabezado">
        <div>
          <Link href={`/sistema/pacientes/${p.id}`} className="enlace-volver">
            ← {p.apellidos}, {p.nombres}
          </Link>
          <h1>Consulta del {fechaLarga(ficha.fecha_hora)}</h1>
          <div className="ficha-insignias">
            <Insignia tono={ficha.estado === "cerrada" ? "exito" : "atencion"}>{NOMBRE_ESTADO[ficha.estado]}</Insignia>
            {!p.activo && <Insignia tono="neutro">Paciente inactivo</Insignia>}
          </div>
        </div>
        {ficha.estado === "cerrada" && hayRefraccion(ficha.refracciones.final) && (
          <a href={`/api/consultas/${ficha.id}/receta`} target="_blank" rel="noopener noreferrer" className="btn btn-principal">
            Imprimir receta
          </a>
        )}
      </div>

      <dl className="tarjeta ficha-resumen" aria-label="Datos de la consulta">
        <div className="dato">
          <dt>Edad</dt>
          <dd>{textoEdad(p.edad)}</dd>
        </div>
        <div className="dato">
          <dt>C.I.</dt>
          <dd>{p.ci ?? "—"}</dd>
        </div>
        <div className="dato">
          <dt>Ocupación</dt>
          <dd>{p.ocupacion ?? "—"}</dd>
        </div>
        <div className="dato">
          <dt>Profesional</dt>
          <dd>{ficha.profesional}</dd>
        </div>
        <div className="dato">
          <dt>Sucursal</dt>
          <dd>{ficha.sucursal}</dd>
        </div>
        {ficha.cerrada_en && (
          <div className="dato">
            <dt>Cerrada</dt>
            <dd>
              {fechaLarga(ficha.cerrada_en)}
              {ficha.cerrada_por ? ` · ${ficha.cerrada_por}` : ""}
            </dd>
          </div>
        )}
      </dl>

      {ficha.estado === "borrador" && !ficha.puede_editar && (
        <p className="aviso-duplicados" role="status">
          Este borrador lo abrió {ficha.profesional}: solo esa persona o la administradora general pueden completarlo y cerrarlo.
        </p>
      )}

      {editable ? <FormularioConsulta key={ficha.id} ficha={ficha} alCambiar={setFicha} /> : <VistaConsulta ficha={ficha} alCambiar={setFicha} />}
    </>
  );
}
