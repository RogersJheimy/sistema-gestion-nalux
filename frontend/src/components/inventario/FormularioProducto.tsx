"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useSesion } from "@/components/sistema/SesionProvider";
import { EstadoCarga, EstadoError } from "@/components/ui/Estados";
import { Campo, useFormulario, type Errores } from "@/components/ui/Formulario";
import { api, mensajeDeError } from "@/lib/api";
import {
  NOMBRE_CATALOGO,
  opcionesVigentes,
  PERMISO_VER_COSTOS,
  type Catalogo,
  type OpcionesInventario,
  type ProductoFicha,
} from "@/lib/inventario";

/** Una fila de la tabla de variantes, con los valores como texto (así se escriben). */
type FilaVariante = {
  clave: string;
  id?: string;
  colorId: string;
  tallaId: string;
  codigoInterno: string;
  codigoBarras: string;
  precioCompra: string;
  precioVenta: string;
  stockMinimo: string;
  stockInicial: string;
  activo: boolean;
};

type Datos = {
  codigoModelo: string;
  descripcion: string;
  categoriaId: string;
  tipoMonturaId: string;
  materialId: string;
  marcaId: string;
  proveedorId: string;
  variantes: FilaVariante[];
};

let contadorFilas = 0;
const nuevaClave = () => `n${++contadorFilas}`;

function filaVacia(): FilaVariante {
  return {
    clave: nuevaClave(),
    colorId: "",
    tallaId: "",
    codigoInterno: "",
    codigoBarras: "",
    precioCompra: "",
    precioVenta: "",
    stockMinimo: "",
    stockInicial: "",
    activo: true,
  };
}

const texto = (n: number | null | undefined) => (n === null || n === undefined ? "" : String(n));

function desdeFicha(p: ProductoFicha): Datos {
  return {
    codigoModelo: p.codigo_modelo,
    descripcion: p.descripcion,
    categoriaId: p.categoria_id,
    tipoMonturaId: p.tipo_montura_id ?? "",
    materialId: p.material_id ?? "",
    marcaId: p.marca_id ?? "",
    proveedorId: p.proveedor_id ?? "",
    variantes: p.variantes.map((v) => ({
      clave: v.id,
      id: v.id,
      colorId: v.color_id ?? "",
      tallaId: v.talla_id ?? "",
      codigoInterno: v.codigo_interno,
      codigoBarras: v.codigo_barras ?? "",
      precioCompra: texto(v.precio_compra),
      precioVenta: texto(v.precio_venta),
      stockMinimo: texto(v.stock_minimo),
      stockInicial: "",
      activo: v.activo,
    })),
  };
}

const FORMATO_CODIGO = /^[A-Z0-9][A-Z0-9._/-]{0,39}$/;
const PRECIO = /^\d{1,7}([.,]\d{1,2})?$/;
const ENTERO = /^\d{1,6}$/;

/** "350,5" → 350.5 ; "" → null */
const numero = (t: string): number | null => (t.trim() === "" ? null : Number(t.trim().replace(",", ".")));
const vacio = (t: string) => t.trim() || null;

type Props = {
  /** Sin producto: alta. Con producto: edición (se envían TODAS las variantes existentes). */
  producto?: ProductoFicha;
  alGuardar: (p: ProductoFicha) => void;
  alCancelar: () => void;
};

/**
 * Alta y edición de un producto con sus variantes (color y talla).
 * - El código interno vacío lo genera el sistema (prefijo de la óptica + número).
 * - El stock inicial solo existe al crear la variante y entra en la sucursal activa.
 * - Las variantes no se quitan: se desactivan.
 * - El precio de compra solo se ve y se envía con inventario.ver_costos.
 */
export function FormularioProducto({ producto, alGuardar, alCancelar }: Props) {
  const { puede, sucursalActiva } = useSesion();
  const costos = puede(PERMISO_VER_COSTOS);
  const [opciones, setOpciones] = useState<OpcionesInventario | null>(null);
  const [errorOpciones, setErrorOpciones] = useState<string | null>(null);
  const [reintento, setReintento] = useState(0);

  useEffect(() => {
    setErrorOpciones(null);
    api
      .get<OpcionesInventario>("/inventario/opciones")
      .then(setOpciones)
      .catch((e) => setErrorOpciones(mensajeDeError(e)));
  }, [reintento]);

  if (errorOpciones) return <EstadoError mensaje={errorOpciones} alReintentar={() => setReintento((n) => n + 1)} />;
  if (!opciones) return <EstadoCarga />;
  return <Formulario producto={producto} opciones={opciones} costos={costos} sucursal={sucursalActiva?.nombre ?? null} alGuardar={alGuardar} alCancelar={alCancelar} />;
}

function Formulario({
  producto,
  opciones,
  costos,
  sucursal,
  alGuardar,
  alCancelar,
}: Props & { opciones: OpcionesInventario; costos: boolean; sucursal: string | null }) {
  const inicial = useRef<Datos>(
    producto
      ? desdeFicha(producto)
      : { codigoModelo: "", descripcion: "", categoriaId: "", tipoMonturaId: "", materialId: "", marcaId: "", proveedorId: "", variantes: [filaVacia()] },
  );

  const f = useFormulario<Datos>({
    inicial: inicial.current,
    validar: (v) => {
      const e: Record<string, string> = {};
      if (!v.codigoModelo.trim()) e.codigoModelo = "El código del modelo es obligatorio";
      else if (!FORMATO_CODIGO.test(v.codigoModelo.trim().toUpperCase())) e.codigoModelo = "Hasta 40 letras, números, punto, guion o barra";
      if (!v.descripcion.trim()) e.descripcion = "La descripción es obligatoria";
      if (!v.categoriaId) e.categoriaId = "Elige una categoría";
      if (v.variantes.length === 0) e.variantes = "Agrega al menos una variante";
      v.variantes.forEach((x, i) => {
        const p = `variantes.${i}.`;
        if (x.codigoInterno.trim() && !FORMATO_CODIGO.test(x.codigoInterno.trim().toUpperCase())) e[`${p}codigoInterno`] = "Formato no válido";
        if (costos && x.precioCompra.trim() && !PRECIO.test(x.precioCompra.trim())) e[`${p}precioCompra`] = "Número con hasta 2 decimales";
        if (x.precioVenta.trim() && !PRECIO.test(x.precioVenta.trim())) e[`${p}precioVenta`] = "Número con hasta 2 decimales";
        if (x.stockMinimo.trim() && !ENTERO.test(x.stockMinimo.trim())) e[`${p}stockMinimo`] = "Número entero";
        if (x.stockInicial.trim() && !ENTERO.test(x.stockInicial.trim())) e[`${p}stockInicial`] = "Número entero";
      });
      return e as Errores<Datos>;
    },
    alEnviar: async (v) => {
      const cuerpo = {
        codigoModelo: v.codigoModelo.trim().toUpperCase(),
        descripcion: v.descripcion.trim(),
        categoriaId: v.categoriaId,
        tipoMonturaId: v.tipoMonturaId || null,
        materialId: v.materialId || null,
        marcaId: v.marcaId || null,
        proveedorId: v.proveedorId || null,
        variantes: v.variantes.map((x) => ({
          ...(x.id ? { id: x.id, activo: x.activo } : {}),
          colorId: x.colorId || null,
          tallaId: x.tallaId || null,
          codigoInterno: vacio(x.codigoInterno.toUpperCase()),
          codigoBarras: vacio(x.codigoBarras),
          ...(costos ? { precioCompra: numero(x.precioCompra) } : {}),
          precioVenta: numero(x.precioVenta),
          stockMinimo: numero(x.stockMinimo),
          ...(!x.id && numero(x.stockInicial) ? { stockInicial: numero(x.stockInicial) } : {}),
        })),
      };
      const r = producto
        ? await api.patch<ProductoFicha>(`/inventario/productos/${producto.id}`, cuerpo)
        : await api.post<ProductoFicha>("/inventario/productos", cuerpo);
      alGuardar(r);
    },
  });

  const v = f.valores;
  const errores = f.errores as Record<string, string | undefined>;
  const categoria = opciones.categorias.find((c) => c.id === v.categoriaId);
  const porPedido = categoria ? !categoria.controla_stock : false;
  const hayNuevas = v.variantes.some((x) => !x.id);

  function cambiarVariante(i: number, cambios: Partial<FilaVariante>) {
    f.cambiar(
      "variantes",
      v.variantes.map((x, j) => (j === i ? { ...x, ...cambios } : x)),
    );
  }

  const selectorCatalogo = (catalogo: Catalogo, campo: "tipoMonturaId" | "materialId" | "marcaId") => (
    <Campo etiqueta={NOMBRE_CATALOGO[catalogo]} error={errores[campo]}>
      <select value={v[campo]} onChange={(e) => f.cambiar(campo, e.target.value)}>
        <option value="">—</option>
        {opcionesVigentes(opciones.valores[catalogo], v[campo]).map((o) => (
          <option key={o.id} value={o.id}>
            {o.nombre}
            {!o.activo ? " (inactivo)" : ""}
          </option>
        ))}
      </select>
    </Campo>
  );

  const celdaError = (i: number, campo: string) => {
    const m = errores[`variantes.${i}.${campo}`];
    return m ? (
      <span className="campo-error" role="alert">
        {m}
      </span>
    ) : null;
  };

  return (
    <form className="formulario-grilla" onSubmit={f.enviar} noValidate>
      <Campo etiqueta="Código del modelo" error={errores.codigoModelo} requerido ayuda="El código del proveedor o el que usa la óptica.">
        <input value={v.codigoModelo} onChange={(e) => f.cambiar("codigoModelo", e.target.value.toUpperCase())} maxLength={40} autoComplete="off" />
      </Campo>
      <Campo etiqueta="Descripción" error={errores.descripcion} requerido className="campo-doble">
        <input value={v.descripcion} onChange={(e) => f.cambiar("descripcion", e.target.value)} maxLength={200} />
      </Campo>
      <Campo
        etiqueta="Categoría"
        error={errores.categoriaId}
        requerido
        ayuda={porPedido ? "Por pedido: no lleva stock." : undefined}
      >
        <select value={v.categoriaId} onChange={(e) => f.cambiar("categoriaId", e.target.value)}>
          <option value="">Elige…</option>
          {opcionesVigentes(opciones.categorias, v.categoriaId).map((c) => (
            <option key={c.id} value={c.id}>
              {c.nombre}
              {!c.controla_stock ? " (por pedido)" : ""}
              {!c.activo ? " (inactiva)" : ""}
            </option>
          ))}
        </select>
      </Campo>
      {selectorCatalogo("tipo_montura", "tipoMonturaId")}
      {selectorCatalogo("material", "materialId")}
      {selectorCatalogo("marca", "marcaId")}
      <Campo etiqueta="Proveedor" error={errores.proveedorId}>
        <select value={v.proveedorId} onChange={(e) => f.cambiar("proveedorId", e.target.value)}>
          <option value="">—</option>
          {opcionesVigentes(opciones.proveedores, v.proveedorId).map((o) => (
            <option key={o.id} value={o.id}>
              {o.nombre}
              {!o.activo ? " (inactivo)" : ""}
            </option>
          ))}
        </select>
      </Campo>

      <div className="campo-ancho">
        <h2 className="subtitulo-formulario">Variantes</h2>
        <p className="texto-suave" style={{ margin: "0 0 10px", fontSize: 14 }}>
          Una fila por cada color y talla. Deja el código interno vacío para que el sistema lo genere.
          {hayNuevas && !porPedido && (
            <> El stock inicial entra en {sucursal ? <strong>{sucursal}</strong> : "la sucursal activa (elige una arriba)"}.</>
          )}
          {producto && " Para quitar una variante, desmarca «Activa»."}
        </p>
        {errores.variantes && (
          <p className="campo-error" role="alert">
            {errores.variantes}
          </p>
        )}
        <div className="tabla-caja">
          <table className="tabla tabla-variantes">
            <thead>
              <tr>
                <th scope="col">Color</th>
                <th scope="col">Talla</th>
                <th scope="col">Código interno</th>
                <th scope="col">Código de barras</th>
                {costos && <th scope="col">Costo (Bs)</th>}
                <th scope="col">Precio (Bs)</th>
                {!porPedido && <th scope="col">Stock mín.</th>}
                {!porPedido && hayNuevas && <th scope="col">Stock inicial</th>}
                <th scope="col">{producto ? "Activa" : ""}</th>
              </tr>
            </thead>
            <tbody>
              {v.variantes.map((x, i) => {
                const n = i + 1;
                return (
                  <tr key={x.clave}>
                    <td>
                      <select aria-label={`Color de la variante ${n}`} value={x.colorId} onChange={(e) => cambiarVariante(i, { colorId: e.target.value })}>
                        <option value="">—</option>
                        {opcionesVigentes(opciones.valores.color, x.colorId).map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.nombre}
                            {!o.activo ? " (inactivo)" : ""}
                          </option>
                        ))}
                      </select>
                      {celdaError(i, "colorId")}
                    </td>
                    <td>
                      <select aria-label={`Talla de la variante ${n}`} value={x.tallaId} onChange={(e) => cambiarVariante(i, { tallaId: e.target.value })}>
                        <option value="">—</option>
                        {opcionesVigentes(opciones.valores.talla, x.tallaId).map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.nombre}
                            {!o.activo ? " (inactivo)" : ""}
                          </option>
                        ))}
                      </select>
                      {celdaError(i, "tallaId")}
                    </td>
                    <td>
                      <input
                        aria-label={`Código interno de la variante ${n}`}
                        value={x.codigoInterno}
                        placeholder="Automático"
                        onChange={(e) => cambiarVariante(i, { codigoInterno: e.target.value.toUpperCase() })}
                        maxLength={40}
                        autoComplete="off"
                      />
                      {celdaError(i, "codigoInterno")}
                    </td>
                    <td>
                      <input
                        aria-label={`Código de barras de la variante ${n}`}
                        value={x.codigoBarras}
                        onChange={(e) => cambiarVariante(i, { codigoBarras: e.target.value })}
                        maxLength={60}
                        autoComplete="off"
                      />
                      {celdaError(i, "codigoBarras")}
                    </td>
                    {costos && (
                      <td>
                        <input
                          aria-label={`Precio de compra de la variante ${n}`}
                          inputMode="decimal"
                          value={x.precioCompra}
                          onChange={(e) => cambiarVariante(i, { precioCompra: e.target.value })}
                          maxLength={11}
                        />
                        {celdaError(i, "precioCompra")}
                      </td>
                    )}
                    <td>
                      <input
                        aria-label={`Precio de venta de la variante ${n}`}
                        inputMode="decimal"
                        value={x.precioVenta}
                        onChange={(e) => cambiarVariante(i, { precioVenta: e.target.value })}
                        maxLength={11}
                      />
                      {celdaError(i, "precioVenta")}
                    </td>
                    {!porPedido && (
                      <td>
                        <input
                          aria-label={`Stock mínimo de la variante ${n}`}
                          inputMode="numeric"
                          value={x.stockMinimo}
                          onChange={(e) => cambiarVariante(i, { stockMinimo: e.target.value })}
                          maxLength={6}
                        />
                        {celdaError(i, "stockMinimo")}
                      </td>
                    )}
                    {!porPedido && hayNuevas && (
                      <td>
                        {x.id ? (
                          <span className="texto-suave" title="El stock de una variante existente se cambia con un movimiento">
                            —
                          </span>
                        ) : (
                          <input
                            aria-label={`Stock inicial de la variante ${n}`}
                            inputMode="numeric"
                            value={x.stockInicial}
                            onChange={(e) => cambiarVariante(i, { stockInicial: e.target.value })}
                            maxLength={6}
                          />
                        )}
                        {celdaError(i, "stockInicial")}
                      </td>
                    )}
                    <td>
                      {x.id ? (
                        <label className="casilla">
                          <input type="checkbox" checked={x.activo} onChange={(e) => cambiarVariante(i, { activo: e.target.checked })} />
                          <span className="solo-lector">Variante {n} activa</span>
                        </label>
                      ) : (
                        v.variantes.length > 1 && (
                          <button
                            type="button"
                            className="btn btn-borde btn-compacto"
                            onClick={() =>
                              f.cambiar(
                                "variantes",
                                v.variantes.filter((_, j) => j !== i),
                              )
                            }
                          >
                            Quitar
                          </button>
                        )
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <button
          type="button"
          className="btn btn-borde btn-compacto"
          style={{ marginTop: 10 }}
          onClick={() => {
            const ultima = v.variantes[v.variantes.length - 1];
            // La nueva fila copia los precios de la última (lo usual es que cambie solo el color o la talla).
            f.cambiar("variantes", [
              ...v.variantes,
              { ...filaVacia(), precioCompra: ultima?.precioCompra ?? "", precioVenta: ultima?.precioVenta ?? "", stockMinimo: ultima?.stockMinimo ?? "" },
            ]);
          }}
          disabled={v.variantes.length >= 200}
        >
          Agregar variante
        </button>
      </div>

      <div className="formulario-pie">
        {f.errorGeneral && (
          <p className="mensaje-error" role="alert">
            {f.errorGeneral}
          </p>
        )}
        <div className="botones-fila">
          <button type="submit" className="btn btn-principal" disabled={f.enviando}>
            {f.enviando ? "Guardando…" : producto ? "Guardar cambios" : "Crear producto"}
          </button>
          <button type="button" className="btn btn-borde" onClick={alCancelar} disabled={f.enviando}>
            Cancelar
          </button>
        </div>
        <p className="texto-suave" style={{ margin: 0, fontSize: 13 }}>
          ¿Falta una categoría, color, marca u otro valor? Agrégalo en <Link href="/sistema/inventario/catalogos">Catálogos</Link>.
        </p>
      </div>
    </form>
  );
}
