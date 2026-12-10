/**
 * H5 · Inventario: productos con variantes, stock solo por movimientos (sin negativos),
 * costos ocultos sin inventario.ver_costos (API, ficha, exportación y plantilla), lector de
 * códigos, catálogos editables, carga masiva (válida e inválida, todo o nada) y aislamiento
 * Norte/Sur.
 * Corre en la base de pruebas (nalux_test): pnpm --filter backend test:e2e la rehace antes.
 *
 * Lo que crean estas pruebas se borra al final con el usuario dueño (nalux_app no borra),
 * y el stock de la semilla se recalcula a partir de sus movimientos.
 */
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import * as ExcelJS from 'exceljs';
import { Client } from 'pg';
import request = require('supertest');
import { AppModule } from '../src/app.module';
import { COOKIE_SESION } from '../src/auth/sesion';
import { configurarApp } from '../src/configurar-app';
import { BaseDatosService } from '../src/contexto/base-datos.service';
import { conexionDueno } from './utilidades';

const NORTE = 'a0000000-0000-4000-8000-000000000001';
const SUR = 'b0000000-0000-4000-8000-000000000001';
const CENTRAL = 'a0000000-0000-4000-8000-0000000000b1';
const CAMPANA_ENERO = 'a0000000-0000-4000-8000-0000000000b2';
const SUCURSAL_SUR = 'b0000000-0000-4000-8000-0000000000b1';
const CAT_MONTURAS = 'a0000000-0000-4000-8000-000000000c01';
const CAT_LENTES_CONTACTO = 'a0000000-0000-4000-8000-000000000c04';
const TIPO_COMPLETA = 'a0000000-0000-4000-8000-000000000d01';
const MATERIAL_ACETATO = 'a0000000-0000-4000-8000-000000000d11';
const COLOR_NEGRO = 'a0000000-0000-4000-8000-000000000d21';
const COLOR_CAREY = 'a0000000-0000-4000-8000-000000000d22';
const TALLA_52 = 'a0000000-0000-4000-8000-000000000d31';
const PRODUCTO_DEMO_100 = 'a0000000-0000-4000-8000-000000000f01';
const VARIANTE_NT1 = 'a0000000-0000-4000-8000-000000000101';
const VARIANTE_LENTE_CONTACTO = 'a0000000-0000-4000-8000-000000000105';
const CONTRASENA = 'Demo-2026!';
const IP = '203.0.113.90';

/** Texto único por corrida, para poder repetir las pruebas. */
const sufijo = String(Date.now()).slice(-6);

/** Libro de Excel en memoria con la hoja "Productos". */
async function excel(titulos: string[], filas: (string | number | null)[][]): Promise<Buffer> {
  const libro = new ExcelJS.Workbook();
  const hoja = libro.addWorksheet('Productos');
  hoja.addRow(titulos);
  for (const f of filas) hoja.addRow(f);
  return Buffer.from(await libro.xlsx.writeBuffer());
}

async function leerExcel(contenido: Buffer): Promise<ExcelJS.Workbook> {
  const libro = new ExcelJS.Workbook();
  await libro.xlsx.load(contenido as unknown as ArrayBuffer);
  return libro;
}

/** supertest: recibir el cuerpo binario como Buffer. */
const binario = (res: request.Response, fin: (e: Error | null, b: Buffer) => void) => {
  const partes: Buffer[] = [];
  res.on('data', (p: Buffer) => partes.push(p));
  res.on('end', () => fin(null, Buffer.concat(partes)));
};

describe('H5 · Inventario', () => {
  let app: NestExpressApplication;
  let baseDatos: BaseDatosService;
  let dueno: Client;
  let inicio: Date;
  const api = () => request(app.getHttpServer());
  const usuariosCreados: string[] = [];

  let adminNorte: string;
  let vendedora: string;
  let clinico: string;
  let adminSur: string;
  /** Usuario con inventario.ver + inventario.editar, SIN costos. */
  let editorSinCostos: string;

  async function ingresar(identificador: string, contrasena = CONTRASENA): Promise<string> {
    const r = await api().post('/api/auth/ingresar').set('X-Forwarded-For', IP).send({ identificador, contrasena });
    expect(r.status).toBe(200);
    return ([] as string[])
      .concat(r.headers['set-cookie'] ?? [])
      .find((c) => c.startsWith(`${COOKIE_SESION}=`))!
      .split(';')[0];
  }

  const producto = (codigo: string, extra: Record<string, unknown> = {}) => ({
    codigoModelo: codigo,
    descripcion: `Montura de prueba ${codigo}`,
    categoriaId: CAT_MONTURAS,
    tipoMonturaId: TIPO_COMPLETA,
    materialId: MATERIAL_ACETATO,
    variantes: [
      { colorId: COLOR_NEGRO, tallaId: TALLA_52, precioCompra: 100, precioVenta: 300, stockMinimo: 1, stockInicial: 3 },
      { colorId: COLOR_CAREY, tallaId: TALLA_52, precioCompra: 100, precioVenta: 300 },
    ],
    ...extra,
  });

  /** Cuerpo de edición a partir de la ficha. */
  const cuerpoEdicion = (ficha: Record<string, any>, costos: boolean, cambios: Record<string, unknown> = {}) => ({
    codigoModelo: ficha.codigo_modelo,
    descripcion: ficha.descripcion,
    categoriaId: ficha.categoria_id,
    tipoMonturaId: ficha.tipo_montura_id,
    materialId: ficha.material_id,
    marcaId: ficha.marca_id,
    proveedorId: ficha.proveedor_id,
    variantes: ficha.variantes.map((v: Record<string, any>) => ({
      id: v.id,
      colorId: v.color_id,
      tallaId: v.talla_id,
      codigoInterno: v.codigo_interno,
      codigoBarras: v.codigo_barras,
      ...(costos ? { precioCompra: v.precio_compra } : {}),
      precioVenta: v.precio_venta,
      stockMinimo: v.stock_minimo,
      activo: v.activo,
    })),
    ...cambios,
  });

  const stockDe = (ficha: Record<string, any>, varianteId: string, sucursalId: string): number =>
    ficha.variantes.find((v: any) => v.id === varianteId)?.stock.find((s: any) => s.sucursal_id === sucursalId)?.cantidad ?? 0;

  function crearProducto(cookie: string, cuerpo: Record<string, unknown>, sucursal = CENTRAL) {
    return api().post('/api/inventario/productos').set('Cookie', cookie).set('X-Sucursal-Id', sucursal).send(cuerpo);
  }

  function mover(cookie: string, cuerpo: Record<string, unknown>, sucursal = CENTRAL) {
    return api().post('/api/inventario/movimientos').set('Cookie', cookie).set('X-Sucursal-Id', sucursal).send(cuerpo);
  }

  beforeAll(async () => {
    dueno = await conexionDueno();
    await dueno.query(`DELETE FROM intentos_ingreso WHERE ip <<= '203.0.113.0/24'::inet`);
    inicio = (await dueno.query('SELECT now() AS ahora')).rows[0].ahora;

    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarApp(app);
    await app.init();
    baseDatos = app.get(BaseDatosService);
    [adminNorte, vendedora, clinico, adminSur] = await Promise.all([
      ingresar('admin.norte'),
      ingresar('vendedora.norte'),
      ingresar('clinico.norte'),
      ingresar('admin.sur'),
    ]);

    const editor = await api()
      .post('/api/usuarios')
      .set('Cookie', adminNorte)
      .send({
        nombreCompleto: 'Editor de inventario de prueba',
        correo: `inventario${sufijo}@demo-norte.test`,
        nombreUsuario: `inventario${sufijo}.norte`,
        contrasena: 'Clave-inicial-1',
        esAdministradorGeneral: false,
        rolPlantillaId: null,
        permisos: ['inventario.ver', 'inventario.editar', 'inventario.carga_masiva'],
        sucursales: [CENTRAL],
      });
    expect(editor.status).toBe(201);
    usuariosCreados.push(editor.body.id);
    editorSinCostos = await ingresar(`inventario${sufijo}.norte`, 'Clave-inicial-1');
  });

  afterAll(async () => {
    // Todo lo creado durante esta corrida (las tablas del inventario no se borran desde la API).
    await dueno.query(`DELETE FROM movimientos_stock WHERE creado_en >= $1`, [inicio]);
    const variantes = (await dueno.query(`SELECT id FROM variantes WHERE creado_en >= $1`, [inicio])).rows.map((r) => r.id);
    await dueno.query(`DELETE FROM stock WHERE variante_id = ANY($1::uuid[])`, [variantes]);
    await dueno.query(`DELETE FROM variantes WHERE id = ANY($1::uuid[])`, [variantes]);
    await dueno.query(`DELETE FROM productos WHERE creado_en >= $1`, [inicio]);
    await dueno.query(`DELETE FROM catalogo_valores WHERE creado_en >= $1`, [inicio]);
    await dueno.query(`DELETE FROM categorias WHERE creado_en >= $1`, [inicio]);
    await dueno.query(`DELETE FROM proveedores WHERE creado_en >= $1`, [inicio]);
    // El stock de la semilla vuelve a ser la suma de sus movimientos.
    await dueno.query(
      `UPDATE stock s SET cantidad = coalesce((SELECT sum(m.cantidad) FROM movimientos_stock m
         WHERE m.variante_id = s.variante_id AND m.sucursal_id = s.sucursal_id), 0)`,
    );
    await dueno.query(`UPDATE variantes SET precio_compra = 120.00, precio_venta = 350.00, activo = true WHERE id = $1`, [VARIANTE_NT1]);
    await dueno.query(
      `DELETE FROM auditoria WHERE creado_en >= $1 AND entidad IN ('producto', 'categoria', 'catalogo_valor', 'proveedor', 'inventario')`,
      [inicio],
    );
    if (usuariosCreados.length) {
      await dueno.query(`DELETE FROM auditoria WHERE usuario_id = ANY($1::uuid[]) OR (entidad = 'usuario' AND entidad_id = ANY($1::uuid[]))`, [usuariosCreados]);
      await dueno.query(`DELETE FROM sesiones WHERE usuario_id = ANY($1::uuid[])`, [usuariosCreados]);
      await dueno.query(`DELETE FROM intentos_ingreso WHERE clave = ANY($1::text[])`, [usuariosCreados.map((u) => `u:${u}`)]);
      await dueno.query(`DELETE FROM usuarios WHERE id = ANY($1::uuid[])`, [usuariosCreados]);
    }
    await dueno.end();
    await app.close();
  });

  // ---------------------------------------------------------------------------
  describe('Permisos', () => {
    it('el clínico (sin inventario.ver) no entra a ninguna ruta del inventario', async () => {
      await api().get('/api/inventario').set('Cookie', clinico).expect(403);
      await api().get(`/api/inventario/productos/${PRODUCTO_DEMO_100}`).set('Cookie', clinico).expect(403);
      await api().get('/api/inventario/opciones').set('Cookie', clinico).expect(403);
      await api().get('/api/inventario/movimientos').set('Cookie', clinico).expect(403);
    });

    it('la vendedora (solo inventario.ver) lee, pero no crea productos, movimientos, catálogos ni cargas', async () => {
      await api().get('/api/inventario').set('Cookie', vendedora).expect(200);
      await api().get('/api/inventario/categorias').set('Cookie', vendedora).expect(200);
      expect((await crearProducto(vendedora, producto(`V${sufijo}`))).status).toBe(403);
      expect((await mover(vendedora, { tipo: 'entrada', varianteId: VARIANTE_NT1, cantidad: 1 })).status).toBe(403);
      await api().post('/api/inventario/valores').set('Cookie', vendedora).send({ catalogo: 'color', nombre: 'X' }).expect(403);
      await api().get('/api/inventario/carga/plantilla').set('Cookie', vendedora).expect(403);
    });
  });

  // ---------------------------------------------------------------------------
  describe('Costos (inventario.ver_costos)', () => {
    it('sin el permiso, el precio de compra no sale en el listado ni en la ficha', async () => {
      const lista = await api().get('/api/inventario').set('Cookie', vendedora).query({ busqueda: 'NT-000001' }).expect(200);
      expect(lista.body.datos[0].codigo_interno).toBe('NT-000001');
      expect(lista.body.datos[0]).not.toHaveProperty('precio_compra');
      expect(lista.body.datos[0].precio_venta).toBe(350);
      const ficha = await api().get(`/api/inventario/productos/${PRODUCTO_DEMO_100}`).set('Cookie', vendedora).expect(200);
      for (const v of ficha.body.variantes) expect(v).not.toHaveProperty('precio_compra');
      // Ordenar por precio de compra tampoco lo filtra: la columna no está en la lista blanca.
      const orden = await api().get('/api/inventario').set('Cookie', vendedora).query({ orden: 'precio_compra' }).expect(200);
      expect(orden.body.datos[0]).not.toHaveProperty('precio_compra');
    });

    it('con el permiso (administradora) sí sale', async () => {
      const ficha = await api().get(`/api/inventario/productos/${PRODUCTO_DEMO_100}`).set('Cookie', adminNorte).expect(200);
      expect(ficha.body.variantes.find((v: any) => v.id === VARIANTE_NT1).precio_compra).toBe(120);
    });

    it('la exportación a Excel no trae la columna de costos sin el permiso', async () => {
      const sin = await api().get('/api/inventario/exportar').set('Cookie', vendedora).query({ formato: 'xlsx' }).buffer(true).parse(binario).expect(200);
      const con = await api().get('/api/inventario/exportar').set('Cookie', adminNorte).query({ formato: 'xlsx' }).buffer(true).parse(binario).expect(200);
      const titulos = async (b: Buffer) => {
        const hoja = (await leerExcel(b)).worksheets[0];
        const valores: string[] = [];
        hoja.eachRow((fila) => fila.eachCell((c) => valores.push(String(c.value))));
        return valores;
      };
      expect(await titulos(sin.body)).not.toContain('Precio de compra (Bs)');
      expect((await titulos(sin.body)).join(' ')).not.toMatch(/\b120\b/);
      expect(await titulos(con.body)).toContain('Precio de compra (Bs)');
      const pdf = await api().get('/api/inventario/exportar').set('Cookie', vendedora).query({ formato: 'pdf' }).expect(200);
      expect(pdf.headers['content-type']).toContain('application/pdf');
    });

    it('quien edita sin ver costos no puede enviar precio de compra, y al editar se conserva el guardado', async () => {
      const r = await crearProducto(editorSinCostos, producto(`SC${sufijo}`));
      expect(r.status).toBe(403);
      expect(r.body.message).toBe('No tienes permiso para ver ni cambiar el precio de compra');

      const ficha = (await api().get(`/api/inventario/productos/${PRODUCTO_DEMO_100}`).set('Cookie', editorSinCostos).expect(200)).body;
      const editado = await api()
        .patch(`/api/inventario/productos/${PRODUCTO_DEMO_100}`)
        .set('Cookie', editorSinCostos)
        .send(cuerpoEdicion(ficha, false, { descripcion: 'Montura demo clásica' }));
      expect(editado.status).toBe(200);
      const [{ precio_compra }] = (await dueno.query('SELECT precio_compra::float8 AS precio_compra FROM variantes WHERE id = $1', [VARIANTE_NT1])).rows;
      expect(precio_compra).toBe(120);
    });

    it('la auditoría registra que cambió el precio de compra, sin el monto', async () => {
      const ficha = (await api().get(`/api/inventario/productos/${PRODUCTO_DEMO_100}`).set('Cookie', adminNorte).expect(200)).body;
      const cuerpo = cuerpoEdicion(ficha, true);
      cuerpo.variantes.find((v: any) => v.id === VARIANTE_NT1).precioCompra = 130.5;
      await api().patch(`/api/inventario/productos/${PRODUCTO_DEMO_100}`).set('Cookie', adminNorte).send(cuerpo).expect(200);
      const [fila] = (
        await dueno.query(`SELECT detalle FROM auditoria WHERE entidad = 'producto' AND entidad_id = $1 AND accion = 'editar' ORDER BY id DESC LIMIT 1`, [
          PRODUCTO_DEMO_100,
        ])
      ).rows;
      const texto = JSON.stringify(fila.detalle);
      expect(texto).toContain('cambió (monto no registrado)');
      expect(texto).not.toMatch(/130|120/);
    });
  });

  // ---------------------------------------------------------------------------
  describe('Productos y variantes', () => {
    let productoId: string;
    let varianteNegra: string;

    it('un error de validación en una variante llega con su ruta (variantes.N.campo)', async () => {
      const r = await crearProducto(adminNorte, producto(`V${sufijo}`, { variantes: [{ precioVenta: -5 }] }));
      expect(r.status).toBe(400);
      expect(r.body.errores).toEqual([{ campo: 'variantes.0.precioVenta', mensajes: ['El precio de venta no puede ser negativo'] }]);
    });

    it('crea un modelo con variantes, código interno generado con el prefijo y stock inicial en la sucursal activa', async () => {
      const r = await crearProducto(adminNorte, producto(`P${sufijo}`));
      expect(r.status).toBe(201);
      productoId = r.body.id;
      expect(r.body.codigo_modelo).toBe(`P${sufijo}`);
      expect(r.body.variantes).toHaveLength(2);
      for (const v of r.body.variantes) expect(v.codigo_interno).toMatch(/^NT-\d{6}$/);
      const negra = r.body.variantes.find((v: any) => v.color === 'Negro');
      varianteNegra = negra.id;
      expect(negra.stock_total).toBe(3);
      expect(stockDe(r.body, varianteNegra, CENTRAL)).toBe(3);
      const movimiento = await dueno.query(`SELECT tipo, cantidad, sucursal_id FROM movimientos_stock WHERE variante_id = $1`, [varianteNegra]);
      expect(movimiento.rows).toEqual([{ tipo: 'entrada', cantidad: 3, sucursal_id: CENTRAL }]);
    });

    it('el código interno se puede escribir a mano (se guarda en mayúsculas) y no se repite', async () => {
      const cuerpo = producto(`M${sufijo}`, { variantes: [{ codigoInterno: `man-${sufijo}`, precioVenta: 10 }] });
      const r = await crearProducto(adminNorte, cuerpo);
      expect(r.status).toBe(201);
      expect(r.body.variantes[0].codigo_interno).toBe(`MAN-${sufijo}`);
      const repetido = await crearProducto(adminNorte, producto(`M2${sufijo}`, { variantes: [{ codigoInterno: `MAN-${sufijo}` }] }));
      expect(repetido.status).toBe(409);
      expect(repetido.body.errores[0].campo).toBe('variantes.0.codigoInterno');
    });

    it('rechaza un código de modelo repetido, combinaciones repetidas y valores de otro catálogo', async () => {
      expect((await crearProducto(adminNorte, producto('demo-100'))).status).toBe(409);
      const repetida = await crearProducto(adminNorte, producto(`R${sufijo}`, { variantes: [{ colorId: COLOR_NEGRO }, { colorId: COLOR_NEGRO }] }));
      expect(repetida.status).toBe(400);
      expect(repetida.body.errores[0].campo).toBe('variantes.1.colorId');
      const cruzado = await crearProducto(adminNorte, producto(`X${sufijo}`, { tipoMonturaId: COLOR_NEGRO }));
      expect(cruzado.status).toBe(400);
      expect(cruzado.body.message).toBe('Tipo de montura: el valor no existe');
      const sinVariantes = await crearProducto(adminNorte, producto(`S${sufijo}`, { variantes: [] }));
      expect(sinVariantes.status).toBe(400);
    });

    it('una categoría por pedido no admite stock inicial', async () => {
      const r = await crearProducto(adminNorte, {
        codigoModelo: `LC${sufijo}`,
        descripcion: 'Lente de contacto de prueba',
        categoriaId: CAT_LENTES_CONTACTO,
        variantes: [{ stockInicial: 2 }],
      });
      expect(r.status).toBe(400);
      expect(r.body.message).toBe('Esta categoría es por pedido: no lleva stock');
    });

    it('al editar hay que enviar todas las variantes existentes; se desactivan, no se borran', async () => {
      const ficha = (await api().get(`/api/inventario/productos/${productoId}`).set('Cookie', adminNorte).expect(200)).body;
      const incompleto = cuerpoEdicion(ficha, true);
      incompleto.variantes = incompleto.variantes.slice(0, 1);
      const r = await api().patch(`/api/inventario/productos/${productoId}`).set('Cookie', adminNorte).send(incompleto);
      expect(r.status).toBe(400);
      expect(r.body.message).toMatch(/para quitar una, desactívala/);

      const cuerpo = cuerpoEdicion(ficha, true);
      const carey = cuerpo.variantes.find((v: any) => v.id !== varianteNegra);
      carey.activo = false;
      cuerpo.variantes.push({ colorId: null, tallaId: null, precioVenta: 50 });
      const editado = await api().patch(`/api/inventario/productos/${productoId}`).set('Cookie', adminNorte).send(cuerpo).expect(200);
      expect(editado.body.variantes).toHaveLength(3);
      expect(editado.body.variantes.find((v: any) => v.id === carey.id).activo).toBe(false);
      const listado = await api().get('/api/inventario').set('Cookie', adminNorte).query({ busqueda: `P${sufijo}` }).expect(200);
      expect(listado.body.total).toBe(2); // la desactivada no sale entre los activos
    });

    it('lector de código de barras: código interno o del fabricante, sin importar mayúsculas', async () => {
      const r = await api().get('/api/inventario/codigo/7790000000017').set('Cookie', vendedora).expect(200);
      expect(r.body).toEqual({ varianteId: VARIANTE_NT1, productoId: PRODUCTO_DEMO_100, codigoInterno: 'NT-000001' });
      const minusculas = await api().get('/api/inventario/codigo/nt-000001').set('Cookie', vendedora).expect(200);
      expect(minusculas.body.varianteId).toBe(VARIANTE_NT1);
      await api().get('/api/inventario/codigo/NO-EXISTE').set('Cookie', vendedora).expect(404);
    });

    it('filtro de stock bajo y stock por sucursal', async () => {
      const bajo = await api().get('/api/inventario').set('Cookie', adminNorte).query({ stockBajo: 'true', tamano: 100 }).expect(200);
      const codigos = bajo.body.datos.map((d: any) => d.codigo_interno);
      expect(codigos).toContain('NT-000002'); // stock 1, mínimo 2
      expect(codigos).not.toContain('NT-000001');
      const campana = await api().get('/api/inventario').set('Cookie', adminNorte).query({ sucursalId: CAMPANA_ENERO, busqueda: 'NT-000001' }).expect(200);
      expect(campana.body.datos[0].stock).toBe(2);
      const porPedido = await api().get('/api/inventario').set('Cookie', adminNorte).query({ busqueda: 'LC-MENSUAL' }).expect(200);
      expect(porPedido.body.datos[0].stock).toBeNull();
    });
  });

  // ---------------------------------------------------------------------------
  describe('Movimientos y stock', () => {
    let variante: string;
    const stockEn = async (sucursal: string) =>
      (
        await dueno.query(`SELECT coalesce(sum(cantidad), 0)::int AS n FROM stock WHERE variante_id = $1 AND sucursal_id = $2`, [variante, sucursal])
      ).rows[0].n;

    beforeAll(async () => {
      const r = await crearProducto(adminNorte, producto(`MOV${sufijo}`, { variantes: [{ precioVenta: 100, stockInicial: 3 }] }));
      expect(r.status).toBe(201);
      variante = r.body.variantes[0].id;
    });

    it('entrada suma; salida resta y exige motivo; no se puede quedar en negativo', async () => {
      const entrada = await mover(editorSinCostos, { tipo: 'entrada', varianteId: variante, cantidad: 5, motivo: 'Compra de prueba' });
      expect(entrada.status).toBe(201);
      expect(entrada.body.movimientos[0].stock_resultante).toBe(8);
      expect(await stockEn(CENTRAL)).toBe(8);

      const sinMotivo = await mover(adminNorte, { tipo: 'salida', varianteId: variante, cantidad: 2 });
      expect(sinMotivo.status).toBe(400);
      expect(sinMotivo.body.errores[0].campo).toBe('motivo');

      const demasiado = await mover(adminNorte, { tipo: 'salida', varianteId: variante, cantidad: 9, motivo: 'Rotura' });
      expect(demasiado.status).toBe(400);
      expect(demasiado.body.message).toBe('No hay stock suficiente: en esta sucursal hay 8');

      const salida = await mover(adminNorte, { tipo: 'salida', varianteId: variante, cantidad: 2, motivo: 'Rotura' });
      expect(salida.status).toBe(201);
      expect(await stockEn(CENTRAL)).toBe(6);
    });

    it('ajuste: se indica lo contado y se guarda la diferencia', async () => {
      const r = await mover(adminNorte, { tipo: 'ajuste', varianteId: variante, cantidad: 4, motivo: 'Conteo' });
      expect(r.status).toBe(201);
      expect(r.body.movimientos[0]).toMatchObject({ tipo: 'ajuste', cantidad: -2, stock_resultante: 4 });
      const igual = await mover(adminNorte, { tipo: 'ajuste', varianteId: variante, cantidad: 4, motivo: 'Conteo' });
      expect(igual.status).toBe(400);
      expect(igual.body.message).toBe('El stock ya es 4: no hay nada que ajustar');
    });

    it('traspaso: sale de la sucursal activa y entra en el destino, con el mismo traspaso_id', async () => {
      const mismo = await mover(adminNorte, { tipo: 'traspaso', varianteId: variante, cantidad: 1, sucursalDestinoId: CENTRAL });
      expect(mismo.status).toBe(400);
      const otraOptica = await mover(adminNorte, { tipo: 'traspaso', varianteId: variante, cantidad: 1, sucursalDestinoId: SUCURSAL_SUR });
      expect(otraOptica.status).toBe(400);
      expect(otraOptica.body.message).toBe('La sucursal de destino no existe');

      const r = await mover(adminNorte, { tipo: 'traspaso', varianteId: variante, cantidad: 3, sucursalDestinoId: CAMPANA_ENERO, motivo: 'Para la campaña' });
      expect(r.status).toBe(201);
      expect(r.body.movimientos).toHaveLength(2);
      const [salida, entrada] = r.body.movimientos;
      expect(salida).toMatchObject({ tipo: 'traspaso_salida', cantidad: -3, sucursal_id: CENTRAL, stock_resultante: 1 });
      expect(entrada).toMatchObject({ tipo: 'traspaso_entrada', cantidad: 3, sucursal_id: CAMPANA_ENERO, stock_resultante: 3 });
      expect(salida.traspaso_id).toBe(entrada.traspaso_id);
      expect(await stockEn(CENTRAL)).toBe(1);
      expect(await stockEn(CAMPANA_ENERO)).toBe(3);
    });

    it('dos salidas simultáneas del último stock: solo una pasa (bloqueo de la fila de stock)', async () => {
      const [a, b] = await Promise.all([
        mover(adminNorte, { tipo: 'salida', varianteId: variante, cantidad: 1, motivo: 'Venta A' }),
        mover(adminNorte, { tipo: 'salida', varianteId: variante, cantidad: 1, motivo: 'Venta B' }),
      ]);
      expect([a.status, b.status].sort()).toEqual([201, 400]);
      expect(await stockEn(CENTRAL)).toBe(0);
    });

    it('un producto por pedido no admite movimientos; sin sucursal activa no se mueve nada', async () => {
      const r = await mover(adminNorte, { tipo: 'entrada', varianteId: VARIANTE_LENTE_CONTACTO, cantidad: 1 });
      expect(r.status).toBe(400);
      expect(r.body.message).toBe('Este producto es por pedido: no lleva stock');
      const sinSucursal = await api().post('/api/inventario/movimientos').set('Cookie', adminNorte).send({ tipo: 'entrada', varianteId: variante, cantidad: 1 });
      expect(sinSucursal.status).toBe(400);
      expect(sinSucursal.body.message).toBe('Elige una sucursal para continuar');
    });

    it('no se mueve stock en una campaña ya terminada (sucursal no vigente)', async () => {
      const r = await api()
        .post('/api/inventario/movimientos')
        .set('Cookie', adminNorte)
        .set('X-Sucursal-Id', 'a0000000-0000-4000-8000-0000000000b3') // campaña pasada: no vigente
        .send({ tipo: 'entrada', varianteId: variante, cantidad: 1 });
      expect(r.status).toBe(403);
    });

    it('el historial lista los movimientos de la variante, del más reciente al más antiguo', async () => {
      const r = await api().get('/api/inventario/movimientos').set('Cookie', vendedora).query({ varianteId: variante, tamano: 100 }).expect(200);
      expect(r.body.total).toBe(7);
      expect(r.body.datos[r.body.datos.length - 1]).toMatchObject({ tipo: 'entrada', cantidad: 3 });
      const traspasos = await api().get('/api/inventario/movimientos').set('Cookie', vendedora).query({ varianteId: variante, tipo: 'traspaso_entrada' }).expect(200);
      expect(traspasos.body.total).toBe(1);
    });

    it('la base impide escribir el stock directo y borrar movimientos (nalux_app)', async () => {
      await expect(baseDatos.enOrganizacion(NORTE, (m) => m.query('UPDATE stock SET cantidad = 99'))).rejects.toThrow(/permiso denegado|permission denied/);
      await expect(baseDatos.enOrganizacion(NORTE, (m) => m.query('DELETE FROM movimientos_stock'))).rejects.toThrow(/permiso denegado|permission denied/);
      await expect(
        baseDatos.enOrganizacion(NORTE, (m) =>
          m.query(
            `INSERT INTO movimientos_stock (organizacion_id, variante_id, sucursal_id, tipo, cantidad, usuario_id)
             VALUES ($1, $2, $3, 'salida', -1000, 'a0000000-0000-4000-8000-0000000000a1')`,
            [NORTE, VARIANTE_NT1, CENTRAL],
          ),
        ),
      ).rejects.toThrow(/ck_stock_no_negativo/);
    });
  });

  // ---------------------------------------------------------------------------
  describe('Catálogos', () => {
    it('crea valores sin repetir (sin importar mayúsculas ni tildes) y los desactiva', async () => {
      const r = await api().post('/api/inventario/valores').set('Cookie', adminNorte).send({ catalogo: 'material', nombre: `Titanio ${sufijo}` });
      expect(r.status).toBe(201);
      const repetido = await api().post('/api/inventario/valores').set('Cookie', adminNorte).send({ catalogo: 'material', nombre: `TÍTANIO ${sufijo}` });
      expect(repetido.status).toBe(409);
      // El mismo nombre en otro catálogo sí se puede.
      await api().post('/api/inventario/valores').set('Cookie', adminNorte).send({ catalogo: 'marca', nombre: `Titanio ${sufijo}` }).expect(201);
      const desactivado = await api().patch(`/api/inventario/valores/${r.body.id}/estado`).set('Cookie', adminNorte).send({ activo: false }).expect(200);
      expect(desactivado.body.activo).toBe(false);
      const usar = await crearProducto(adminNorte, producto(`TI${sufijo}`, { materialId: r.body.id }));
      expect(usar.status).toBe(400);
      expect(usar.body.message).toBe('Material: el valor está desactivado');
    });

    it('una categoría con stock no puede pasar a "por pedido"', async () => {
      const r = await api().patch(`/api/inventario/categorias/${CAT_MONTURAS}`).set('Cookie', adminNorte).send({ nombre: 'Monturas', controlaStock: false });
      expect(r.status).toBe(400);
      const nueva = await api().post('/api/inventario/categorias').set('Cookie', adminNorte).send({ nombre: `Gafas de sol ${sufijo}`, controlaStock: true });
      expect(nueva.status).toBe(201);
      const aPedido = await api().patch(`/api/inventario/categorias/${nueva.body.id}`).set('Cookie', adminNorte).send({ nombre: `Gafas de sol ${sufijo}`, controlaStock: false });
      expect(aPedido.status).toBe(200);
      expect(aPedido.body.controla_stock).toBe(false);
    });

    it('proveedores: crear, editar y listar con búsqueda sin tildes', async () => {
      const r = await api().post('/api/inventario/proveedores').set('Cookie', adminNorte).send({ nombre: `Óptica Mayorista ${sufijo}`, telefono: '2-2111111' });
      expect(r.status).toBe(201);
      await api().patch(`/api/inventario/proveedores/${r.body.id}`).set('Cookie', adminNorte).send({ nombre: `Óptica Mayorista ${sufijo}`, contacto: 'Ventas' }).expect(200);
      const lista = await api().get('/api/inventario/proveedores').set('Cookie', vendedora).query({ busqueda: `optica mayorista ${sufijo}` }).expect(200);
      expect(lista.body.total).toBe(1);
      expect(lista.body.datos[0].contacto).toBe('Ventas');
    });
  });

  // ---------------------------------------------------------------------------
  describe('Carga masiva', () => {
    const TITULOS = [
      'Código del modelo *',
      'Descripción *',
      'Categoría *',
      'Tipo de montura',
      'Material',
      'Color',
      'Talla',
      'Código interno',
      'Precio de compra (Bs)',
      'Precio de venta (Bs)',
      'Stock inicial',
    ];

    function subir(cookie: string, ruta: 'validar' | 'confirmar', archivo: Buffer, crearCatalogos = false) {
      return api()
        .post(`/api/inventario/carga/${ruta}`)
        .set('Cookie', cookie)
        .set('X-Sucursal-Id', CENTRAL)
        .field('crearCatalogos', String(crearCatalogos))
        .attach('archivo', archivo, 'carga.xlsx');
    }

    it('la plantilla trae la hoja Productos, el ejemplo, las instrucciones y los valores válidos; sin costos, sin esa columna', async () => {
      const con = await api().get('/api/inventario/carga/plantilla').set('Cookie', adminNorte).buffer(true).parse(binario).expect(200);
      const libro = await leerExcel(con.body);
      expect(libro.worksheets.map((h) => h.name)).toEqual(['Productos', 'Ejemplo', 'Instrucciones', 'Valores válidos']);
      const titulos = (libro.getWorksheet('Productos')!.getRow(1).values as string[]).filter(Boolean);
      expect(titulos).toContain('Precio de compra (Bs)');
      const valores = libro.getWorksheet('Valores válidos')!;
      const textos: string[] = [];
      valores.eachRow((f) => f.eachCell((c) => textos.push(String(c.value))));
      expect(textos).toEqual(expect.arrayContaining(['Monturas', 'Lentes de contacto (por pedido, sin stock)', 'Acetato', 'Negro']));

      const sin = await api().get('/api/inventario/carga/plantilla').set('Cookie', editorSinCostos).buffer(true).parse(binario).expect(200);
      const titulosSin = ((await leerExcel(sin.body)).getWorksheet('Productos')!.getRow(1).values as string[]).filter(Boolean);
      expect(titulosSin).not.toContain('Precio de compra (Bs)');
    });

    it('archivo válido: vista previa sin guardar, y al confirmar crea todo (con los catálogos nuevos)', async () => {
      const archivo = await excel(TITULOS, [
        [`CM-${sufijo}`, 'Montura cargada', 'Monturas', 'completa', 'ACETATO', 'Negro', '52', null, 90, 280, 2],
        [`CM-${sufijo}`, 'Montura cargada', 'monturas', 'Completa', 'Acetato', `Verde ${sufijo}`, '52', null, 90, 280, 1],
        [`ES-${sufijo}`, 'Estuche cargado', 'Accesorios', null, null, null, null, `ES-${sufijo}-1`, '5,50', 20, 10],
      ]);
      const previa = await subir(adminNorte, 'validar', archivo);
      expect(previa.status).toBe(201);
      expect(previa.body).toMatchObject({ filas: 3, productos: 2, variantes: 3, stockInicial: 13, totalErrores: 1 });
      expect(previa.body.errores[0]).toMatchObject({ fila: 3, columna: 'Color' });
      expect(previa.body.catalogosNuevos.color).toEqual([`Verde ${sufijo}`]);
      const [{ n }] = (await dueno.query('SELECT count(*)::int AS n FROM productos WHERE codigo_modelo = $1', [`CM-${sufijo}`])).rows;
      expect(n).toBe(0); // validar no guarda

      const sinCrear = await subir(adminNorte, 'confirmar', archivo);
      expect(sinCrear.status).toBe(400);
      expect(sinCrear.body.resultado.totalErrores).toBe(1);

      const ok = await subir(adminNorte, 'confirmar', archivo, true);
      expect(ok.status).toBe(201);
      expect(ok.body).toMatchObject({ filas: 3, productos: 2, variantes: 3, stockInicial: 13, totalErrores: 0 });
      const lista = await api().get('/api/inventario').set('Cookie', adminNorte).query({ busqueda: `CM-${sufijo}`, tamano: 10 }).expect(200);
      expect(lista.body.total).toBe(2);
      expect(lista.body.datos.map((d: any) => d.stock).sort()).toEqual([1, 2]);
      const estuche = await api().get('/api/inventario').set('Cookie', adminNorte).query({ busqueda: `ES-${sufijo}-1` }).expect(200);
      expect(estuche.body.datos[0]).toMatchObject({ precio_compra: 5.5, precio_venta: 20, stock: 10 });
      const [auditoria] = (
        await dueno.query(`SELECT detalle FROM auditoria WHERE entidad = 'inventario' AND accion = 'carga_masiva' ORDER BY id DESC LIMIT 1`)
      ).rows;
      expect(auditoria.detalle).toMatchObject({ filas: 3, productos: 2, variantes: 3, stock_inicial: 13, catalogos_creados: { color: [`Verde ${sufijo}`] } });
    });

    it('2.000 filas se cargan en bloque: códigos internos generados sin repetir y stock inicial aplicado (M5)', async () => {
      const filas = Array.from({ length: 2000 }, (_, i) => [`MAS-${sufijo}-${i}`, `Accesorio masivo ${i}`, 'Accesorios', null, null, null, null, null, null, 15, 1]);
      const inicioCarga = Date.now();
      const r = await subir(adminNorte, 'confirmar', await excel(TITULOS, filas));
      expect(r.status).toBe(201);
      expect(r.body).toMatchObject({ filas: 2000, productos: 2000, variantes: 2000, stockInicial: 2000, totalErrores: 0 });
      expect(Date.now() - inicioCarga).toBeLessThan(30_000);
      const [resumen] = (
        await dueno.query(
          `SELECT count(*)::int AS variantes, count(DISTINCT v.codigo_interno)::int AS codigos, sum(s.cantidad)::int AS stock,
                  bool_and(v.codigo_interno LIKE 'NT-%') AS con_prefijo
             FROM productos p JOIN variantes v ON v.producto_id = p.id
             LEFT JOIN stock s ON s.variante_id = v.id AND s.sucursal_id = $2
            WHERE p.codigo_modelo LIKE $1`,
          [`MAS-${sufijo}-%`, CENTRAL],
        )
      ).rows;
      expect(resumen).toEqual({ variantes: 2000, codigos: 2000, stock: 2000, con_prefijo: true });
      const movimientos = (
        await dueno.query(
          `SELECT count(*)::int AS n FROM movimientos_stock m JOIN variantes v ON v.id = m.variante_id JOIN productos p ON p.id = v.producto_id
            WHERE p.codigo_modelo LIKE $1 AND m.tipo = 'entrada' AND m.motivo LIKE 'Carga masiva (fila %)'`,
          [`MAS-${sufijo}-%`],
        )
      ).rows[0].n;
      expect(movimientos).toBe(2000);
    }, 60_000);

    it('archivo con errores: lista fila, columna y motivo, y no guarda NADA (todo o nada)', async () => {
      const antes = (await dueno.query('SELECT count(*)::int AS n FROM productos')).rows[0].n;
      const archivo = await excel(TITULOS, [
        [`OK-${sufijo}`, 'Fila correcta', 'Monturas', null, null, 'Negro', '52', null, 10, 20, 1],
        [`MAL-${sufijo}`, null, 'Monturas', null, null, null, null, null, 'diez', 20, 1],
        ['DEMO-100', 'Ya existe', 'Monturas', null, null, null, null, null, null, null, null],
        [`DUP-${sufijo}`, 'Duplicada', 'Monturas', null, null, 'Negro', '52', null, null, null, null],
        [`DUP-${sufijo}`, 'Duplicada', 'Monturas', null, null, 'Negro', '52', null, null, null, null],
        [`LC-${sufijo}`, 'Por pedido con stock', 'Lentes de contacto', null, null, null, null, null, null, null, 3],
        [`CI-${sufijo}`, 'Código usado', 'Monturas', null, null, null, null, 'NT-000001', null, null, null],
      ]);
      const r = await subir(adminNorte, 'confirmar', archivo, true);
      expect(r.status).toBe(400);
      expect(r.body.message).toBe('El archivo tiene errores: corrígelos y vuelve a subirlo. No se guardó nada.');
      const errores = r.body.resultado.errores.map((e: any) => `${e.fila}|${e.columna}|${e.mensaje}`);
      expect(errores).toEqual(
        expect.arrayContaining([
          '3|Descripción|Es obligatoria',
          '3|Precio de compra (Bs)|"diez" no es un número válido (sin signos ni letras)',
          '4|Código del modelo|El modelo DEMO-100 ya existe: la carga solo crea productos nuevos',
          '6|Color|Repite el color y la talla de la fila 5',
          '7|Stock inicial|La categoría "Lentes de contacto" es por pedido: no lleva stock',
          '8|Código interno|El código NT-000001 ya está en uso',
        ]),
      );
      expect((await dueno.query('SELECT count(*)::int AS n FROM productos')).rows[0].n).toBe(antes);
    });

    it('sin ver costos, una columna de precio de compra con datos es un error; un archivo que no es Excel también', async () => {
      const archivo = await excel(TITULOS, [[`NC-${sufijo}`, 'Sin costos', 'Monturas', null, null, null, null, null, 10, 20, null]]);
      const r = await subir(editorSinCostos, 'validar', archivo);
      expect(r.status).toBe(201);
      expect(r.body.errores[0]).toMatchObject({ fila: 1, columna: 'Precio de compra (Bs)' });
      const texto = await subir(adminNorte, 'validar', Buffer.from('codigo;descripcion\nA;B'));
      expect(texto.status).toBe(400);
      expect(texto.body.message).toBe('El archivo debe ser un Excel .xlsx (usa la plantilla descargada)');
      const sinColumnas = await subir(adminNorte, 'validar', await excel(['Código del modelo'], [['A']]));
      expect(sinColumnas.status).toBe(400);
      expect(sinColumnas.body.message).toMatch(/^Faltan columnas obligatorias: Descripción, Categoría/);
    });
  });

  // ---------------------------------------------------------------------------
  describe('Aislamiento Norte/Sur', () => {
    it('Sur solo ve su inventario: listado, conteo, búsqueda, catálogos y exportación', async () => {
      const lista = await api().get('/api/inventario').set('Cookie', adminSur).query({ estado: 'todos', tamano: 100 }).expect(200);
      expect(lista.body.total).toBe(1);
      expect(lista.body.datos[0].codigo_interno).toBe('SR-000001');
      const busqueda = await api().get('/api/inventario').set('Cookie', adminSur).query({ busqueda: 'NT-0000' }).expect(200);
      expect(busqueda.body.total).toBe(0);
      const opciones = await api().get('/api/inventario/opciones').set('Cookie', adminSur).expect(200);
      expect(opciones.body.categorias.map((c: any) => c.nombre)).toEqual(['Monturas']);
      expect(opciones.body.valores.color.map((c: any) => c.nombre)).toEqual(['Negro']);
      expect(opciones.body.sucursales.map((x: any) => x.id)).toEqual([SUCURSAL_SUR]);
      const movimientos = await api().get('/api/inventario/movimientos').set('Cookie', adminSur).query({ tamano: 100 }).expect(200);
      expect(movimientos.body.total).toBe(1);
      const exportado = await api().get('/api/inventario/exportar').set('Cookie', adminSur).query({ formato: 'xlsx' }).buffer(true).parse(binario).expect(200);
      const textos: string[] = [];
      (await leerExcel(exportado.body)).worksheets[0].eachRow((f) => f.eachCell((c) => textos.push(String(c.value))));
      expect(textos.join(' ')).not.toMatch(/NT-0000|DEMO-100/);
    });

    it('Sur no puede leer, editar ni mover productos de Norte (404 / 400), ni sus catálogos', async () => {
      await api().get(`/api/inventario/productos/${PRODUCTO_DEMO_100}`).set('Cookie', adminSur).expect(404);
      await api().get('/api/inventario/codigo/NT-000001').set('Cookie', adminSur).expect(404);
      const editar = await api()
        .patch(`/api/inventario/productos/${PRODUCTO_DEMO_100}`)
        .set('Cookie', adminSur)
        .send({ codigoModelo: 'X', descripcion: 'X', categoriaId: CAT_MONTURAS, variantes: [{ id: VARIANTE_NT1 }] });
      expect(editar.status).toBe(404);
      await api().patch(`/api/inventario/productos/${PRODUCTO_DEMO_100}/estado`).set('Cookie', adminSur).send({ activo: false }).expect(404);
      const mover = await api()
        .post('/api/inventario/movimientos')
        .set('Cookie', adminSur)
        .set('X-Sucursal-Id', SUCURSAL_SUR)
        .send({ tipo: 'salida', varianteId: VARIANTE_NT1, cantidad: 1, motivo: 'Intento' });
      expect(mover.status).toBe(400);
      expect(mover.body.message).toBe('El producto no existe');
      await api().patch(`/api/inventario/categorias/${CAT_MONTURAS}`).set('Cookie', adminSur).send({ nombre: 'Hackeada', controlaStock: true }).expect(404);
      await api().patch(`/api/inventario/valores/${COLOR_NEGRO}/estado`).set('Cookie', adminSur).send({ activo: false }).expect(404);
      // Sur no puede usar catálogos de Norte en sus productos.
      const crear = await crearProducto(adminSur, producto(`SUR-${sufijo}`), SUCURSAL_SUR);
      expect(crear.status).toBe(400);
      expect(crear.body.message).toBe('La categoría no existe');
      // Nada de Norte cambió.
      const [fila] = (await dueno.query('SELECT activo, descripcion FROM productos WHERE id = $1', [PRODUCTO_DEMO_100])).rows;
      expect(fila).toEqual({ activo: true, descripcion: 'Montura demo clásica' });
    });

    it('sin contexto de organización la base no devuelve inventario', async () => {
      const filas = await baseDatos.enOrganizacion(SUR, (m) =>
        m.query(`SELECT count(*)::int AS n FROM variantes WHERE organizacion_id = $1`, [NORTE]),
      );
      expect(filas[0].n).toBe(0);
    });
  });
});
