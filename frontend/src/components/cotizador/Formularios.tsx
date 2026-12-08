"use client";

import { Campo, useFormulario, type Errores } from "@/components/ui/Formulario";
import { api } from "@/lib/api";
import { comoCampo, type FichaMaterial, type MaterialListado, type OpcionesCotizador, type Tarifa } from "@/lib/cotizador";

const FORMATO_LIMITE = /^[+-]?\d{1,3}([.,]\d{1,2})?$/;
const FORMATO_PRECIO = /^\d{1,8}([.,]\d{1,2})?$/;
const numero = (t: string) => Number(t.trim().replace(",", "."));

type DatosMaterial = { codigo: string; nombre: string; tipoLenteId: string; tratamientoId: string };

/** Alta o edición de un material: código numérico, nombre y clasificación opcional. */
export function FormularioMaterial({
  material,
  opciones,
  alGuardar,
  alCancelar,
}: {
  material: MaterialListado | null;
  opciones: OpcionesCotizador;
  alGuardar: (m: FichaMaterial) => void;
  alCancelar: () => void;
}) {
  const f = useFormulario<DatosMaterial>({
    inicial: {
      codigo: material?.codigo ?? "",
      nombre: material?.nombre ?? "",
      tipoLenteId: material?.tipo_lente_id ?? "",
      tratamientoId: material?.tratamiento_id ?? "",
    },
    validar: (v) => {
      const e: Errores<DatosMaterial> = {};
      if (!/^[0-9]{1,10}$/.test(v.codigo.trim())) e.codigo = "De 1 a 10 dígitos, solo números";
      if (!v.nombre.trim()) e.nombre = "El nombre es obligatorio";
      return e;
    },
    alEnviar: async (v) => {
      const cuerpo = { codigo: v.codigo.trim(), nombre: v.nombre, tipoLenteId: v.tipoLenteId || null, tratamientoId: v.tratamientoId || null };
      alGuardar(material ? await api.patch<FichaMaterial>(`/cotizador/materiales/${material.id}`, cuerpo) : await api.post<FichaMaterial>("/cotizador/materiales", cuerpo));
    },
  });
  const v = f.valores;
  // Una clasificación desactivada que el material ya tiene se sigue mostrando.
  const conActual = (tipo: "tipo_lente" | "tratamiento", id: string | null | undefined, nombre: string | null | undefined) =>
    id && !opciones[tipo].some((o) => o.id === id) ? [...opciones[tipo], { id, nombre: `${nombre ?? ""} (desactivado)` }] : opciones[tipo];
  return (
    <form className="formulario-grilla" onSubmit={f.enviar} noValidate>
      <Campo etiqueta="Código" error={f.errores.codigo} ayuda="Solo números, para elegirlo rápido" requerido>
        <input value={v.codigo} inputMode="numeric" maxLength={10} onChange={(e) => f.cambiar("codigo", e.target.value)} autoFocus />
      </Campo>
      <Campo etiqueta="Nombre" error={f.errores.nombre} requerido className="campo-doble">
        <input value={v.nombre} maxLength={150} onChange={(e) => f.cambiar("nombre", e.target.value)} />
      </Campo>
      <Campo etiqueta="Tipo de lente" error={f.errores.tipoLenteId}>
        <select value={v.tipoLenteId} onChange={(e) => f.cambiar("tipoLenteId", e.target.value)}>
          <option value="">Sin tipo</option>
          {conActual("tipo_lente", material?.tipo_lente_id, material?.tipo_lente).map((o) => (
            <option key={o.id} value={o.id}>
              {o.nombre}
            </option>
          ))}
        </select>
      </Campo>
      <Campo etiqueta="Tratamiento" error={f.errores.tratamientoId}>
        <select value={v.tratamientoId} onChange={(e) => f.cambiar("tratamientoId", e.target.value)}>
          <option value="">Sin tratamiento</option>
          {conActual("tratamiento", material?.tratamiento_id, material?.tratamiento).map((o) => (
            <option key={o.id} value={o.id}>
              {o.nombre}
            </option>
          ))}
        </select>
      </Campo>
      <Pie enviando={f.enviando} error={f.errorGeneral} textoGuardar={material ? "Guardar cambios" : "Crear material"} alCancelar={alCancelar} />
    </form>
  );
}

type DatosTarifa = {
  esferaDesde: string;
  esferaHasta: string;
  cilindroDesde: string;
  cilindroHasta: string;
  precio: string;
  vigenteDesde: string;
  vigenteHasta: string;
};

/** Alta o edición de una tarifa: rangos cerrados de esfera y cilindro, precio y vigencia. */
export function FormularioTarifa({
  materialId,
  tarifa,
  alGuardar,
  alCancelar,
}: {
  materialId: string;
  tarifa: Tarifa | null;
  alGuardar: (m: FichaMaterial) => void;
  alCancelar: () => void;
}) {
  const f = useFormulario<DatosTarifa>({
    inicial: {
      esferaDesde: comoCampo(tarifa?.esfera_desde),
      esferaHasta: comoCampo(tarifa?.esfera_hasta),
      cilindroDesde: comoCampo(tarifa?.cilindro_desde),
      cilindroHasta: comoCampo(tarifa?.cilindro_hasta),
      precio: tarifa ? tarifa.precio.toFixed(2) : "",
      vigenteDesde: tarifa?.vigente_desde ?? "",
      vigenteHasta: tarifa?.vigente_hasta ?? "",
    },
    validar: (v) => {
      const e: Errores<DatosTarifa> = {};
      for (const campo of ["esferaDesde", "esferaHasta", "cilindroDesde", "cilindroHasta"] as const) {
        if (!FORMATO_LIMITE.test(v[campo].trim())) e[campo] = "Número con signo opcional y hasta 2 decimales";
      }
      if (!e.esferaDesde && !e.esferaHasta && numero(v.esferaDesde) > numero(v.esferaHasta)) e.esferaHasta = "No puede ser menor que «desde»";
      if (!e.cilindroDesde && !e.cilindroHasta && numero(v.cilindroDesde) > numero(v.cilindroHasta)) e.cilindroHasta = "No puede ser menor que «desde»";
      if (!FORMATO_PRECIO.test(v.precio.trim())) e.precio = "Número de 0 o más con hasta 2 decimales";
      if (v.vigenteHasta && v.vigenteDesde && v.vigenteHasta < v.vigenteDesde) e.vigenteHasta = "No puede ser anterior a «desde»";
      return e;
    },
    alEnviar: async (v) => {
      const cuerpo = {
        esferaDesde: v.esferaDesde.trim(),
        esferaHasta: v.esferaHasta.trim(),
        cilindroDesde: v.cilindroDesde.trim(),
        cilindroHasta: v.cilindroHasta.trim(),
        precio: v.precio.trim(),
        vigenteDesde: v.vigenteDesde || null,
        vigenteHasta: v.vigenteHasta || null,
      };
      const ruta = `/cotizador/materiales/${materialId}/tarifas`;
      alGuardar(tarifa ? await api.patch<FichaMaterial>(`${ruta}/${tarifa.id}`, cuerpo) : await api.post<FichaMaterial>(ruta, cuerpo));
    },
  });
  const v = f.valores;
  const numerico = (campo: keyof DatosTarifa, etiqueta: string, ayuda?: string) => (
    <Campo etiqueta={etiqueta} error={f.errores[campo]} ayuda={ayuda} requerido>
      <input value={v[campo]} inputMode="decimal" maxLength={12} onChange={(e) => f.cambiar(campo, e.target.value)} />
    </Campo>
  );
  return (
    <form className="formulario-grilla" onSubmit={f.enviar} noValidate>
      {numerico("esferaDesde", "Esfera desde")}
      {numerico("esferaHasta", "Esfera hasta")}
      {numerico("cilindroDesde", "Cilindro desde")}
      {numerico("cilindroHasta", "Cilindro hasta")}
      {numerico("precio", "Precio (Bs)")}
      <Campo etiqueta="Vigente desde" error={f.errores.vigenteDesde} ayuda="Vacío = hoy">
        <input type="date" value={v.vigenteDesde} onChange={(e) => f.cambiar("vigenteDesde", e.target.value)} />
      </Campo>
      <Campo etiqueta="Vigente hasta" error={f.errores.vigenteHasta} ayuda="Vacío = sin fecha de fin">
        <input type="date" value={v.vigenteHasta} onChange={(e) => f.cambiar("vigenteHasta", e.target.value)} />
      </Campo>
      <p className="texto-suave campo-ancho" style={{ margin: 0, fontSize: 13 }}>
        Los rangos incluyen sus bordes: «-2.00 a 2.00» y «2.00 a 4.00» se solapan en 2.00. Dos tarifas activas del mismo material no pueden solaparse en
        esfera, cilindro y vigencia a la vez.
      </p>
      <Pie enviando={f.enviando} error={f.errorGeneral} textoGuardar={tarifa ? "Guardar cambios" : "Agregar tarifa"} alCancelar={alCancelar} />
    </form>
  );
}

function Pie({ enviando, error, textoGuardar, alCancelar }: { enviando: boolean; error: string | null; textoGuardar: string; alCancelar: () => void }) {
  return (
    <div className="formulario-pie">
      {error && (
        <p className="mensaje-error" role="alert">
          {error}
        </p>
      )}
      <div className="botones-fila">
        <button type="submit" className="btn btn-principal" disabled={enviando}>
          {enviando ? "Guardando…" : textoGuardar}
        </button>
        <button type="button" className="btn btn-borde" onClick={alCancelar} disabled={enviando}>
          Cancelar
        </button>
      </div>
    </div>
  );
}
