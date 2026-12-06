"use client";

import { useState } from "react";
import { useSesion } from "@/components/sistema/SesionProvider";
import { SinAcceso } from "@/components/sistema/SinAcceso";
import { useAvisos } from "@/components/ui/Avisos";
import { BotonExportar } from "@/components/ui/BotonExportar";
import { EstadoCarga, EstadoError, EstadoVacio } from "@/components/ui/Estados";
import { Campo, ErrorFormulario, useFormulario } from "@/components/ui/Formulario";
import { Insignia } from "@/components/ui/Insignia";
import { ModalConfirmacion } from "@/components/ui/ModalConfirmacion";
import { ErrorApi } from "@/lib/api";

const espera = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

type Ejemplo = { nombre: string; correo: string; tipo: string };

/**
 * Guía de componentes (solo administrador general, fuera del menú): /sistema/componentes.
 * Muestra cada pieza reutilizable con datos ficticios, en el tema actual, para revisarlas
 * antes de usarlas en los módulos. No guarda nada.
 */
export default function GuiaComponentes() {
  const { sesion } = useSesion();
  const avisos = useAvisos();
  const [modal, setModal] = useState<"normal" | "peligro" | null>(null);

  const formulario = useFormulario<Ejemplo>({
    inicial: { nombre: "", correo: "", tipo: "" },
    validar: (v) => ({
      nombre: v.nombre.trim() ? undefined : "Escribe el nombre",
      correo: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.correo) ? undefined : "Escribe un correo válido",
      tipo: v.tipo ? undefined : "Elige un tipo",
    }),
    alEnviar: async (v) => {
      await espera(600);
      // Simula la respuesta de validación del backend para un caso conocido.
      if (v.correo.toLowerCase() === "ocupado@demo.test") {
        throw new ErrorApi(400, "Ese correo ya está registrado", [{ campo: "correo", mensajes: ["Ese correo ya está registrado"] }]);
      }
      avisos.mostrar({ tipo: "exito", mensaje: `Ejemplo válido: ${v.nombre} (no se guardó nada).` });
    },
  });

  if (!sesion.usuario.esAdministradorGeneral) return <SinAcceso seccion="Guía de componentes" />;

  const { valores, errores, cambiar } = formulario;

  return (
    <>
      <div>
        <h1>Guía de componentes</h1>
        <p className="texto-suave" style={{ margin: "6px 0 0" }}>
          Piezas reutilizables del sistema con datos ficticios. Cambia el tema y el tamaño de la ventana para revisarlas.
        </p>
      </div>

      <section className="tarjeta seccion-guia">
        <h2>Insignias</h2>
        <div className="fila-guia">
          <Insignia>Neutro</Insignia>
          <Insignia tono="exito">Activo</Insignia>
          <Insignia tono="atencion">Pendiente</Insignia>
          <Insignia tono="error">Anulado</Insignia>
          <Insignia tono="info">Externo</Insignia>
          <Insignia tono="dorado">Propio</Insignia>
        </div>
      </section>

      <section className="tarjeta seccion-guia">
        <h2>Avisos</h2>
        <div className="fila-guia">
          <button type="button" className="btn btn-borde" onClick={() => avisos.mostrar({ tipo: "exito", mensaje: "Paciente guardado." })}>
            Éxito
          </button>
          <button type="button" className="btn btn-borde" onClick={() => avisos.mostrar({ tipo: "info", mensaje: "Hay 3 órdenes listas para entregar." })}>
            Información
          </button>
          <button type="button" className="btn btn-borde" onClick={() => avisos.mostrar({ tipo: "atencion", mensaje: "El stock de este modelo es bajo." })}>
            Atención
          </button>
          <button type="button" className="btn btn-borde" onClick={() => avisos.mostrar({ tipo: "error", mensaje: "No hay conexión con el servidor." })}>
            Error
          </button>
        </div>
      </section>

      <section className="tarjeta seccion-guia">
        <h2>Modal de confirmación y exportar</h2>
        <div className="fila-guia">
          <button type="button" className="btn btn-principal" onClick={() => setModal("normal")}>
            Confirmar acción
          </button>
          <button type="button" className="btn btn-peligro" onClick={() => setModal("peligro")}>
            Desactivar (peligro)
          </button>
          <BotonExportar alExportar={() => espera(800)} />
        </div>
        <ModalConfirmacion
          abierto={modal !== null}
          titulo={modal === "peligro" ? "¿Desactivar este registro?" : "¿Guardar los cambios?"}
          textoConfirmar={modal === "peligro" ? "Desactivar" : "Guardar"}
          peligro={modal === "peligro"}
          alCancelar={() => setModal(null)}
          alConfirmar={async () => {
            await espera(600);
            setModal(null);
            avisos.mostrar({ tipo: "exito", mensaje: "Acción confirmada (ejemplo)." });
          }}
        >
          <p>{modal === "peligro" ? "El registro dejará de aparecer en los listados. No se borra: se puede reactivar." : "Se guardarán los datos del formulario."}</p>
        </ModalConfirmacion>
      </section>

      <section className="tarjeta seccion-guia">
        <h2>Formulario con validación</h2>
        <p className="texto-suave" style={{ margin: 0, fontSize: 14 }}>
          Prueba enviarlo vacío, o con el correo <code>ocupado@demo.test</code> para ver un error devuelto por el servidor.
        </p>
        <form className="formulario-grilla" onSubmit={formulario.enviar} noValidate>
          <Campo etiqueta="Nombre" error={errores.nombre} requerido>
            <input type="text" value={valores.nombre} onChange={(e) => cambiar("nombre", e.target.value)} />
          </Campo>
          <Campo etiqueta="Correo" error={errores.correo} ayuda="Se usa para ingresar al sistema." requerido>
            <input type="email" value={valores.correo} onChange={(e) => cambiar("correo", e.target.value)} />
          </Campo>
          <Campo etiqueta="Tipo" error={errores.tipo} requerido>
            <select value={valores.tipo} onChange={(e) => cambiar("tipo", e.target.value)}>
              <option value="">Elige…</option>
              <option value="propio">Propio</option>
              <option value="externo">Externo</option>
            </select>
          </Campo>
          <div className="formulario-pie">
            <ErrorFormulario>{formulario.errorGeneral}</ErrorFormulario>
            <div className="fila-guia">
              <button type="submit" className="btn btn-principal" disabled={formulario.enviando}>
                {formulario.enviando ? "Guardando…" : "Guardar"}
              </button>
              <button type="button" className="btn btn-borde" onClick={() => formulario.reiniciar()} disabled={formulario.enviando}>
                Limpiar
              </button>
            </div>
          </div>
        </form>
      </section>

      <section className="seccion-guia">
        <h2>Estados</h2>
        <div className="grilla-modulos">
          <div className="tarjeta">
            <EstadoCarga />
          </div>
          <div className="tarjeta">
            <EstadoVacio titulo="Todavía no hay registros" descripcion="Cuando registres el primero, aparecerá aquí." />
          </div>
          <div className="tarjeta">
            <EstadoError mensaje="No hay conexión con el servidor." alReintentar={() => avisos.mostrar({ mensaje: "Reintentando (ejemplo)." })} />
          </div>
        </div>
      </section>

      <p className="texto-suave" style={{ fontSize: 14, margin: 0 }}>
        La tabla con paginación, orden y búsqueda en el servidor se ve en funcionamiento en Pacientes.
      </p>
    </>
  );
}
