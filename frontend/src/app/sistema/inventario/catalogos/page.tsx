"use client";

import { useId, useState, type KeyboardEvent } from "react";
import { NavInventario } from "@/components/inventario/NavInventario";
import { SinAcceso } from "@/components/sistema/SinAcceso";
import { useSesion } from "@/components/sistema/SesionProvider";
import { useAvisos } from "@/components/ui/Avisos";
import { Campo, useFormulario, type Errores } from "@/components/ui/Formulario";
import { Insignia } from "@/components/ui/Insignia";
import { ModalConfirmacion } from "@/components/ui/ModalConfirmacion";
import { TablaDatos, type Columna } from "@/components/ui/TablaDatos";
import { api } from "@/lib/api";
import { CATALOGOS, NOMBRE_CATALOGO, NOMBRE_CATALOGO_PLURAL, type Catalogo, type Categoria, type Proveedor, type ValorCatalogo } from "@/lib/inventario";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";

type Seccion = "categoria" | Catalogo | "proveedor";
type Fila = Categoria | ValorCatalogo | Proveedor;
type EstadoFiltro = "activos" | "inactivos" | "todos";

const SECCIONES: { clave: Seccion; titulo: string; singular: string }[] = [
  { clave: "categoria", titulo: "Categorías", singular: "categoría" },
  ...CATALOGOS.map((c) => ({ clave: c as Seccion, titulo: NOMBRE_CATALOGO_PLURAL[c], singular: NOMBRE_CATALOGO[c].toLowerCase() })),
  { clave: "proveedor", titulo: "Proveedores", singular: "proveedor" },
];

function rutaDe(s: Seccion): string {
  return s === "categoria" ? "/inventario/categorias" : s === "proveedor" ? "/inventario/proveedores" : "/inventario/valores";
}

/**
 * Catálogos editables del inventario: categorías (con "lleva stock" o "por pedido"), tipos de montura,
 * materiales, colores, tallas, marcas y proveedores. Son de cada óptica; nada se borra, se desactiva.
 */
export default function CatalogosPage() {
  const { puede } = useSesion();
  const avisos = useAvisos();
  const idPestanas = useId();
  const [seccion, setSeccion] = useState<Seccion>("categoria");
  const [estado, setEstado] = useState<EstadoFiltro>("activos");
  const [editando, setEditando] = useState<{ fila: Fila | null } | null>(null);
  const [cambiando, setCambiando] = useState<Fila | null>(null);
  const [recargar, setRecargar] = useState(0);
  if (!puede("inventario.ver")) return <SinAcceso seccion="Catálogos de inventario" />;
  const editar = puede("inventario.editar");
  const actual = SECCIONES.find((s) => s.clave === seccion)!;

  function elegir(s: Seccion) {
    setSeccion(s);
    setEditando(null);
  }
  function mover(e: KeyboardEvent<HTMLButtonElement>) {
    const i = SECCIONES.findIndex((s) => s.clave === seccion);
    const destino = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : null;
    if (destino === null) return;
    const siguiente = SECCIONES[(destino + SECCIONES.length) % SECCIONES.length];
    elegir(siguiente.clave);
    document.getElementById(`${idPestanas}-${siguiente.clave}`)?.focus();
  }

  const columnas: Columna<Fila>[] = [
    { clave: "nombre", titulo: "Nombre", ordenable: true, celda: (f) => <strong>{f.nombre}</strong> },
    ...(seccion === "categoria"
      ? [
          {
            clave: "controla_stock",
            titulo: "Stock",
            ordenable: true,
            celda: (f: Fila) => ((f as Categoria).controla_stock ? "Lleva stock" : <Insignia tono="info">Por pedido</Insignia>),
          },
        ]
      : []),
    ...(seccion === "proveedor"
      ? [
          { clave: "contacto", titulo: "Contacto", celda: (f: Fila) => (f as Proveedor).contacto ?? "—" },
          { clave: "telefono", titulo: "Teléfono", celda: (f: Fila) => (f as Proveedor).telefono ?? "—" },
        ]
      : []),
    { clave: "cantidad_productos", titulo: "Productos", alinear: "derecha", celda: (f) => f.cantidad_productos },
    { clave: "estado", titulo: "Estado", celda: (f) => <Insignia tono={f.activo ? "exito" : "neutro"}>{f.activo ? "Activo" : "Inactivo"}</Insignia> },
    ...(editar
      ? [
          {
            clave: "acciones",
            titulo: "Acciones",
            celda: (f: Fila) => (
              <div className="botones-fila">
                <button type="button" className="btn btn-borde btn-compacto" onClick={() => setEditando({ fila: f })}>
                  Editar
                </button>
                <button type="button" className="btn btn-borde btn-compacto" onClick={() => setCambiando(f)}>
                  {f.activo ? "Desactivar" : "Reactivar"}
                </button>
              </div>
            ),
          },
        ]
      : []),
  ];

  return (
    <>
      <EncabezadoPagina
        titulo="Catálogos de inventario"
        migas={[{ texto: "Inicio", href: "/sistema" }, { texto: "Inventario", href: "/sistema/inventario" }, { texto: "Catálogos de inventario" }]}
        descripcion={<>Los valores que se eligen al registrar productos. Un valor desactivado deja de ofrecerse, pero los productos que lo usan lo conservan.</>}
      />
      <NavInventario />

      <div className="pestanas pestanas-secundarias" role="tablist" aria-label="Catálogos">
        {SECCIONES.map((s) => (
          <button
            key={s.clave}
            id={`${idPestanas}-${s.clave}`}
            type="button"
            role="tab"
            aria-selected={seccion === s.clave}
            aria-controls={`${idPestanas}-panel`}
            tabIndex={seccion === s.clave ? 0 : -1}
            className="pestana"
            onClick={() => elegir(s.clave)}
            onKeyDown={mover}
          >
            {s.titulo}
          </button>
        ))}
      </div>

      <section id={`${idPestanas}-panel`} role="tabpanel" aria-labelledby={`${idPestanas}-${seccion}`} className="pila">
        {editando && (
          <div className="tarjeta">
            <h2 className="subtitulo-formulario">{editando.fila ? `Editar ${actual.singular}` : `Nuevo valor: ${actual.singular}`}</h2>
            <FormularioCatalogo
              key={`${seccion}-${editando.fila?.id ?? "nuevo"}`}
              seccion={seccion}
              fila={editando.fila}
              alCancelar={() => setEditando(null)}
              alGuardar={(f) => {
                setEditando(null);
                setRecargar((n) => n + 1);
                avisos.mostrar({ tipo: "exito", mensaje: `Se guardó «${f.nombre}».` });
              }}
            />
          </div>
        )}
        <div className="barra-filtros" role="group" aria-label="Filtros">
          <label>
            <span>Estado</span>
            <select value={estado} onChange={(e) => setEstado(e.target.value as EstadoFiltro)}>
              <option value="activos">Activos</option>
              <option value="inactivos">Inactivos</option>
              <option value="todos">Todos</option>
            </select>
          </label>
        </div>
        <TablaDatos<Fila>
          key={seccion}
          ruta={rutaDe(seccion)}
          etiqueta={actual.titulo}
          columnas={columnas}
          claveFila={(f) => f.id}
          buscador="Buscar por nombre"
          ordenInicial={{ columna: "nombre", direccion: "asc" }}
          filtros={{ estado, catalogo: seccion !== "categoria" && seccion !== "proveedor" ? seccion : undefined }}
          recargar={recargar}
          vacio={{ titulo: `No hay ${actual.titulo.toLowerCase()} ${estado === "inactivos" ? "inactivos" : "registrados"}` }}
          acciones={
            editar ? (
              <button type="button" className="btn btn-principal" onClick={() => setEditando({ fila: null })}>
                Agregar
              </button>
            ) : undefined
          }
        />
      </section>

      <ModalConfirmacion
        abierto={cambiando !== null}
        titulo={cambiando?.activo ? `¿Desactivar «${cambiando?.nombre}»?` : `¿Reactivar «${cambiando?.nombre}»?`}
        textoConfirmar={cambiando?.activo ? "Desactivar" : "Reactivar"}
        peligro={!!cambiando?.activo}
        alCancelar={() => setCambiando(null)}
        alConfirmar={async () => {
          if (!cambiando) return;
          await api.patch(`${rutaDe(seccion)}/${cambiando.id}/estado`, { activo: !cambiando.activo });
          avisos.mostrar({ tipo: "exito", mensaje: cambiando.activo ? `«${cambiando.nombre}» desactivado.` : `«${cambiando.nombre}» reactivado.` });
          setCambiando(null);
          setRecargar((n) => n + 1);
        }}
      >
        <p className="m-0">
          {cambiando?.activo
            ? `Ya no se ofrecerá al registrar productos. Los ${cambiando.cantidad_productos} producto(s) que lo usan lo conservan.`
            : "Volverá a ofrecerse al registrar productos."}
        </p>
      </ModalConfirmacion>
    </>
  );
}

type Datos = { nombre: string; controlaStock: boolean; contacto: string; telefono: string; notas: string };

function FormularioCatalogo({
  seccion,
  fila,
  alGuardar,
  alCancelar,
}: {
  seccion: Seccion;
  fila: Fila | null;
  alGuardar: (f: Fila) => void;
  alCancelar: () => void;
}) {
  const proveedor = fila as Proveedor | null;
  const f = useFormulario<Datos>({
    inicial: {
      nombre: fila?.nombre ?? "",
      controlaStock: seccion === "categoria" ? ((fila as Categoria | null)?.controla_stock ?? true) : true,
      contacto: proveedor?.contacto ?? "",
      telefono: proveedor?.telefono ?? "",
      notas: proveedor?.notas ?? "",
    },
    validar: (v) => {
      const e: Errores<Datos> = {};
      if (!v.nombre.trim()) e.nombre = "El nombre es obligatorio";
      if (seccion === "proveedor" && v.telefono.trim() && !/^(?=.*\d)[0-9+\- ]+$/.test(v.telefono.trim())) e.telefono = 'Solo números, espacios, "+" y "-"';
      return e;
    },
    alEnviar: async (v) => {
      const vacio = (t: string) => t.trim() || null;
      let cuerpo: Record<string, unknown>;
      let ruta: string;
      if (seccion === "categoria") {
        cuerpo = { nombre: v.nombre, controlaStock: v.controlaStock };
        ruta = "/inventario/categorias";
      } else if (seccion === "proveedor") {
        cuerpo = { nombre: v.nombre, contacto: vacio(v.contacto), telefono: vacio(v.telefono), notas: vacio(v.notas) };
        ruta = "/inventario/proveedores";
      } else {
        cuerpo = fila ? { nombre: v.nombre } : { catalogo: seccion, nombre: v.nombre };
        ruta = "/inventario/valores";
      }
      const r = fila ? await api.patch<Fila>(`${ruta}/${fila.id}`, cuerpo) : await api.post<Fila>(ruta, cuerpo);
      alGuardar(r);
    },
  });
  const v = f.valores;
  return (
    <form className="formulario-grilla" onSubmit={f.enviar} noValidate>
      <Campo etiqueta="Nombre" error={f.errores.nombre} requerido>
        <input value={v.nombre} onChange={(e) => f.cambiar("nombre", e.target.value)} maxLength={seccion === "proveedor" ? 120 : 80} autoFocus />
      </Campo>
      {seccion === "categoria" && (
        <div className="campo">
          <span className="campo-etiqueta">Stock</span>
          <label className="casilla">
            <input type="checkbox" checked={v.controlaStock} onChange={(e) => f.cambiar("controlaStock", e.target.checked)} />
            Lleva stock (desmárcalo si se trae por pedido, p. ej. lentes de contacto)
          </label>
          {f.errores.controlaStock && <span className="campo-error">{f.errores.controlaStock}</span>}
        </div>
      )}
      {seccion === "proveedor" && (
        <>
          <Campo etiqueta="Persona de contacto" error={f.errores.contacto}>
            <input value={v.contacto} onChange={(e) => f.cambiar("contacto", e.target.value)} maxLength={120} />
          </Campo>
          <Campo etiqueta="Teléfono" error={f.errores.telefono}>
            <input type="tel" value={v.telefono} onChange={(e) => f.cambiar("telefono", e.target.value)} maxLength={30} />
          </Campo>
          <Campo etiqueta="Notas" error={f.errores.notas} className="campo-ancho">
            <textarea value={v.notas} onChange={(e) => f.cambiar("notas", e.target.value)} maxLength={500} rows={2} />
          </Campo>
        </>
      )}
      <div className="formulario-pie">
        {f.errorGeneral && (
          <p className="mensaje-error" role="alert">
            {f.errorGeneral}
          </p>
        )}
        <div className="botones-fila">
          <button type="submit" className="btn btn-principal" disabled={f.enviando}>
            {f.enviando ? "Guardando…" : fila ? "Guardar cambios" : "Agregar"}
          </button>
          <button type="button" className="btn btn-borde" onClick={alCancelar} disabled={f.enviando}>
            Cancelar
          </button>
        </div>
      </div>
    </form>
  );
}
