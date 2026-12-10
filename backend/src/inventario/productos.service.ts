import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { Sesion } from '../auth/sesion';
import { registrarAuditoria } from '../comun/auditoria';
import { conflictoDeCampo, conUnicidad, errorDeCampo, prohibido } from '../comun/errores';
import { condicionEstado } from '../comun/estado.dto';
import { generarExportacion, type ArchivoGenerado, type ColumnaExportacion } from '../comun/exportacion';
import { paginar, patronContiene, type Pagina } from '../comun/paginacion';
import { PERMISO_VER_COSTOS, tienePermiso } from '../comun/permisos';
import { BaseDatosService } from '../contexto/base-datos.service';
import { zonaHoraria } from '../auth/sucursales';
import { hoyEnZona } from '../pacientes/pacientes.service';
import { diferencias } from './catalogos.service';
import { type Catalogo, type ConsultaInventarioDto, type ExportarInventarioDto, NOMBRE_CATALOGO, type ProductoDto, type VarianteDto } from './inventario.dto';

/** Una fila del listado: una variante con los datos de su modelo. */
export interface VarianteListado {
  id: string;
  producto_id: string;
  codigo_modelo: string;
  descripcion: string;
  categoria: string;
  controla_stock: boolean;
  tipo_montura: string | null;
  material: string | null;
  marca: string | null;
  color: string | null;
  talla: string | null;
  codigo_interno: string;
  codigo_barras: string | null;
  precio_venta: number | null;
  /** Solo con inventario.ver_costos: sin ese permiso la clave no existe. */
  precio_compra?: number | null;
  stock_minimo: number | null;
  /** null en categorías "por pedido". */
  stock: number | null;
  stock_bajo: boolean;
  activo: boolean;
}

export interface StockSucursal {
  sucursal_id: string;
  sucursal: string;
  tipo: 'sucursal' | 'campana';
  cantidad: number;
}

export interface VarianteFicha {
  id: string;
  color_id: string | null;
  color: string | null;
  talla_id: string | null;
  talla: string | null;
  codigo_interno: string;
  codigo_barras: string | null;
  precio_venta: number | null;
  precio_compra?: number | null;
  stock_minimo: number | null;
  activo: boolean;
  stock_total: number;
  stock: StockSucursal[];
}

export interface ProductoFicha {
  id: string;
  codigo_modelo: string;
  descripcion: string;
  categoria_id: string;
  categoria: string;
  controla_stock: boolean;
  tipo_montura_id: string | null;
  tipo_montura: string | null;
  material_id: string | null;
  material: string | null;
  marca_id: string | null;
  marca: string | null;
  proveedor_id: string | null;
  proveedor: string | null;
  activo: boolean;
  creado_en: string;
  creado_por: string | null;
  variantes: VarianteFicha[];
}

interface FilaVariante {
  id: string;
  color_id: string | null;
  talla_id: string | null;
  codigo_interno: string;
  codigo_barras: string | null;
  precio_compra: number | null;
  precio_venta: number | null;
  stock_minimo: number | null;
  activo: boolean;
}

const LIMITE_EXPORTACION = 5000;
const MAX_PALABRAS = 6;

/** Texto de búsqueda del listado (sin tildes ni mayúsculas): cada palabra debe aparecer. */
const TEXTO_BUSQUEDA = `sin_tildes(p.codigo_modelo || ' ' || p.descripcion || ' ' || v.codigo_interno || ' ' || coalesce(v.codigo_barras, '')
  || ' ' || coalesce(co.nombre, '') || ' ' || coalesce(mc.nombre, ''))`;

const DESDE_BASE = `variantes v
  JOIN productos p ON p.id = v.producto_id
  JOIN categorias c ON c.id = p.categoria_id
  LEFT JOIN catalogo_valores tm ON tm.id = p.tipo_montura_id
  LEFT JOIN catalogo_valores ma ON ma.id = p.material_id
  LEFT JOIN catalogo_valores mc ON mc.id = p.marca_id
  LEFT JOIN catalogo_valores co ON co.id = v.color_id
  LEFT JOIN catalogo_valores ta ON ta.id = v.talla_id`;

/** Stock por sucursal o total, como LATERAL (el $n de la sucursal lo arma el llamador). */
const stockLateral = (sucursal: string | null) =>
  `LEFT JOIN LATERAL (SELECT coalesce(sum(s.cantidad), 0)::int AS cantidad FROM stock s
     WHERE s.variante_id = v.id ${sucursal ? `AND s.sucursal_id = ${sucursal}` : ''}) st ON true`;

const numero = (v: unknown) => (v === null || v === undefined ? null : Number(v));

/**
 * Productos (modelos) y variantes del inventario.
 * - Costos: precio_compra solo sale (y solo se acepta) con inventario.ver_costos.
 * - El stock solo cambia con movimientos (tabla stock de solo lectura para nalux_app).
 * - Nada se borra: productos y variantes se desactivan.
 */
@Injectable()
export class ProductosService {
  constructor(private readonly baseDatos: BaseDatosService) {}

  private get m(): EntityManager {
    return this.baseDatos.manager();
  }

  // -------------------------------------------------------------------------
  // Listado, búsqueda por código y exportación
  // -------------------------------------------------------------------------

  private columnasListado(costos: boolean) {
    return `v.id, v.producto_id, p.codigo_modelo, p.descripcion, c.nombre AS categoria, c.controla_stock,
      tm.nombre AS tipo_montura, ma.nombre AS material, mc.nombre AS marca, co.nombre AS color, ta.nombre AS talla,
      v.codigo_interno, v.codigo_barras, v.precio_venta::float8 AS precio_venta,
      ${costos ? 'v.precio_compra::float8 AS precio_compra,' : ''}
      v.stock_minimo, CASE WHEN c.controla_stock THEN st.cantidad END AS stock,
      (c.controla_stock AND v.stock_minimo IS NOT NULL AND st.cantidad <= v.stock_minimo) AS stock_bajo,
      (v.activo AND p.activo) AS activo`;
  }

  private filtros(consulta: ConsultaInventarioDto) {
    const parametros: unknown[] = [];
    const condiciones: string[] = [];
    let sucursal: string | null = null;
    if (consulta.sucursalId) {
      parametros.push(consulta.sucursalId);
      sucursal = `$${parametros.length}`;
    }
    const estado = condicionEstado('(v.activo AND p.activo)', consulta.estado);
    if (estado) condiciones.push(estado);
    const porId: [keyof ConsultaInventarioDto, string][] = [
      ['categoriaId', 'p.categoria_id'],
      ['tipoMonturaId', 'p.tipo_montura_id'],
      ['materialId', 'p.material_id'],
      ['marcaId', 'p.marca_id'],
      ['colorId', 'v.color_id'],
    ];
    for (const [campo, columna] of porId) {
      if (consulta[campo]) {
        parametros.push(consulta[campo]);
        condiciones.push(`${columna} = $${parametros.length}`);
      }
    }
    if (consulta.stockBajo) condiciones.push('c.controla_stock AND v.stock_minimo IS NOT NULL AND st.cantidad <= v.stock_minimo');
    const palabras = (consulta.busqueda ?? '').split(/\s+/).filter(Boolean).slice(0, MAX_PALABRAS);
    for (const palabra of palabras) {
      parametros.push(patronContiene(palabra));
      condiciones.push(`${TEXTO_BUSQUEDA} LIKE sin_tildes($${parametros.length})`);
    }
    return { parametros, condiciones, desde: `${DESDE_BASE} ${stockLateral(sucursal)}` };
  }

  async listar(sesion: Sesion, consulta: ConsultaInventarioDto): Promise<Pagina<VarianteListado>> {
    const costos = tienePermiso(sesion, PERMISO_VER_COSTOS);
    const { parametros, condiciones, desde } = this.filtros(consulta);
    const columnasOrden: Record<string, string> = {
      codigo_interno: 'v.codigo_interno',
      codigo_modelo: 'p.codigo_modelo',
      descripcion: 'p.descripcion',
      categoria: 'c.nombre',
      color: 'co.nombre',
      stock: 'CASE WHEN c.controla_stock THEN st.cantidad END',
      precio_venta: 'v.precio_venta',
    };
    if (costos) columnasOrden.precio_compra = 'v.precio_compra';
    return paginar<VarianteListado>(this.m, consulta, {
      select: this.columnasListado(costos),
      desde,
      condiciones,
      parametros,
      columnasOrden,
      ordenPorDefecto: { columna: 'codigo_modelo', direccion: 'asc' },
      desempate: 'v.codigo_interno, v.id',
    });
  }

  /** Lector de código de barras: código interno o del fabricante, exacto (sin importar mayúsculas). */
  async buscarPorCodigo(codigo: string): Promise<{ varianteId: string; productoId: string; codigoInterno: string }> {
    const texto = codigo.trim().toUpperCase();
    const [fila]: { id: string; producto_id: string; codigo_interno: string }[] = await this.m.query(
      `SELECT id, producto_id, codigo_interno FROM variantes
        WHERE codigo_interno = $1 OR codigo_barras = $1
        ORDER BY (codigo_interno = $1) DESC, activo DESC LIMIT 1`,
      [texto],
    );
    if (!fila) throw new NotFoundException(`No hay ningún producto con el código ${texto}`);
    return { varianteId: fila.id, productoId: fila.producto_id, codigoInterno: fila.codigo_interno };
  }

  async exportar(sesion: Sesion, consulta: ExportarInventarioDto): Promise<ArchivoGenerado> {
    const costos = tienePermiso(sesion, PERMISO_VER_COSTOS);
    const { parametros, condiciones, desde } = this.filtros(consulta);
    const where = condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : '';
    parametros.push(LIMITE_EXPORTACION + 1);
    const filas: VarianteListado[] = await this.m.query(
      `SELECT ${this.columnasListado(costos)} FROM ${desde} ${where}
        ORDER BY p.codigo_modelo, v.codigo_interno, v.id LIMIT $${parametros.length}`,
      parametros,
    );
    if (filas.length > LIMITE_EXPORTACION) {
      throw new BadRequestException(
        `Hay más de ${LIMITE_EXPORTACION.toLocaleString('es-BO')} productos con esos filtros. Agrega filtros o una búsqueda y vuelve a exportar.`,
      );
    }
    const [{ optica, usuario, sucursal }]: { optica: string; usuario: string; sucursal: string | null }[] = await this.m.query(
      `SELECT (SELECT nombre FROM organizaciones WHERE id = app_organizacion_actual()) AS optica,
              (SELECT nombre_completo FROM usuarios WHERE id = $1) AS usuario,
              (SELECT nombre FROM sucursales WHERE id = $2) AS sucursal`,
      [sesion.usuarioId, consulta.sucursalId ?? null],
    );
    const dinero = (n: number | null | undefined) => (n === null || n === undefined ? null : Number(n));
    const columnas: ColumnaExportacion<VarianteListado>[] = [
      { titulo: 'Código interno', valor: (f) => f.codigo_interno, ancho: 14, pesoPdf: 1 },
      { titulo: 'Código del modelo', valor: (f) => f.codigo_modelo, ancho: 16, pesoPdf: 1 },
      { titulo: 'Descripción', valor: (f) => f.descripcion, ancho: 32, pesoPdf: 2 },
      { titulo: 'Categoría', valor: (f) => f.categoria, ancho: 16, pesoPdf: 1 },
      { titulo: 'Tipo de montura', valor: (f) => f.tipo_montura, ancho: 16, pesoPdf: 1 },
      { titulo: 'Material', valor: (f) => f.material, ancho: 14, pesoPdf: 0.9 },
      { titulo: 'Marca', valor: (f) => f.marca, ancho: 14, pesoPdf: 0.9 },
      { titulo: 'Color', valor: (f) => f.color, ancho: 12, pesoPdf: 0.8 },
      { titulo: 'Talla', valor: (f) => f.talla, ancho: 8, pesoPdf: 0.5 },
      { titulo: 'Código de barras', valor: (f) => f.codigo_barras, ancho: 16, pesoPdf: 0 },
      ...(costos ? [{ titulo: 'Precio de compra (Bs)', valor: (f: VarianteListado) => dinero(f.precio_compra), ancho: 14, pesoPdf: 0.8 }] : []),
      { titulo: 'Precio de venta (Bs)', valor: (f) => dinero(f.precio_venta), ancho: 14, pesoPdf: 0.8 },
      { titulo: 'Stock', valor: (f) => (f.controla_stock ? f.stock : 'Por pedido'), ancho: 10, pesoPdf: 0.6 },
      { titulo: 'Stock mínimo', valor: (f) => f.stock_minimo, ancho: 10, pesoPdf: 0.6 },
      { titulo: 'Estado', valor: (f) => (f.activo ? 'Activo' : 'Inactivo'), ancho: 10, pesoPdf: 0.6 },
    ];
    const ahora = new Intl.DateTimeFormat('es-BO', { timeZone: zonaHoraria(), dateStyle: 'short', timeStyle: 'short' }).format(new Date());
    const archivo = await generarExportacion(consulta.formato, {
      titulo: 'Inventario',
      subtitulos: [
        optica,
        `Stock: ${sucursal ? `sucursal ${sucursal}` : 'total de todas las sucursales'}${consulta.stockBajo ? ' · solo stock bajo' : ''}${consulta.busqueda ? ` · búsqueda "${consulta.busqueda}"` : ''}`,
        `${filas.length} variante${filas.length === 1 ? '' : 's'} · Generado el ${ahora} por ${usuario}`,
      ],
      columnas,
      filas,
      archivo: `inventario-${hoyEnZona()}`,
    });
    await registrarAuditoria(this.m, sesion, 'exportar', 'producto', null, {
      formato: consulta.formato,
      filas: filas.length,
      con_costos: costos,
      filtros: {
        busqueda: consulta.busqueda ?? null,
        categoria_id: consulta.categoriaId ?? null,
        tipo_montura_id: consulta.tipoMonturaId ?? null,
        material_id: consulta.materialId ?? null,
        marca_id: consulta.marcaId ?? null,
        color_id: consulta.colorId ?? null,
        sucursal_id: consulta.sucursalId ?? null,
        stock_bajo: consulta.stockBajo ?? false,
        estado: consulta.estado ?? 'activos',
      },
    });
    return archivo;
  }

  // -------------------------------------------------------------------------
  // Ficha
  // -------------------------------------------------------------------------

  async ficha(sesion: Sesion, id: string): Promise<ProductoFicha> {
    const costos = tienePermiso(sesion, PERMISO_VER_COSTOS);
    const [producto]: Omit<ProductoFicha, 'variantes'>[] = await this.m.query(
      `SELECT p.id, p.codigo_modelo, p.descripcion, p.categoria_id, c.nombre AS categoria, c.controla_stock,
              p.tipo_montura_id, tm.nombre AS tipo_montura, p.material_id, ma.nombre AS material,
              p.marca_id, mc.nombre AS marca, p.proveedor_id, pr.nombre AS proveedor, p.activo, p.creado_en,
              u.nombre_completo AS creado_por
         FROM productos p
         JOIN categorias c ON c.id = p.categoria_id
         LEFT JOIN catalogo_valores tm ON tm.id = p.tipo_montura_id
         LEFT JOIN catalogo_valores ma ON ma.id = p.material_id
         LEFT JOIN catalogo_valores mc ON mc.id = p.marca_id
         LEFT JOIN proveedores pr ON pr.id = p.proveedor_id
         LEFT JOIN usuarios u ON u.id = p.creado_por
        WHERE p.id = $1`,
      [id],
    );
    if (!producto) throw new NotFoundException('Producto no encontrado');
    const variantes: (VarianteFicha & { stock: StockSucursal[] | null })[] = await this.m.query(
      `SELECT v.id, v.color_id, co.nombre AS color, v.talla_id, ta.nombre AS talla, v.codigo_interno, v.codigo_barras,
              v.precio_venta::float8 AS precio_venta, ${costos ? 'v.precio_compra::float8 AS precio_compra,' : ''}
              v.stock_minimo, v.activo,
              coalesce((SELECT sum(s.cantidad)::int FROM stock s WHERE s.variante_id = v.id), 0) AS stock_total,
              (SELECT json_agg(json_build_object('sucursal_id', su.id, 'sucursal', su.nombre, 'tipo', su.tipo, 'cantidad', s.cantidad)
                               ORDER BY su.nombre)
                 FROM stock s JOIN sucursales su ON su.id = s.sucursal_id
                WHERE s.variante_id = v.id AND s.cantidad <> 0) AS stock
         FROM variantes v
         LEFT JOIN catalogo_valores co ON co.id = v.color_id
         LEFT JOIN catalogo_valores ta ON ta.id = v.talla_id
        WHERE v.producto_id = $1
        ORDER BY v.activo DESC, co.nombre NULLS FIRST, ta.nombre NULLS FIRST, v.codigo_interno`,
      [id],
    );
    return { ...producto, variantes: variantes.map((v) => ({ ...v, stock: v.stock ?? [] })) };
  }

  // -------------------------------------------------------------------------
  // Crear y editar
  // -------------------------------------------------------------------------

  async crear(sesion: Sesion, datos: ProductoDto): Promise<ProductoFicha> {
    const costos = tienePermiso(sesion, PERMISO_VER_COSTOS);
    this.verificarCostos(costos, datos.variantes);
    this.verificarRepetidosEnLista(datos.variantes);
    const categoria = await this.validarReferencias(datos, null);
    this.verificarStockInicial(sesion, categoria.controla_stock, datos.variantes);
    datos.variantes.forEach((v, i) => {
      if (v.id) throw errorDeCampo(`variantes.${i}.id`, 'Una variante nueva no lleva id');
      if (v.activo === false) throw errorDeCampo(`variantes.${i}.activo`, 'Una variante nueva no puede crearse desactivada');
    });
    await this.verificarCodigoModeloLibre(datos.codigoModelo, null);
    await this.verificarCodigosLibres(datos.variantes);

    const [{ id }]: { id: string }[] = await conUnicidad(
      () =>
        this.m.query(
          `INSERT INTO productos (organizacion_id, codigo_modelo, descripcion, categoria_id, tipo_montura_id, material_id, marca_id, proveedor_id, creado_por)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
          [
            sesion.organizacionId,
            datos.codigoModelo,
            datos.descripcion,
            datos.categoriaId,
            datos.tipoMonturaId ?? null,
            datos.materialId ?? null,
            datos.marcaId ?? null,
            datos.proveedorId ?? null,
            sesion.usuarioId,
          ],
        ),
      { uq_productos_org_codigo: { campo: 'codigoModelo', mensaje: 'Ya existe un producto con ese código de modelo' } },
    );
    const codigos: string[] = [];
    for (const variante of datos.variantes) {
      const varianteId = await this.insertarVariante(sesion, id, variante, costos);
      codigos.push(await this.codigoDe(varianteId));
      if (variante.stockInicial) await this.entradaInicial(sesion, varianteId, variante.stockInicial, 'Stock inicial al crear el producto');
    }
    await registrarAuditoria(this.m, sesion, 'crear', 'producto', id, {
      codigo_modelo: datos.codigoModelo,
      variantes: codigos,
      stock_inicial: datos.variantes.reduce((s, v) => s + (v.stockInicial ?? 0), 0),
      sucursal_id: datos.variantes.some((v) => v.stockInicial) ? sesion.sucursalId : null,
    });
    return this.ficha(sesion, id);
  }

  async editar(sesion: Sesion, id: string, datos: ProductoDto): Promise<ProductoFicha> {
    const costos = tienePermiso(sesion, PERMISO_VER_COSTOS);
    this.verificarCostos(costos, datos.variantes);
    this.verificarRepetidosEnLista(datos.variantes);

    const [actual]: { id: string; codigo_modelo: string; descripcion: string; categoria_id: string; tipo_montura_id: string | null;
      material_id: string | null; marca_id: string | null; proveedor_id: string | null }[] = await this.m.query(
      `SELECT id, codigo_modelo, descripcion, categoria_id, tipo_montura_id, material_id, marca_id, proveedor_id
         FROM productos WHERE id = $1 FOR UPDATE`,
      [id],
    );
    if (!actual) throw new NotFoundException('Producto no encontrado');
    const existentes: FilaVariante[] = await this.m.query(
      `SELECT id, color_id, talla_id, codigo_interno, codigo_barras, precio_compra::float8 AS precio_compra,
              precio_venta::float8 AS precio_venta, stock_minimo, activo
         FROM variantes WHERE producto_id = $1 ORDER BY codigo_interno FOR UPDATE`,
      [id],
    );
    const porId = new Map(existentes.map((v) => [v.id, v]));
    datos.variantes.forEach((v, i) => {
      if (v.id && !porId.has(v.id)) throw errorDeCampo(`variantes.${i}.id`, 'Esa variante no es de este producto');
      if (v.id && v.stockInicial) throw errorDeCampo(`variantes.${i}.stockInicial`, 'El stock de una variante existente se cambia con un movimiento');
      if (!v.id && v.activo === false) throw errorDeCampo(`variantes.${i}.activo`, 'Una variante nueva no puede crearse desactivada');
    });
    const enviados = new Set(datos.variantes.map((v) => v.id).filter(Boolean));
    const faltantes = existentes.filter((v) => !enviados.has(v.id));
    if (faltantes.length) {
      throw errorDeCampo('variantes', `Faltan variantes (${faltantes.map((v) => v.codigo_interno).join(', ')}): para quitar una, desactívala`);
    }

    const categoria = await this.validarReferencias(datos, actual, existentes);
    this.verificarStockInicial(sesion, categoria.controla_stock, datos.variantes);
    if (categoria.id !== actual.categoria_id && !categoria.controla_stock) {
      const [{ n }]: { n: number }[] = await this.m.query(
        'SELECT count(*)::int AS n FROM stock s JOIN variantes v ON v.id = s.variante_id WHERE v.producto_id = $1 AND s.cantidad > 0',
        [id],
      );
      if (n > 0) throw errorDeCampo('categoriaId', 'Este producto tiene stock: no puede pasar a una categoría "por pedido"');
    }
    await this.verificarCodigoModeloLibre(datos.codigoModelo, id);
    await this.verificarCodigosLibres(datos.variantes);

    const nuevosProducto = {
      codigo_modelo: datos.codigoModelo,
      descripcion: datos.descripcion,
      categoria_id: datos.categoriaId,
      tipo_montura_id: datos.tipoMonturaId ?? null,
      material_id: datos.materialId ?? null,
      marca_id: datos.marcaId ?? null,
      proveedor_id: datos.proveedorId ?? null,
    };
    await conUnicidad(
      () =>
        this.m.query(
          `UPDATE productos SET codigo_modelo = $2, descripcion = $3, categoria_id = $4, tipo_montura_id = $5, material_id = $6,
                  marca_id = $7, proveedor_id = $8, actualizado_en = now() WHERE id = $1`,
          [id, ...Object.values(nuevosProducto)],
        ),
      { uq_productos_org_codigo: { campo: 'codigoModelo', mensaje: 'Ya existe un producto con ese código de modelo' } },
    );
    const cambios = diferencias({ ...actual }, nuevosProducto);

    const agregadas: string[] = [];
    const modificadas: { codigo: string; cambios: Record<string, unknown> }[] = [];
    for (const variante of datos.variantes) {
      if (!variante.id) {
        const varianteId = await this.insertarVariante(sesion, id, variante, costos);
        agregadas.push(await this.codigoDe(varianteId));
        if (variante.stockInicial) await this.entradaInicial(sesion, varianteId, variante.stockInicial, 'Stock inicial al agregar la variante');
        continue;
      }
      const antes = porId.get(variante.id)!;
      const despues = {
        color_id: variante.colorId ?? null,
        talla_id: variante.tallaId ?? null,
        codigo_interno: variante.codigoInterno || antes.codigo_interno,
        codigo_barras: variante.codigoBarras ?? null,
        precio_venta: variante.precioVenta ?? null,
        stock_minimo: variante.stockMinimo ?? null,
        activo: variante.activo ?? antes.activo,
      };
      // El precio de compra solo cambia si quien edita ve costos y lo envió (undefined = se conserva).
      const precioCompra = costos && variante.precioCompra !== undefined ? variante.precioCompra : antes.precio_compra;
      await this.unicidadVariante(() =>
        this.m.query(
          `UPDATE variantes SET color_id = $2, talla_id = $3, codigo_interno = $4, codigo_barras = $5, precio_venta = $6,
                  stock_minimo = $7, activo = $8, precio_compra = $9, actualizado_en = now() WHERE id = $1`,
          [variante.id, ...Object.values(despues), precioCompra],
        ),
      );
      const cambiosVariante: Record<string, unknown> = diferencias({ ...antes }, despues);
      // Quien ve la auditoría puede no tener inventario.ver_costos: no se guardan los montos.
      if (numero(precioCompra) !== numero(antes.precio_compra)) cambiosVariante.precio_compra = 'cambió (monto no registrado)';
      if (Object.keys(cambiosVariante).length) modificadas.push({ codigo: despues.codigo_interno, cambios: cambiosVariante });
    }
    if (Object.keys(cambios).length || agregadas.length || modificadas.length) {
      await registrarAuditoria(this.m, sesion, 'editar', 'producto', id, {
        cambios,
        variantes: { agregadas, modificadas },
      });
    }
    return this.ficha(sesion, id);
  }

  async cambiarEstado(sesion: Sesion, id: string, activo: boolean): Promise<ProductoFicha> {
    const [actual]: { activo: boolean }[] = await this.m.query('SELECT activo FROM productos WHERE id = $1 FOR UPDATE', [id]);
    if (!actual) throw new NotFoundException('Producto no encontrado');
    if (actual.activo !== activo) {
      await this.m.query('UPDATE productos SET activo = $2, actualizado_en = now() WHERE id = $1', [id, activo]);
      await registrarAuditoria(this.m, sesion, activo ? 'reactivar' : 'desactivar', 'producto', id);
    }
    return this.ficha(sesion, id);
  }

  // -------------------------------------------------------------------------
  // Piezas compartidas (también las usa la carga masiva)
  // -------------------------------------------------------------------------

  /** Código interno nuevo: prefijo de la óptica + correlativo de 6 dígitos, saltando los que ya se usaron a mano. */
  async generarCodigoInterno(): Promise<string> {
    const [{ prefijo }]: { prefijo: string | null }[] = await this.m.query(
      `SELECT configuracion->>'prefijo_codigos' AS prefijo FROM organizaciones WHERE id = app_organizacion_actual()`,
    );
    for (let intento = 0; intento < 1000; intento++) {
      const [{ n }]: { n: string }[] = await this.m.query(`SELECT siguiente_contador('codigo_interno') AS n`);
      const codigo = `${prefijo ?? ''}${String(n).padStart(6, '0')}`;
      const [usado] = await this.m.query('SELECT 1 FROM variantes WHERE codigo_interno = $1', [codigo]);
      if (!usado) return codigo;
    }
    throw new BadRequestException('No se pudo generar un código interno libre: escribe uno a mano');
  }

  /**
   * Varios códigos internos libres de una vez (carga masiva): reserva números del contador en una
   * sola consulta y descarta los que ya usa una variante o que vienen escritos en el archivo.
   */
  async generarCodigosInternos(cantidad: number, reservados: Set<string>): Promise<string[]> {
    if (cantidad <= 0) return [];
    const [{ prefijo }]: { prefijo: string | null }[] = await this.m.query(
      `SELECT configuracion->>'prefijo_codigos' AS prefijo FROM organizaciones WHERE id = app_organizacion_actual()`,
    );
    const codigos: string[] = [];
    for (let intento = 0; intento < 20 && codigos.length < cantidad; intento++) {
      const faltan = cantidad - codigos.length;
      const candidatos: { codigo: string; usado: boolean }[] = await this.m.query(
        `SELECT c.codigo, EXISTS (SELECT 1 FROM variantes v WHERE v.codigo_interno = c.codigo) AS usado
           FROM (SELECT $1 || lpad(siguiente_contador('codigo_interno')::text, 6, '0') AS codigo FROM generate_series(1, $2)) c`,
        [prefijo ?? '', faltan],
      );
      for (const c of candidatos) if (!c.usado && !reservados.has(c.codigo)) codigos.push(c.codigo);
    }
    if (codigos.length < cantidad) throw new BadRequestException('No se pudieron generar códigos internos libres: escríbelos en el archivo');
    return codigos;
  }

  /** Inserta una variante (código generado si viene vacío). Devuelve su id. */
  async insertarVariante(sesion: Sesion, productoId: string, v: VarianteDto, costos: boolean): Promise<string> {
    const codigo = v.codigoInterno || (await this.generarCodigoInterno());
    const [{ id }]: { id: string }[] = await this.unicidadVariante(() =>
      this.m.query(
        `INSERT INTO variantes (organizacion_id, producto_id, color_id, talla_id, codigo_interno, codigo_barras,
                                precio_compra, precio_venta, stock_minimo)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
        [
          sesion.organizacionId,
          productoId,
          v.colorId ?? null,
          v.tallaId ?? null,
          codigo,
          v.codigoBarras ?? null,
          costos ? (v.precioCompra ?? null) : null,
          v.precioVenta ?? null,
          v.stockMinimo ?? null,
        ],
      ),
    );
    return id;
  }

  /** Entrada de stock inicial en la sucursal activa (el trigger actualiza stock). */
  async entradaInicial(sesion: Sesion, varianteId: string, cantidad: number, motivo: string): Promise<void> {
    await this.m.query(
      `INSERT INTO movimientos_stock (organizacion_id, variante_id, sucursal_id, tipo, cantidad, motivo, usuario_id)
       VALUES ($1, $2, $3, 'entrada', $4, $5, $6)`,
      [sesion.organizacionId, varianteId, sesion.sucursalId, cantidad, motivo, sesion.usuarioId],
    );
  }

  private async codigoDe(varianteId: string): Promise<string> {
    const [{ codigo_interno }]: { codigo_interno: string }[] = await this.m.query('SELECT codigo_interno FROM variantes WHERE id = $1', [varianteId]);
    return codigo_interno;
  }

  unicidadVariante<T>(trabajo: () => Promise<T>) {
    return conUnicidad(trabajo, {
      uq_variantes_org_codigo_interno: { campo: 'variantes', mensaje: 'Ese código interno ya está en uso' },
      uq_variantes_org_codigo_barras: { campo: 'variantes', mensaje: 'Ese código de barras ya está en uso' },
      uq_variantes_combinacion: { campo: 'variantes', mensaje: 'Ya hay una variante con ese color y esa talla' },
    });
  }

  private verificarCostos(costos: boolean, variantes: VarianteDto[]) {
    if (!costos && variantes.some((v) => v.precioCompra !== undefined)) {
      throw prohibido('No tienes permiso para ver ni cambiar el precio de compra');
    }
  }

  /** Dentro del mismo formulario: combinaciones y códigos sin repetir. */
  private verificarRepetidosEnLista(variantes: VarianteDto[]) {
    const combinaciones = new Map<string, number>();
    const internos = new Map<string, number>();
    const barras = new Map<string, number>();
    variantes.forEach((v, i) => {
      const clave = `${v.colorId ?? '-'}|${v.tallaId ?? '-'}`;
      if (combinaciones.has(clave)) throw errorDeCampo(`variantes.${i}.colorId`, `Repite el color y la talla de la variante ${combinaciones.get(clave)! + 1}`);
      combinaciones.set(clave, i);
      if (v.codigoInterno) {
        if (internos.has(v.codigoInterno)) throw errorDeCampo(`variantes.${i}.codigoInterno`, `Repite el código interno de la variante ${internos.get(v.codigoInterno)! + 1}`);
        internos.set(v.codigoInterno, i);
      }
      if (v.codigoBarras) {
        if (barras.has(v.codigoBarras)) throw errorDeCampo(`variantes.${i}.codigoBarras`, `Repite el código de barras de la variante ${barras.get(v.codigoBarras)! + 1}`);
        barras.set(v.codigoBarras, i);
      }
    });
  }

  /**
   * Categoría, valores de catálogo y proveedor: deben existir en la óptica (RLS), ser del
   * catálogo correcto y estar activos (un valor inactivo solo se acepta si el producto ya lo tenía).
   */
  private async validarReferencias(
    datos: ProductoDto,
    actual: { categoria_id: string; tipo_montura_id: string | null; material_id: string | null; marca_id: string | null; proveedor_id: string | null } | null,
    variantesActuales: FilaVariante[] = [],
  ): Promise<{ id: string; controla_stock: boolean }> {
    const [categoria]: { id: string; controla_stock: boolean; activo: boolean }[] = await this.m.query(
      'SELECT id, controla_stock, activo FROM categorias WHERE id = $1',
      [datos.categoriaId],
    );
    if (!categoria) throw errorDeCampo('categoriaId', 'La categoría no existe');
    if (!categoria.activo && categoria.id !== actual?.categoria_id) throw errorDeCampo('categoriaId', 'La categoría está desactivada');

    const yaUsados = new Set<string>(
      [actual?.tipo_montura_id, actual?.material_id, actual?.marca_id, ...variantesActuales.flatMap((v) => [v.color_id, v.talla_id])].filter(
        (x): x is string => !!x,
      ),
    );
    const pedidos: { campo: string; id: string; catalogo: Catalogo }[] = [];
    if (datos.tipoMonturaId) pedidos.push({ campo: 'tipoMonturaId', id: datos.tipoMonturaId, catalogo: 'tipo_montura' });
    if (datos.materialId) pedidos.push({ campo: 'materialId', id: datos.materialId, catalogo: 'material' });
    if (datos.marcaId) pedidos.push({ campo: 'marcaId', id: datos.marcaId, catalogo: 'marca' });
    datos.variantes.forEach((v, i) => {
      if (v.colorId) pedidos.push({ campo: `variantes.${i}.colorId`, id: v.colorId, catalogo: 'color' });
      if (v.tallaId) pedidos.push({ campo: `variantes.${i}.tallaId`, id: v.tallaId, catalogo: 'talla' });
    });
    if (pedidos.length) {
      const filas: { id: string; catalogo: Catalogo; activo: boolean }[] = await this.m.query(
        'SELECT id, catalogo, activo FROM catalogo_valores WHERE id = ANY($1::uuid[])',
        [[...new Set(pedidos.map((p) => p.id))]],
      );
      const porId = new Map(filas.map((f) => [f.id, f]));
      for (const p of pedidos) {
        const fila = porId.get(p.id);
        const nombre = NOMBRE_CATALOGO[p.catalogo];
        if (!fila || fila.catalogo !== p.catalogo) throw errorDeCampo(p.campo, `${nombre}: el valor no existe`);
        if (!fila.activo && !yaUsados.has(p.id)) throw errorDeCampo(p.campo, `${nombre}: el valor está desactivado`);
      }
    }
    if (datos.proveedorId) {
      const [proveedor]: { activo: boolean }[] = await this.m.query('SELECT activo FROM proveedores WHERE id = $1', [datos.proveedorId]);
      if (!proveedor) throw errorDeCampo('proveedorId', 'El proveedor no existe');
      if (!proveedor.activo && datos.proveedorId !== actual?.proveedor_id) throw errorDeCampo('proveedorId', 'El proveedor está desactivado');
    }
    return categoria;
  }

  private verificarStockInicial(sesion: Sesion, controlaStock: boolean, variantes: VarianteDto[]) {
    variantes.forEach((v, i) => {
      if (!v.stockInicial) return;
      if (!controlaStock) throw errorDeCampo(`variantes.${i}.stockInicial`, 'Esta categoría es por pedido: no lleva stock');
      if (!sesion.sucursalId) throw errorDeCampo(`variantes.${i}.stockInicial`, 'Elige la sucursal activa: ahí entra el stock inicial');
    });
  }

  private async verificarCodigoModeloLibre(codigo: string, productoId: string | null) {
    const [otro] = await this.m.query('SELECT 1 FROM productos WHERE codigo_modelo = $1 AND id IS DISTINCT FROM $2', [codigo, productoId]);
    if (otro) throw conflictoDeCampo('codigoModelo', 'Ya existe un producto con ese código de modelo');
  }

  /** Códigos ya usados por OTRAS variantes de la óptica (mensaje con la fila exacta antes de chocar con el índice único). */
  private async verificarCodigosLibres(variantes: VarianteDto[]) {
    for (const [i, v] of variantes.entries()) {
      const excluir = v.id ? [v.id] : [];
      if (v.codigoInterno) {
        const [otro] = await this.m.query(
          'SELECT 1 FROM variantes WHERE codigo_interno = $1 AND NOT (id = ANY($2::uuid[]))',
          [v.codigoInterno, excluir],
        );
        if (otro) throw conflictoDeCampo(`variantes.${i}.codigoInterno`, `El código interno ${v.codigoInterno} ya está en uso`);
      }
      if (v.codigoBarras) {
        const [otro] = await this.m.query('SELECT 1 FROM variantes WHERE codigo_barras = $1 AND NOT (id = ANY($2::uuid[]))', [v.codigoBarras, excluir]);
        if (otro) throw conflictoDeCampo(`variantes.${i}.codigoBarras`, `El código de barras ${v.codigoBarras} ya está en uso`);
      }
    }
  }
}
