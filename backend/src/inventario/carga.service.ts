import { BadRequestException, Injectable } from '@nestjs/common';
import * as ExcelJS from 'exceljs';
import type { EntityManager } from 'typeorm';
import type { Sesion } from '../auth/sesion';
import { registrarAuditoria } from '../comun/auditoria';
import { normalizar, textoCelda } from '../comun/excel';
import { PERMISO_VER_COSTOS, tienePermiso } from '../comun/permisos';
import { BaseDatosService } from '../contexto/base-datos.service';
import { hoyEnZona } from '../pacientes/pacientes.service';
import {
  CANTIDAD_MAXIMA,
  CATALOGOS,
  type Catalogo,
  FORMATO_CODIGO,
  FORMATO_CODIGO_BARRAS,
  MENSAJE_CODIGO,
  NOMBRE_CATALOGO,
  PRECIO_MAXIMO,
} from './inventario.dto';
import { ProductosService } from './productos.service';

/** Tamaño máximo del archivo y de filas de una carga. */
export const CARGA_MAX_BYTES = 2 * 1024 * 1024;
export const CARGA_MAX_FILAS = 2000;
const MAX_ERRORES = 300;
const HOJA = 'Productos';

type Clave =
  | 'codigo_modelo'
  | 'descripcion'
  | 'categoria'
  | 'tipo_montura'
  | 'material'
  | 'marca'
  | 'proveedor'
  | 'color'
  | 'talla'
  | 'codigo_interno'
  | 'codigo_barras'
  | 'precio_compra'
  | 'precio_venta'
  | 'stock_minimo'
  | 'stock_inicial';

interface Columna {
  clave: Clave;
  titulo: string;
  obligatoria?: boolean;
  ancho: number;
  ayuda: string;
}

/** Columnas de la plantilla, en orden. "Precio de compra" solo para quien ve costos. */
const COLUMNAS: Columna[] = [
  { clave: 'codigo_modelo', titulo: 'Código del modelo', obligatoria: true, ancho: 18, ayuda: 'Mismo código en varias filas = un modelo con varias variantes (colores, tallas).' },
  { clave: 'descripcion', titulo: 'Descripción', obligatoria: true, ancho: 34, ayuda: 'Igual en todas las filas del mismo modelo.' },
  { clave: 'categoria', titulo: 'Categoría', obligatoria: true, ancho: 18, ayuda: 'Una de la hoja "Valores válidos".' },
  { clave: 'tipo_montura', titulo: 'Tipo de montura', ancho: 18, ayuda: 'Opcional. Igual en todas las filas del mismo modelo.' },
  { clave: 'material', titulo: 'Material', ancho: 16, ayuda: 'Opcional. Igual en todas las filas del mismo modelo.' },
  { clave: 'marca', titulo: 'Marca', ancho: 16, ayuda: 'Opcional. Igual en todas las filas del mismo modelo.' },
  { clave: 'proveedor', titulo: 'Proveedor', ancho: 20, ayuda: 'Opcional. Igual en todas las filas del mismo modelo.' },
  { clave: 'color', titulo: 'Color', ancho: 14, ayuda: 'Opcional. Cada fila del modelo debe tener una combinación de color y talla distinta.' },
  { clave: 'talla', titulo: 'Talla', ancho: 10, ayuda: 'Opcional.' },
  { clave: 'codigo_interno', titulo: 'Código interno', ancho: 16, ayuda: 'Opcional: vacío = lo genera el sistema. Único en la óptica.' },
  { clave: 'codigo_barras', titulo: 'Código de barras', ancho: 18, ayuda: 'Opcional: el del fabricante. Único en la óptica.' },
  { clave: 'precio_compra', titulo: 'Precio de compra (Bs)', ancho: 14, ayuda: 'Opcional. Número con hasta 2 decimales.' },
  { clave: 'precio_venta', titulo: 'Precio de venta (Bs)', ancho: 14, ayuda: 'Opcional. Número con hasta 2 decimales.' },
  { clave: 'stock_minimo', titulo: 'Stock mínimo', ancho: 12, ayuda: 'Opcional. Entero. Para el aviso de stock bajo.' },
  { clave: 'stock_inicial', titulo: 'Stock inicial', ancho: 12, ayuda: 'Opcional. Entero. Entra en la sucursal activa al confirmar. No en categorías por pedido.' },
];

/** Catálogos que se pueden crear desde la carga: categoría, valores y proveedor. */
type CatalogoCarga = 'categoria' | Catalogo | 'proveedor';
const NOMBRE: Record<CatalogoCarga, string> = { categoria: 'Categoría', proveedor: 'Proveedor', ...NOMBRE_CATALOGO };

export interface ErrorCarga {
  fila: number;
  columna: string;
  mensaje: string;
}

export interface ResultadoCarga {
  filas: number;
  productos: number;
  variantes: number;
  stockInicial: number;
  errores: ErrorCarga[];
  /** Total de errores (la lista se corta en MAX_ERRORES). */
  totalErrores: number;
  /** Valores de catálogo que no existen y se crearán si se marca "crear los que falten". */
  catalogosNuevos: Record<CatalogoCarga, string[]>;
  /** Primeras filas leídas, para la vista previa. */
  muestra: FilaCarga[];
}

export interface FilaCarga {
  fila: number;
  codigo_modelo: string;
  descripcion: string;
  categoria: string;
  tipo_montura: string | null;
  material: string | null;
  marca: string | null;
  proveedor: string | null;
  color: string | null;
  talla: string | null;
  codigo_interno: string | null;
  codigo_barras: string | null;
  precio_compra: number | null;
  precio_venta: number | null;
  stock_minimo: number | null;
  stock_inicial: number | null;
}


const vacios = (): Record<CatalogoCarga, string[]> => ({
  categoria: [],
  tipo_montura: [],
  material: [],
  color: [],
  talla: [],
  marca: [],
  proveedor: [],
});

/**
 * Carga masiva del inventario (I7, I8; permiso inventario.carga_masiva).
 * - Plantilla .xlsx con las columnas, una hoja de ejemplo y otra con los valores válidos.
 * - Validar: lee el archivo y devuelve los errores fila por fila, sin guardar nada.
 * - Confirmar: valida otra vez y, sin errores, crea TODO en la transacción de la petición
 *   (todo o nada). Solo crea productos nuevos (D3): un código de modelo existente es un error.
 */
@Injectable()
export class CargaService {
  constructor(
    private readonly baseDatos: BaseDatosService,
    private readonly productos: ProductosService,
  ) {}

  private get m(): EntityManager {
    return this.baseDatos.manager();
  }

  private columnas(costos: boolean) {
    return COLUMNAS.filter((c) => costos || c.clave !== 'precio_compra');
  }

  async plantilla(sesion: Sesion): Promise<{ contenido: Buffer; nombre: string }> {
    const costos = tienePermiso(sesion, PERMISO_VER_COSTOS);
    const columnas = this.columnas(costos);
    const libro = new ExcelJS.Workbook();
    libro.creator = 'Sistema NALUX';
    libro.created = new Date();

    const hoja = libro.addWorksheet(HOJA);
    const encabezado = hoja.addRow(columnas.map((c) => (c.obligatoria ? `${c.titulo} *` : c.titulo)));
    encabezado.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    encabezado.eachCell((celda, i) => {
      celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0A0A0A' } };
      celda.note = columnas[i - 1].ayuda;
    });
    columnas.forEach((c, i) => (hoja.getColumn(i + 1).width = c.ancho));
    hoja.views = [{ state: 'frozen', ySplit: 1 }];
    // Códigos como texto: Excel no les quita los ceros a la izquierda.
    for (const clave of ['codigo_modelo', 'codigo_interno', 'codigo_barras', 'talla'] as Clave[]) {
      const i = columnas.findIndex((c) => c.clave === clave);
      if (i >= 0) hoja.getColumn(i + 1).numFmt = '@';
    }

    const ejemplo = libro.addWorksheet('Ejemplo');
    ejemplo.addRow(['Así se llena (estas filas NO se cargan: la carga solo lee la hoja "Productos").']).font = { italic: true };
    ejemplo.addRow(columnas.map((c) => c.titulo)).font = { bold: true };
    const filasEjemplo: Partial<Record<Clave, string | number>>[] = [
      { codigo_modelo: 'MOD-001', descripcion: 'Montura de ejemplo', categoria: 'Monturas', tipo_montura: 'Completa', material: 'Acetato', color: 'Negro', talla: '52', precio_compra: 100, precio_venta: 300, stock_minimo: 2, stock_inicial: 4 },
      { codigo_modelo: 'MOD-001', descripcion: 'Montura de ejemplo', categoria: 'Monturas', tipo_montura: 'Completa', material: 'Acetato', color: 'Carey', talla: '52', precio_compra: 100, precio_venta: 300, stock_minimo: 2, stock_inicial: 3 },
      { codigo_modelo: 'EST-010', descripcion: 'Estuche de ejemplo', categoria: 'Accesorios', proveedor: 'Distribuidora de ejemplo', precio_compra: 5, precio_venta: 20, stock_inicial: 10 },
    ];
    for (const f of filasEjemplo) ejemplo.addRow(columnas.map((c) => f[c.clave] ?? ''));
    columnas.forEach((c, i) => (ejemplo.getColumn(i + 1).width = c.ancho));

    const instrucciones = libro.addWorksheet('Instrucciones');
    const lineas = [
      'Carga masiva del inventario',
      '',
      '1. Llena la hoja "Productos": una fila por variante (color y talla). No cambies los títulos de la primera fila.',
      '2. Las filas con el mismo "Código del modelo" forman un solo producto con varias variantes; sus datos del modelo deben coincidir.',
      '3. La carga solo crea productos nuevos: si el código del modelo ya existe en el sistema, esa fila da error.',
      `4. Hasta ${CARGA_MAX_FILAS.toLocaleString('es-BO')} filas y ${CARGA_MAX_BYTES / 1024 / 1024} MB por archivo.`,
      '5. Los nombres de categoría, tipo, material, color, talla, marca y proveedor deben existir (hoja "Valores válidos"),',
      '   no importan las mayúsculas ni las tildes. Si falta alguno, al subir el archivo puedes elegir crearlo.',
      '6. El stock inicial entra en la sucursal que tengas elegida en el sistema al confirmar la carga.',
      '7. Primero verás una vista previa con los errores (fila, columna y motivo). Nada se guarda hasta que confirmes,',
      '   y se guarda todo o nada.',
      '',
      'Columnas:',
      ...columnas.map((c) => `• ${c.titulo}${c.obligatoria ? ' (obligatoria)' : ''}: ${c.ayuda}`),
    ];
    for (const l of lineas) instrucciones.addRow([l]);
    instrucciones.getRow(1).font = { bold: true, size: 14 };
    instrucciones.getColumn(1).width = 120;

    const valores = libro.addWorksheet('Valores válidos');
    const opciones = await this.catalogosActivos();
    const listas: [string, string[]][] = [
      ['Categoría', opciones.categoria.map((c) => `${c.nombre}${c.controla_stock ? '' : ' (por pedido, sin stock)'}`)],
      ...CATALOGOS.map((c): [string, string[]] => [NOMBRE_CATALOGO[c], opciones[c].map((v) => v.nombre)]),
      ['Proveedor', opciones.proveedor.map((p) => p.nombre)],
    ];
    valores.addRow(listas.map(([t]) => t)).font = { bold: true };
    const alto = Math.max(0, ...listas.map(([, l]) => l.length));
    for (let i = 0; i < alto; i++) valores.addRow(listas.map(([, l]) => l[i] ?? ''));
    listas.forEach((_, i) => (valores.getColumn(i + 1).width = 24));

    return { contenido: Buffer.from(await libro.xlsx.writeBuffer()), nombre: `plantilla-inventario-${hoyEnZona()}.xlsx` };
  }

  /** Valida sin guardar nada. */
  async validar(sesion: Sesion, archivo: Buffer | undefined, crearCatalogos: boolean): Promise<ResultadoCarga> {
    const { resultado } = await this.analizar(sesion, archivo, crearCatalogos);
    return resultado;
  }

  /** Valida y, sin errores, guarda todo. Con errores → 400 con el mismo resultado de la validación. */
  async confirmar(sesion: Sesion, archivo: Buffer | undefined, crearCatalogos: boolean): Promise<ResultadoCarga> {
    const { resultado, filas } = await this.analizar(sesion, archivo, crearCatalogos);
    if (resultado.totalErrores > 0 || resultado.filas === 0) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'Datos no válidos',
        message: resultado.filas === 0 ? 'El archivo no tiene filas para cargar' : 'El archivo tiene errores: corrígelos y vuelve a subirlo. No se guardó nada.',
        resultado,
      });
    }
    if (resultado.stockInicial > 0 && !sesion.sucursalId) {
      throw new BadRequestException('Elige la sucursal activa: ahí entra el stock inicial');
    }
    const costos = tienePermiso(sesion, PERMISO_VER_COSTOS);

    // 1. Catálogos que faltan (solo si se pidió; si no, ya son errores).
    const ids = await this.idsCatalogos();
    const creados: Record<CatalogoCarga, string[]> = vacios();
    for (const [tipo, nombres] of Object.entries(resultado.catalogosNuevos) as [CatalogoCarga, string[]][]) {
      for (const nombre of nombres) {
        const [{ id }]: { id: string }[] =
          tipo === 'categoria'
            ? await this.m.query('INSERT INTO categorias (organizacion_id, nombre) VALUES ($1, $2) RETURNING id', [sesion.organizacionId, nombre])
            : tipo === 'proveedor'
              ? await this.m.query('INSERT INTO proveedores (organizacion_id, nombre) VALUES ($1, $2) RETURNING id', [sesion.organizacionId, nombre])
              : await this.m.query('INSERT INTO catalogo_valores (organizacion_id, catalogo, nombre) VALUES ($1, $2, $3) RETURNING id', [
                  sesion.organizacionId,
                  tipo,
                  nombre,
                ]);
        ids[tipo].set(normalizar(nombre), id);
        creados[tipo].push(nombre);
      }
    }
    const id = (tipo: CatalogoCarga, nombre: string | null) => (nombre ? ids[tipo].get(normalizar(nombre))! : null);

    // 2. Productos, variantes y stock inicial en bloque (unnest), no fila por fila (revisión
    //    general M5): tres INSERT para todo el archivo. Un producto por código de modelo, con los
    //    datos de su primera fila (la validación ya exigió que coincidan).
    const porModelo = new Map<string, FilaCarga>();
    for (const f of filas) if (!porModelo.has(f.codigo_modelo)) porModelo.set(f.codigo_modelo, f);
    const modelos = [...porModelo.values()];
    const productos: { id: string; codigo_modelo: string }[] = await this.m.query(
      `INSERT INTO productos (organizacion_id, codigo_modelo, descripcion, categoria_id, tipo_montura_id, material_id, marca_id, proveedor_id, creado_por)
       SELECT $1, d.codigo, d.descripcion, d.categoria, d.tipo_montura, d.material, d.marca, d.proveedor, $2
         FROM unnest($3::text[], $4::text[], $5::uuid[], $6::uuid[], $7::uuid[], $8::uuid[], $9::uuid[])
              AS d(codigo, descripcion, categoria, tipo_montura, material, marca, proveedor)
       RETURNING id, codigo_modelo`,
      [
        sesion.organizacionId,
        sesion.usuarioId,
        modelos.map((f) => f.codigo_modelo),
        modelos.map((f) => f.descripcion),
        modelos.map((f) => id('categoria', f.categoria)),
        modelos.map((f) => id('tipo_montura', f.tipo_montura)),
        modelos.map((f) => id('material', f.material)),
        modelos.map((f) => id('marca', f.marca)),
        modelos.map((f) => id('proveedor', f.proveedor)),
      ],
    );
    const productoDe = new Map(productos.map((p) => [p.codigo_modelo, p.id]));

    const escritos = new Set(filas.map((f) => f.codigo_interno).filter((c): c is string => !!c));
    const generados = await this.productos.generarCodigosInternos(filas.filter((f) => !f.codigo_interno).length, escritos);
    const codigos = filas.map((f) => f.codigo_interno || generados.shift()!);
    const variantes: { id: string; codigo_interno: string }[] = await this.productos.unicidadVariante(() =>
      this.m.query(
        `INSERT INTO variantes (organizacion_id, producto_id, color_id, talla_id, codigo_interno, codigo_barras, precio_compra, precio_venta, stock_minimo)
         SELECT $1, d.producto, d.color, d.talla, d.codigo, d.barras, d.compra, d.venta, d.minimo
           FROM unnest($2::uuid[], $3::uuid[], $4::uuid[], $5::text[], $6::text[], $7::numeric[], $8::numeric[], $9::int[])
                AS d(producto, color, talla, codigo, barras, compra, venta, minimo)
         RETURNING id, codigo_interno`,
        [
          sesion.organizacionId,
          filas.map((f) => productoDe.get(f.codigo_modelo)!),
          filas.map((f) => id('color', f.color)),
          filas.map((f) => id('talla', f.talla)),
          codigos,
          filas.map((f) => f.codigo_barras),
          filas.map((f) => (costos ? f.precio_compra : null)),
          filas.map((f) => f.precio_venta),
          filas.map((f) => f.stock_minimo),
        ],
      ),
    );
    const varianteDe = new Map(variantes.map((v) => [v.codigo_interno, v.id]));

    const conStock = filas.map((f, i) => ({ f, codigo: codigos[i] })).filter(({ f }) => f.stock_inicial);
    if (conStock.length) {
      // El trigger aplicar_movimiento_stock() actualiza stock con cada fila, como en una entrada normal.
      await this.m.query(
        `INSERT INTO movimientos_stock (organizacion_id, variante_id, sucursal_id, tipo, cantidad, motivo, usuario_id)
         SELECT $1, d.variante, $2, 'entrada', d.cantidad, d.motivo, $3
           FROM unnest($4::uuid[], $5::int[], $6::text[]) AS d(variante, cantidad, motivo)`,
        [
          sesion.organizacionId,
          sesion.sucursalId,
          sesion.usuarioId,
          conStock.map(({ codigo }) => varianteDe.get(codigo)!),
          conStock.map(({ f }) => f.stock_inicial),
          conStock.map(({ f }) => `Carga masiva (fila ${f.fila})`),
        ],
      );
    }
    await registrarAuditoria(this.m, sesion, 'carga_masiva', 'inventario', null, {
      filas: resultado.filas,
      productos: resultado.productos,
      variantes: resultado.variantes,
      stock_inicial: resultado.stockInicial,
      sucursal_id: resultado.stockInicial > 0 ? sesion.sucursalId : null,
      catalogos_creados: Object.fromEntries(Object.entries(creados).filter(([, l]) => l.length)),
    });
    return resultado;
  }

  // -------------------------------------------------------------------------

  private async catalogosActivos() {
    const categoria: { nombre: string; controla_stock: boolean }[] = await this.m.query(
      'SELECT nombre, controla_stock FROM categorias WHERE activo ORDER BY nombre',
    );
    const filas: { catalogo: Catalogo; nombre: string }[] = await this.m.query('SELECT catalogo, nombre FROM catalogo_valores WHERE activo ORDER BY nombre');
    const proveedor: { nombre: string }[] = await this.m.query('SELECT nombre FROM proveedores WHERE activo ORDER BY nombre');
    const porCatalogo = Object.fromEntries(CATALOGOS.map((c) => [c, filas.filter((f) => f.catalogo === c)])) as unknown as Record<Catalogo, { nombre: string }[]>;
    return { categoria, proveedor, ...porCatalogo };
  }

  /** nombre normalizado → id, de todos los catálogos (activos e inactivos). */
  private async idsCatalogos(): Promise<Record<CatalogoCarga, Map<string, string>>> {
    const mapas = Object.fromEntries((Object.keys(vacios()) as CatalogoCarga[]).map((k) => [k, new Map<string, string>()])) as Record<
      CatalogoCarga,
      Map<string, string>
    >;
    const filas: { tipo: CatalogoCarga; nombre: string; id: string }[] = await this.m.query(
      `SELECT 'categoria' AS tipo, nombre, id FROM categorias
       UNION ALL SELECT catalogo::text, nombre, id FROM catalogo_valores
       UNION ALL SELECT 'proveedor', nombre, id FROM proveedores`,
    );
    for (const f of filas) mapas[f.tipo].set(normalizar(f.nombre), f.id);
    return mapas;
  }

  /** Lee el archivo y valida cada fila contra la base. No escribe nada. */
  private async analizar(sesion: Sesion, archivo: Buffer | undefined, crearCatalogos = false): Promise<{ resultado: ResultadoCarga; filas: FilaCarga[] }> {
    if (!archivo || archivo.length === 0) throw new BadRequestException('Elige el archivo de Excel (.xlsx) de la plantilla');
    // Un .xlsx es un ZIP: empieza con "PK".
    if (archivo.length < 4 || archivo[0] !== 0x50 || archivo[1] !== 0x4b) {
      throw new BadRequestException('El archivo debe ser un Excel .xlsx (usa la plantilla descargada)');
    }
    const libro = new ExcelJS.Workbook();
    try {
      await libro.xlsx.load(archivo as unknown as ArrayBuffer);
    } catch {
      throw new BadRequestException('No se pudo leer el archivo: guárdalo como Excel (.xlsx) y vuelve a subirlo');
    }
    const hoja = libro.getWorksheet(HOJA) ?? libro.worksheets[0];
    if (!hoja) throw new BadRequestException(`El archivo no tiene la hoja "${HOJA}"`);

    const costos = tienePermiso(sesion, PERMISO_VER_COSTOS);
    const errores: ErrorCarga[] = [];
    let totalErrores = 0;
    const error = (fila: number, columna: string, mensaje: string) => {
      totalErrores++;
      if (errores.length < MAX_ERRORES) errores.push({ fila, columna, mensaje });
    };

    // Encabezados: por título (sin importar mayúsculas, tildes ni el "*"), en cualquier orden.
    const porTitulo = new Map(COLUMNAS.map((c) => [normalizar(c.titulo), c]));
    const posicion = new Map<Clave, number>();
    hoja.getRow(1).eachCell((celda, n) => {
      const titulo = normalizar(textoCelda(celda).replace(/\*/g, ''));
      const columna = porTitulo.get(titulo);
      if (columna) posicion.set(columna.clave, n);
      else if (titulo) error(1, textoCelda(celda), 'Columna desconocida: se ignora. Usa los títulos de la plantilla');
    });
    const faltan = COLUMNAS.filter((c) => c.obligatoria && !posicion.has(c.clave));
    if (faltan.length) {
      throw new BadRequestException(`Faltan columnas obligatorias: ${faltan.map((c) => c.titulo).join(', ')}. Usa la plantilla descargada.`);
    }
    if (posicion.has('precio_compra') && !costos) {
      error(1, 'Precio de compra (Bs)', 'No tienes permiso para cargar precios de compra: quita esa columna');
    }
    const titulo = (clave: Clave) => COLUMNAS.find((c) => c.clave === clave)!.titulo;

    // Filas con algún dato.
    const crudas: { fila: number; valores: Partial<Record<Clave, string>> }[] = [];
    hoja.eachRow({ includeEmpty: false }, (row, n) => {
      if (n === 1) return;
      const valores: Partial<Record<Clave, string>> = {};
      for (const [clave, col] of posicion) valores[clave] = textoCelda(row.getCell(col));
      if (Object.values(valores).some((v) => v)) crudas.push({ fila: n, valores });
    });
    if (crudas.length > CARGA_MAX_FILAS) {
      throw new BadRequestException(`El archivo tiene ${crudas.length} filas; el máximo por carga es ${CARGA_MAX_FILAS}. Divídelo en varios archivos.`);
    }

    const ids = await this.idsCatalogos();
    const inactivos = await this.nombresInactivos();
    const porPedido = new Set<string>(
      ((await this.m.query('SELECT nombre FROM categorias WHERE NOT controla_stock')) as { nombre: string }[]).map((c) => normalizar(c.nombre)),
    );
    const catalogosNuevos = vacios();
    const nuevosNormalizados = Object.fromEntries((Object.keys(catalogosNuevos) as CatalogoCarga[]).map((k) => [k, new Set<string>()])) as Record<
      CatalogoCarga,
      Set<string>
    >;

    const texto = (n: number, clave: Clave, valor: string | undefined, max: number): string | null => {
      const t = (valor ?? '').replace(/\s+/g, ' ').trim();
      if (!t) return null;
      if (t.length > max) {
        error(n, titulo(clave), `No puede pasar de ${max} caracteres`);
        return null;
      }
      return t;
    };
    const numeroDecimal = (n: number, clave: Clave, valor: string | undefined): number | null => {
      const t = (valor ?? '').replace(/\s/g, '').replace(',', '.');
      if (!t) return null;
      if (!/^\d+(\.\d+)?$/.test(t)) return error(n, titulo(clave), `"${valor}" no es un número válido (sin signos ni letras)`), null;
      const x = Number(t);
      if (Math.abs(Math.round(x * 100) - x * 100) > 1e-6) return error(n, titulo(clave), 'Usa hasta 2 decimales'), null;
      if (x > PRECIO_MAXIMO) return error(n, titulo(clave), 'El monto es demasiado alto'), null;
      return Math.round(x * 100) / 100;
    };
    const entero = (n: number, clave: Clave, valor: string | undefined): number | null => {
      const t = (valor ?? '').replace(/\s/g, '');
      if (!t) return null;
      if (!/^\d+(\.0+)?$/.test(t)) return error(n, titulo(clave), `"${valor}" debe ser un número entero de 0 o más`), null;
      const x = Number(t);
      if (x > CANTIDAD_MAXIMA) return error(n, titulo(clave), 'La cantidad es demasiado alta'), null;
      return x;
    };
    const catalogo = (n: number, tipo: CatalogoCarga, clave: Clave, valor: string | null) => {
      if (!valor) return;
      const k = normalizar(valor);
      if (inactivos[tipo].has(k)) return error(n, titulo(clave), `"${valor}" está desactivado: reactívalo en Catálogos o usa otro`);
      if (ids[tipo].has(k)) return;
      if (!nuevosNormalizados[tipo].has(k)) {
        nuevosNormalizados[tipo].add(k);
        catalogosNuevos[tipo].push(valor);
      }
      if (!crearCatalogos) error(n, titulo(clave), `${NOMBRE[tipo]} "${valor}" no existe: créalo en Catálogos o marca "Crear los valores que falten"`);
    };

    const filas: FilaCarga[] = [];
    for (const { fila: n, valores } of crudas) {
      const codigoModelo = (valores.codigo_modelo ?? '').trim().toUpperCase();
      if (!codigoModelo) error(n, titulo('codigo_modelo'), 'Es obligatorio');
      else if (!FORMATO_CODIGO.test(codigoModelo)) error(n, titulo('codigo_modelo'), `Debe tener ${MENSAJE_CODIGO}`);
      const descripcion = texto(n, 'descripcion', valores.descripcion, 200);
      if (!descripcion && !(valores.descripcion ?? '').trim()) error(n, titulo('descripcion'), 'Es obligatoria');
      const categoria = texto(n, 'categoria', valores.categoria, 80);
      if (!categoria && !(valores.categoria ?? '').trim()) error(n, titulo('categoria'), 'Es obligatoria');

      const f: FilaCarga = {
        fila: n,
        codigo_modelo: codigoModelo,
        descripcion: descripcion ?? '',
        categoria: categoria ?? '',
        tipo_montura: texto(n, 'tipo_montura', valores.tipo_montura, 80),
        material: texto(n, 'material', valores.material, 80),
        marca: texto(n, 'marca', valores.marca, 80),
        proveedor: texto(n, 'proveedor', valores.proveedor, 120),
        color: texto(n, 'color', valores.color, 80),
        talla: texto(n, 'talla', valores.talla, 80),
        codigo_interno: null,
        codigo_barras: null,
        precio_compra: costos ? numeroDecimal(n, 'precio_compra', valores.precio_compra) : null,
        precio_venta: numeroDecimal(n, 'precio_venta', valores.precio_venta),
        stock_minimo: entero(n, 'stock_minimo', valores.stock_minimo),
        stock_inicial: entero(n, 'stock_inicial', valores.stock_inicial),
      };
      const interno = (valores.codigo_interno ?? '').trim().toUpperCase();
      if (interno) {
        if (FORMATO_CODIGO.test(interno)) f.codigo_interno = interno;
        else error(n, titulo('codigo_interno'), `Debe tener ${MENSAJE_CODIGO}`);
      }
      const barras = (valores.codigo_barras ?? '').trim().toUpperCase();
      if (barras) {
        if (FORMATO_CODIGO_BARRAS.test(barras)) f.codigo_barras = barras;
        else error(n, titulo('codigo_barras'), 'Solo letras, números, espacios, punto, guion o barra (hasta 60)');
      }

      catalogo(n, 'categoria', 'categoria', f.categoria || null);
      catalogo(n, 'tipo_montura', 'tipo_montura', f.tipo_montura);
      catalogo(n, 'material', 'material', f.material);
      catalogo(n, 'marca', 'marca', f.marca);
      catalogo(n, 'proveedor', 'proveedor', f.proveedor);
      catalogo(n, 'color', 'color', f.color);
      catalogo(n, 'talla', 'talla', f.talla);
      if (f.stock_inicial && f.categoria && porPedido.has(normalizar(f.categoria))) {
        error(n, titulo('stock_inicial'), `La categoría "${f.categoria}" es por pedido: no lleva stock`);
      }
      filas.push(f);
    }

    // Coherencia dentro del archivo: mismo modelo = mismos datos del modelo; combinaciones y códigos únicos.
    const primeraDelModelo = new Map<string, FilaCarga>();
    const combinaciones = new Map<string, number>();
    const internos = new Map<string, number>();
    const barras = new Map<string, number>();
    const camposModelo: Clave[] = ['descripcion', 'categoria', 'tipo_montura', 'material', 'marca', 'proveedor'];
    for (const f of filas) {
      if (!f.codigo_modelo) continue;
      const primera = primeraDelModelo.get(f.codigo_modelo);
      if (!primera) primeraDelModelo.set(f.codigo_modelo, f);
      else {
        for (const campo of camposModelo) {
          const a = primera[campo as keyof FilaCarga] as string | null;
          const b = f[campo as keyof FilaCarga] as string | null;
          if (normalizar(a ?? '') !== normalizar(b ?? '')) {
            error(f.fila, titulo(campo), `No coincide con la fila ${primera.fila} (mismo código de modelo ${f.codigo_modelo})`);
          }
        }
      }
      const combinacion = `${f.codigo_modelo}|${normalizar(f.color ?? '')}|${normalizar(f.talla ?? '')}`;
      if (combinaciones.has(combinacion)) error(f.fila, titulo('color'), `Repite el color y la talla de la fila ${combinaciones.get(combinacion)}`);
      else combinaciones.set(combinacion, f.fila);
      if (f.codigo_interno) {
        if (internos.has(f.codigo_interno)) error(f.fila, titulo('codigo_interno'), `Repite el código interno de la fila ${internos.get(f.codigo_interno)}`);
        else internos.set(f.codigo_interno, f.fila);
      }
      if (f.codigo_barras) {
        if (barras.has(f.codigo_barras)) error(f.fila, titulo('codigo_barras'), `Repite el código de barras de la fila ${barras.get(f.codigo_barras)}`);
        else barras.set(f.codigo_barras, f.fila);
      }
    }

    // Contra la base: modelos y códigos que ya existen.
    const modelos = [...primeraDelModelo.keys()];
    if (modelos.length) {
      const existentes: { codigo_modelo: string }[] = await this.m.query('SELECT codigo_modelo FROM productos WHERE codigo_modelo = ANY($1::text[])', [modelos]);
      const usados = new Set(existentes.map((e) => e.codigo_modelo));
      for (const f of filas) {
        if (usados.has(f.codigo_modelo)) error(f.fila, titulo('codigo_modelo'), `El modelo ${f.codigo_modelo} ya existe: la carga solo crea productos nuevos`);
      }
    }
    if (internos.size || barras.size) {
      const usados: { codigo_interno: string; codigo_barras: string | null }[] = await this.m.query(
        'SELECT codigo_interno, codigo_barras FROM variantes WHERE codigo_interno = ANY($1::text[]) OR codigo_barras = ANY($2::text[])',
        [[...internos.keys()], [...barras.keys()]],
      );
      const usadosInternos = new Set(usados.map((u) => u.codigo_interno));
      const usadosBarras = new Set(usados.map((u) => u.codigo_barras).filter(Boolean));
      for (const f of filas) {
        if (f.codigo_interno && usadosInternos.has(f.codigo_interno)) error(f.fila, titulo('codigo_interno'), `El código ${f.codigo_interno} ya está en uso`);
        if (f.codigo_barras && usadosBarras.has(f.codigo_barras)) error(f.fila, titulo('codigo_barras'), `El código de barras ${f.codigo_barras} ya está en uso`);
      }
    }

    errores.sort((a, b) => a.fila - b.fila);
    return {
      filas,
      resultado: {
        filas: filas.length,
        productos: primeraDelModelo.size,
        variantes: filas.length,
        stockInicial: filas.reduce((s, f) => s + (f.stock_inicial ?? 0), 0),
        errores,
        totalErrores,
        catalogosNuevos,
        muestra: filas.slice(0, 20),
      },
    };
  }

  private async nombresInactivos(): Promise<Record<CatalogoCarga, Set<string>>> {
    const filas: { tipo: CatalogoCarga; nombre: string }[] = await this.m.query(
      `SELECT 'categoria' AS tipo, nombre FROM categorias WHERE NOT activo
       UNION ALL SELECT catalogo::text, nombre FROM catalogo_valores WHERE NOT activo
       UNION ALL SELECT 'proveedor', nombre FROM proveedores WHERE NOT activo`,
    );
    const mapas = Object.fromEntries((Object.keys(vacios()) as CatalogoCarga[]).map((k) => [k, new Set<string>()])) as Record<CatalogoCarga, Set<string>>;
    for (const f of filas) mapas[f.tipo].add(normalizar(f.nombre));
    return mapas;
  }
}
