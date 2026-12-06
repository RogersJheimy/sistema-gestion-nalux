"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useSesion } from "@/components/sistema/SesionProvider";
import { Campo, useFormulario, type Errores } from "@/components/ui/Formulario";
import { ModalConfirmacion } from "@/components/ui/ModalConfirmacion";
import { api, ErrorApi } from "@/lib/api";
import {
  edadDesde,
  fechaCorta,
  textoEdad,
  type DatosPaciente,
  type PacienteCoincidente,
  type PacienteFicha,
  type PosiblesDuplicados,
} from "@/lib/pacientes";

type Props = {
  /** Sin id: registrar. Con id: editar ese paciente. */
  idPaciente?: string;
  inicial: DatosPaciente;
  alGuardar: (paciente: PacienteFicha) => void;
  alCancelar: () => void;
};

const SIN_DUPLICADOS: PosiblesDuplicados = { porCi: [], porNombreFecha: [] };

function hoyLocal(): string {
  const h = new Date();
  return `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, "0")}-${String(h.getDate()).padStart(2, "0")}`;
}

function validar(v: DatosPaciente): Errores<DatosPaciente> {
  return {
    nombres: v.nombres.trim() ? undefined : "Los nombres son obligatorios",
    apellidos: v.apellidos.trim() ? undefined : "Los apellidos son obligatorios",
    fechaNacimiento:
      v.fechaNacimiento && v.fechaNacimiento > hoyLocal()
        ? "La fecha de nacimiento no puede ser futura"
        : v.fechaNacimiento && v.fechaNacimiento < "1900-01-01"
          ? "La fecha de nacimiento no puede ser anterior a 1900"
          : undefined,
    celular: v.celular.trim() && !/^(?=.*\d)[0-9+\- ]+$/.test(v.celular.trim()) ? 'Solo números, espacios, "+" y "-"' : undefined,
  };
}

/**
 * Formulario de registro y edición de pacientes (mismo formulario para ambos).
 *
 * Duplicados: mientras se escribe, consulta GET /api/pacientes/posibles-duplicados y avisa.
 * - C.I. repetido: el servidor no deja guardar (es único por óptica).
 * - Mismo nombre y fecha de nacimiento: el servidor responde 409 y aquí se pide confirmar
 *   ("Registrar de todos modos"), que reenvía con confirmarDuplicado.
 */
export function FormularioPaciente({ idPaciente, inicial, alGuardar, alCancelar }: Props) {
  const { sucursalActiva } = useSesion();
  const editando = !!idPaciente;
  const [duplicados, setDuplicados] = useState<PosiblesDuplicados>(SIN_DUPLICADOS);
  const [confirmar, setConfirmar] = useState<PacienteCoincidente[] | null>(null);

  async function guardar(valores: DatosPaciente, confirmarDuplicado = false): Promise<void> {
    const cuerpo = { ...valores, ...(confirmarDuplicado ? { confirmarDuplicado: true } : {}) };
    const paciente = editando
      ? await api.patch<PacienteFicha>(`/pacientes/${idPaciente}`, cuerpo)
      : await api.post<PacienteFicha>("/pacientes", cuerpo);
    alGuardar(paciente);
  }

  const f = useFormulario<DatosPaciente>({
    inicial,
    validar,
    alEnviar: async (valores) => {
      try {
        await guardar(valores);
      } catch (e) {
        if (e instanceof ErrorApi && e.estado === 409 && e.datos.motivo === "nombre_fecha") {
          setConfirmar((e.datos.duplicados as PacienteCoincidente[]) ?? []);
        }
        throw e;
      }
    },
  });
  const { valores } = f;

  // Aviso de posibles duplicados mientras se escribe (espera 500 ms entre teclas).
  useEffect(() => {
    const ci = valores.ci.trim();
    const conNombreFecha = valores.nombres.trim() && valores.apellidos.trim() && /^\d{4}-\d{2}-\d{2}$/.test(valores.fechaNacimiento);
    if (!ci && !conNombreFecha) {
      setDuplicados(SIN_DUPLICADOS);
      return;
    }
    const control = new AbortController();
    const espera = window.setTimeout(() => {
      api
        .get<PosiblesDuplicados>("/pacientes/posibles-duplicados", {
          senal: control.signal,
          consulta: {
            ci: ci || undefined,
            nombres: conNombreFecha ? valores.nombres : undefined,
            apellidos: conNombreFecha ? valores.apellidos : undefined,
            fechaNacimiento: conNombreFecha ? valores.fechaNacimiento : undefined,
            excluirId: idPaciente,
          },
        })
        .then(setDuplicados)
        .catch(() => setDuplicados(SIN_DUPLICADOS)); // el aviso es una ayuda: el servidor vuelve a comprobar al guardar
    }, 500);
    return () => {
      window.clearTimeout(espera);
      control.abort();
    };
  }, [valores.ci, valores.nombres, valores.apellidos, valores.fechaNacimiento, idPaciente]);

  const edad = edadDesde(valores.fechaNacimiento);
  const sinSucursal = !editando && !sucursalActiva;
  const hayDuplicados = duplicados.porCi.length > 0 || duplicados.porNombreFecha.length > 0;

  return (
    <>
      <form className="formulario-grilla" onSubmit={f.enviar} noValidate>
        <Campo etiqueta="Tipo de paciente" requerido ayuda="Propio: se mide en la óptica. Externo: trae su propia receta.">
          <select value={valores.tipo} onChange={(e) => f.cambiar("tipo", e.target.value as DatosPaciente["tipo"])}>
            <option value="propio">Propio</option>
            <option value="externo">Externo</option>
          </select>
        </Campo>
        <Campo etiqueta="Nombres" requerido error={f.errores.nombres}>
          <input value={valores.nombres} onChange={(e) => f.cambiar("nombres", e.target.value)} maxLength={100} autoComplete="off" />
        </Campo>
        <Campo etiqueta="Apellidos" requerido error={f.errores.apellidos}>
          <input value={valores.apellidos} onChange={(e) => f.cambiar("apellidos", e.target.value)} maxLength={100} autoComplete="off" />
        </Campo>
        <Campo etiqueta="C.I." error={f.errores.ci} ayuda="Opcional por ahora. No se puede repetir en la óptica.">
          <input value={valores.ci} onChange={(e) => f.cambiar("ci", e.target.value)} maxLength={20} autoComplete="off" />
        </Campo>
        <Campo
          etiqueta="Fecha de nacimiento"
          error={f.errores.fechaNacimiento}
          ayuda={edad !== null ? `Edad: ${textoEdad(edad)} (se calcula sola)` : "La edad se calcula sola."}
        >
          <input type="date" value={valores.fechaNacimiento} onChange={(e) => f.cambiar("fechaNacimiento", e.target.value)} min="1900-01-01" max={hoyLocal()} />
        </Campo>
        <Campo etiqueta="Celular" error={f.errores.celular}>
          <input type="tel" inputMode="tel" value={valores.celular} onChange={(e) => f.cambiar("celular", e.target.value)} maxLength={30} autoComplete="off" />
        </Campo>
        <Campo etiqueta="Ocupación" error={f.errores.ocupacion}>
          <input value={valores.ocupacion} onChange={(e) => f.cambiar("ocupacion", e.target.value)} maxLength={100} />
        </Campo>
        <Campo etiqueta="Nº de historia clínica" error={f.errores.nroHistoria} ayuda="Opcional. El formato lo definirá la óptica.">
          <input value={valores.nroHistoria} onChange={(e) => f.cambiar("nroHistoria", e.target.value)} maxLength={30} autoComplete="off" />
        </Campo>
        <Campo etiqueta="Dirección" error={f.errores.direccion} className="campo-ancho">
          <textarea value={valores.direccion} onChange={(e) => f.cambiar("direccion", e.target.value)} maxLength={300} rows={2} />
        </Campo>

        {hayDuplicados && (
          <div className="aviso-duplicados campo-ancho" role="status" aria-live="polite">
            <strong>Posibles duplicados</strong>
            {duplicados.porCi.length > 0 && (
              <div>
                Ya hay un paciente con este C.I. No se puede registrar otro igual:
                <ListaCoincidencias lista={duplicados.porCi} />
              </div>
            )}
            {duplicados.porNombreFecha.length > 0 && (
              <div>
                Hay pacientes con el mismo nombre y fecha de nacimiento. Revisa si es la misma persona:
                <ListaCoincidencias lista={duplicados.porNombreFecha} />
              </div>
            )}
          </div>
        )}

        <div className="formulario-pie">
          {f.errorGeneral && (
            <p className="mensaje-error" role="alert">
              {f.errorGeneral}
            </p>
          )}
          {!editando && (
            <p className="texto-suave" style={{ margin: 0, fontSize: 14 }}>
              {sucursalActiva
                ? `Se registrará en: ${sucursalActiva.nombre}`
                : "Elige una sucursal activa en la barra superior para poder registrar pacientes."}
            </p>
          )}
          <div className="botones-fila">
            <button type="submit" className="btn btn-principal" disabled={f.enviando || sinSucursal}>
              {f.enviando ? "Guardando…" : editando ? "Guardar cambios" : "Registrar paciente"}
            </button>
            <button type="button" className="btn btn-borde" onClick={alCancelar} disabled={f.enviando}>
              Cancelar
            </button>
          </div>
        </div>
      </form>

      <ModalConfirmacion
        abierto={confirmar !== null}
        titulo="¿Es otra persona?"
        textoConfirmar={editando ? "Guardar de todos modos" : "Registrar de todos modos"}
        alCancelar={() => setConfirmar(null)}
        alConfirmar={async () => {
          await guardar(valores, true);
          setConfirmar(null);
        }}
      >
        <p style={{ marginTop: 0 }}>Ya hay pacientes con el mismo nombre y fecha de nacimiento:</p>
        <ListaCoincidencias lista={confirmar ?? []} />
        <p style={{ marginBottom: 0 }}>Continúa solo si estás seguro de que es una persona distinta.</p>
      </ModalConfirmacion>
    </>
  );
}

function ListaCoincidencias({ lista }: { lista: PacienteCoincidente[] }) {
  return (
    <ul className="lista-coincidencias">
      {lista.map((p) => (
        <li key={p.id}>
          <Link href={`/sistema/pacientes/${p.id}`} target="_blank" rel="noopener">
            {p.apellidos}, {p.nombres}
          </Link>
          <span className="texto-suave">
            {" "}
            · C.I. {p.ci ?? "—"} · Nac. {fechaCorta(p.fecha_nacimiento)}
            {!p.activo && " · inactivo"}
          </span>
        </li>
      ))}
    </ul>
  );
}
