/**
 * H10 · Inicio y reportes: los totales cuadran con ventas y caja (E1), el rendimiento se atribuye
 * al vendedor (E5) sin comisiones, los menos vendidos incluyen productos sin ventas (E3), la
 * categoría de monturas se configura (E2), el inicio muestra la sucursal activa (E4) y cada
 * tarjeta exige su permiso; permisos, validación, exportación y aislamiento Norte/Sur.
 * Corre en la base de pruebas (nalux_test). Lo que crea se borra al final con el usuario dueño.
 */
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { Client } from 'pg';
import request = require('supertest');
import { AppModule } from '../src/app.module';
import { COOKIE_SESION } from '../src/auth/sesion';
import { configurarApp } from '../src/configurar-app';
import { conexionDueno } from './utilidades';

const NORTE = 'a0000000-0000-4000-8000-000000000001';
const SUR = 'b0000000-0000-4000-8000-000000000001';
const CENTRAL = 'a0000000-0000-4000-8000-0000000000b1';
const CAMPANA = 'a0000000-0000-4000-8000-0000000000b2';
const SUCURSAL_SUR = 'b0000000-0000-4000-8000-0000000000b1';
const EFECTIVO = 'a0000000-0000-4000-8000-000000000401';
const MONTURA = 'a0000000-0000-4000-8000-000000000101';
const MODELO_MONTURA = 'a0000000-0000-4000-8000-000000000f01';
const CATEGORIA_MONTURAS = 'a0000000-0000-4000-8000-000000000c01';
const CATEGORIA_SUR = 'b0000000-0000-4000-8000-000000000c01';
const VENDEDORA = 'a0000000-0000-4000-8000-0000000000a2';
const CONTRASENA = 'Demo-2026!';
const IP = '203.0.113.97';

const sufijo = String(Date.now()).slice(-6);

type Totales = { ventas: number; total: number; ticketPromedio: number; anuladas: number; montoAnulado: number; cobrado: number };
type FilaUsuario = { id: string; ventas: number; total: number; anuladas: number; monto_anulado: number; cobrado: number };

describe('H10 · Inicio y reportes', () => {
  let app: NestExpressApplication;
  let dueno: Client;
  let inicio: Date;
  let hoy: string;
  const api = () => request(app.getHttpServer());
  const usuariosCreados: string[] = [];

  let adminNorte: string;
  let vendedora: string;
  let clinico: string;
  let adminSur: string;
  /** reportes.ver solo en la campaña, sin costos. */
  let reportesCampana: string;

  let antesVentas: Totales;
  let antesVendedora: FilaUsuario | undefined;
  let ventaAnulada: string;

  async function ingresar(identificador: string, contrasena = CONTRASENA): Promise<string> {
    const r = await api().post('/api/auth/ingresar').set('X-Forwarded-For', IP).send({ identificador, contrasena });
    expect(r.status).toBe(200);
    return ([] as string[])
      .concat(r.headers['set-cookie'] ?? [])
      .find((c) => c.startsWith(`${COOKIE_SESION}=`))!
      .split(';')[0];
  }

  const reporte = (cookie: string, nombre: string, consulta: Record<string, string> = {}) => api().get(`/api/reportes/${nombre}`).query(consulta).set('Cookie', cookie);
  const vender = (cookie: string, cuerpo: object, sucursal = CENTRAL) => api().post('/api/ventas').set('Cookie', cookie).set('X-Sucursal-Id', sucursal).send(cuerpo);

  /** Lo que dice la base (con el usuario dueño), para comparar con los reportes. */
  async function enBase(sucursal: string) {
    const r = await dueno.query(
      `SELECT (SELECT coalesce(sum(total), 0)::float8 FROM ventas
                WHERE sucursal_id = $1 AND estado = 'vigente' AND (creado_en AT TIME ZONE 'America/La_Paz')::date = $2::date) AS ventas,
              (SELECT coalesce(sum(CASE WHEN tipo = 'ingreso' THEN monto ELSE -monto END), 0)::float8 FROM movimientos_caja
                WHERE sucursal_id = $1 AND origen <> 'egreso_manual' AND (creado_en AT TIME ZONE 'America/La_Paz')::date = $2::date) AS caja`,
      [sucursal, hoy],
    );
    return r.rows[0] as { ventas: number; caja: number };
  }

  beforeAll(async () => {
    dueno = await conexionDueno();
    await dueno.query(`DELETE FROM intentos_ingreso WHERE ip <<= '203.0.113.0/24'::inet`);
    const ahora = await dueno.query(`SELECT now() AS ahora, (now() AT TIME ZONE 'America/La_Paz')::date::text AS hoy`);
    inicio = ahora.rows[0].ahora;
    hoy = ahora.rows[0].hoy;

    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarApp(app);
    await app.init();
    [adminNorte, vendedora, clinico, adminSur] = await Promise.all([
      ingresar('admin.norte'),
      ingresar('vendedora.norte'),
      ingresar('clinico.norte'),
      ingresar('admin.sur'),
    ]);
    const r = await api()
      .post('/api/usuarios')
      .set('Cookie', adminNorte)
      .send({
        nombreCompleto: 'Usuario reportes de prueba',
        correo: `reportes${sufijo}@demo-norte.test`,
        nombreUsuario: `reportes${sufijo}.norte`,
        contrasena: 'Clave-inicial-1',
        esAdministradorGeneral: false,
        rolPlantillaId: null,
        permisos: ['reportes.ver'],
        sucursales: [CAMPANA],
      });
    expect(r.status).toBe(201);
    usuariosCreados.push(r.body.id);
    reportesCampana = await ingresar(`reportes${sufijo}.norte`, 'Clave-inicial-1');
  });

  afterAll(async () => {
    try {
      await limpiar();
    } finally {
      await dueno.end();
      await app.close();
    }
  });

  async function limpiar() {
    await dueno.query('BEGIN');
    try {
      const ventas = (await dueno.query('SELECT id FROM ventas WHERE creado_en >= $1', [inicio])).rows.map((r) => r.id);
      const netos = await dueno.query(
        `SELECT variante_id, sucursal_id, sum(cantidad)::int AS neto FROM movimientos_stock WHERE venta_id = ANY($1::uuid[]) GROUP BY 1, 2`,
        [ventas],
      );
      for (const n of netos.rows) {
        await dueno.query('UPDATE stock SET cantidad = cantidad - $3 WHERE variante_id = $1 AND sucursal_id = $2', [n.variante_id, n.sucursal_id, n.neto]);
      }
      await dueno.query('DELETE FROM movimientos_stock WHERE venta_id = ANY($1::uuid[])', [ventas]);
      await dueno.query('DELETE FROM movimientos_caja WHERE venta_id = ANY($1::uuid[])', [ventas]);
      await dueno.query('DELETE FROM pagos WHERE venta_id = ANY($1::uuid[]) AND pago_revertido_id IS NOT NULL', [ventas]);
      await dueno.query('DELETE FROM pagos WHERE venta_id = ANY($1::uuid[])', [ventas]);
      await dueno.query('DELETE FROM venta_lineas WHERE venta_id = ANY($1::uuid[])', [ventas]);
      await dueno.query('DELETE FROM ventas WHERE id = ANY($1::uuid[])', [ventas]);
      await dueno.query(`UPDATE contadores SET valor = 1 WHERE organizacion_id = $1 AND clave = 'nro_venta'`, [NORTE]);
      // La configuración de reportes vuelve a la de la semilla.
      await dueno.query(
        `UPDATE organizaciones SET configuracion = configuracion || jsonb_build_object('reportes', jsonb_build_object('categoria_monturas_id', $2::text)) WHERE id = $1`,
        [NORTE, CATEGORIA_MONTURAS],
      );
      await dueno.query(`UPDATE organizaciones SET configuracion = configuracion - 'reportes' WHERE id = $1`, [SUR]);
      await dueno.query(`DELETE FROM auditoria WHERE creado_en >= $1 AND entidad IN ('venta', 'reporte', 'organizacion')`, [inicio]);
      if (usuariosCreados.length) {
        await dueno.query(`DELETE FROM auditoria WHERE usuario_id = ANY($1::uuid[]) OR (entidad = 'usuario' AND entidad_id = ANY($1::uuid[]))`, [usuariosCreados]);
        await dueno.query(`DELETE FROM sesiones WHERE usuario_id = ANY($1::uuid[])`, [usuariosCreados]);
        await dueno.query(`DELETE FROM intentos_ingreso WHERE clave = ANY($1::text[])`, [usuariosCreados.map((u) => `u:${u}`)]);
        await dueno.query(`DELETE FROM usuario_sucursales WHERE usuario_id = ANY($1::uuid[])`, [usuariosCreados]);
        await dueno.query(`DELETE FROM usuario_permisos WHERE usuario_id = ANY($1::uuid[])`, [usuariosCreados]);
        await dueno.query(`DELETE FROM usuarios WHERE id = ANY($1::uuid[])`, [usuariosCreados]);
      }
      await dueno.query('COMMIT');
    } catch (e) {
      await dueno.query('ROLLBACK');
      throw e;
    }
  }

  // ---------------------------------------------------------------------------
  // Los totales cuadran con ventas y caja
  // ---------------------------------------------------------------------------

  describe('ventas, cobrado y rendimiento', () => {
    it('foto inicial del día en Central', async () => {
      const r = await reporte(adminNorte, 'ventas', { desde: hoy, hasta: hoy, sucursalId: CENTRAL });
      expect(r.status).toBe(200);
      antesVentas = r.body.totales;
      const u = await reporte(adminNorte, 'usuarios', { desde: hoy, hasta: hoy, sucursalId: CENTRAL });
      antesVendedora = u.body.filas.find((f: FilaUsuario) => f.id === VENDEDORA);
    });

    it('tres ventas (una anulada) se reflejan exactamente: ventas, anuladas y cobrado (E1)', async () => {
      // A: montura 350 + servicio 50, anticipo 100. B: servicio 80 pagado. C: servicio 30 pagado y anulado.
      const a = await vender(vendedora, {
        lineas: [
          { tipo: 'producto', varianteId: MONTURA, cantidad: 1 },
          { tipo: 'servicio', descripcion: 'Ajuste (reporte)', cantidad: 1, precio: '50' },
        ],
        pagos: [{ medioPagoId: EFECTIVO, monto: '100' }],
      });
      expect(a.status).toBe(201);
      const b = await vender(vendedora, { lineas: [{ tipo: 'servicio', descripcion: 'Limpieza (reporte)', cantidad: 1, precio: '80' }], pagos: [{ medioPagoId: EFECTIVO, monto: '80' }] });
      expect(b.status).toBe(201);
      const c = await vender(vendedora, { lineas: [{ tipo: 'servicio', descripcion: 'Anulada (reporte)', cantidad: 1, precio: '30' }], pagos: [{ medioPagoId: EFECTIVO, monto: '30' }] });
      expect(c.status).toBe(201);
      ventaAnulada = c.body.id;
      await api().post(`/api/ventas/${ventaAnulada}/anular`).set('Cookie', adminNorte).send({ motivo: 'Prueba de reportes' }).expect(201);

      const r = await reporte(adminNorte, 'ventas', { desde: hoy, hasta: hoy, sucursalId: CENTRAL });
      const t: Totales = r.body.totales;
      expect(t.ventas - antesVentas.ventas).toBe(2);
      expect(Math.round((t.total - antesVentas.total) * 100) / 100).toBe(480);
      expect(t.anuladas - antesVentas.anuladas).toBe(1);
      expect(Math.round((t.montoAnulado - antesVentas.montoAnulado) * 100) / 100).toBe(30);
      expect(Math.round((t.cobrado - antesVentas.cobrado) * 100) / 100).toBe(180);
    });

    it('cuadra con la base: total = ventas vigentes del día y cobrado = caja de los pagos', async () => {
      const r = await reporte(adminNorte, 'ventas', { desde: hoy, hasta: hoy, sucursalId: CENTRAL });
      const base = await enBase(CENTRAL);
      expect(r.body.totales.total).toBe(base.ventas);
      expect(r.body.totales.cobrado).toBe(base.caja);
      // Y con la caja de la sucursal por la API (solo pagos: hoy no hay egresos manuales).
      const caja = await api().get('/api/caja/resumen').query({ alcance: 'sucursal', sucursalId: CENTRAL, desde: hoy, hasta: hoy }).set('Cookie', adminNorte);
      expect(caja.body.general.neto).toBe(base.caja);
      // El pico es el único día del rango.
      expect(r.body.pico).toEqual({ periodo: hoy, total: r.body.totales.total });
    });

    it('agrupación por mes y año con periodos sin ventas en cero', async () => {
      const anio = hoy.slice(0, 4);
      const r = await reporte(adminNorte, 'ventas', { desde: `${anio}-01-01`, hasta: hoy, agrupacion: 'mes' });
      expect(r.status).toBe(200);
      expect(r.body.filas).toHaveLength(Number(hoy.slice(5, 7)));
      expect(r.body.filas[0]).toMatchObject({ periodo: `${anio}-01-01`, ventas: 0, total: 0 });
      const porAnio = await reporte(adminNorte, 'ventas', { desde: `${anio}-01-01`, hasta: hoy, agrupacion: 'anio' });
      expect(porAnio.body.filas).toHaveLength(1);
      expect(porAnio.body.totales.total).toBe(r.body.totales.total);
    });

    it('rendimiento por usuario: al vendedor (E5), sin comisiones', async () => {
      const r = await reporte(adminNorte, 'usuarios', { desde: hoy, hasta: hoy, sucursalId: CENTRAL });
      expect(r.status).toBe(200);
      const v: FilaUsuario = r.body.filas.find((f: FilaUsuario) => f.id === VENDEDORA);
      expect(v.ventas - (antesVendedora?.ventas ?? 0)).toBe(2);
      expect(Math.round((v.total - (antesVendedora?.total ?? 0)) * 100) / 100).toBe(480);
      expect(v.anuladas - (antesVendedora?.anuladas ?? 0)).toBe(1);
      // El reverso lo registró la administradora, pero el cobrado neto de la venta anulada es 0 para la vendedora.
      expect(Math.round((v.cobrado - (antesVendedora?.cobrado ?? 0)) * 100) / 100).toBe(180);
      expect(Object.keys(v).some((k) => k.includes('comision'))).toBe(false);
      // La suma por usuario es el total del reporte de ventas.
      const ventas = await reporte(adminNorte, 'ventas', { desde: hoy, hasta: hoy, sucursalId: CENTRAL });
      expect(r.body.totales.total).toBe(ventas.body.totales.total);
      expect(r.body.totales.cobrado).toBe(ventas.body.totales.cobrado);
      // Filtro por usuario.
      const solo = await reporte(adminNorte, 'usuarios', { desde: hoy, hasta: hoy, usuarioId: VENDEDORA });
      expect(solo.body.filas.map((f: FilaUsuario) => f.id)).toEqual([VENDEDORA]);
    });
  });

  // ---------------------------------------------------------------------------
  // Productos y monturas
  // ---------------------------------------------------------------------------

  describe('productos más y menos vendidos y monturas (R4)', () => {
    it('la suma por tipo de línea es el total de ventas; más vendidos y menos vendidos con ceros (E3)', async () => {
      const r = await reporte(adminNorte, 'productos', { desde: hoy, hasta: hoy, sucursalId: CENTRAL });
      expect(r.status).toBe(200);
      const ventas = await reporte(adminNorte, 'ventas', { desde: hoy, hasta: hoy, sucursalId: CENTRAL });
      expect(r.body.total).toBe(ventas.body.totales.total);
      expect(r.body.masVendidos.find((p: { id: string }) => p.id === MODELO_MONTURA).unidades).toBeGreaterThanOrEqual(1);
      expect(r.body.menosVendidos[0].unidades).toBe(0);
      // De menos a más vendidos (con pocos productos, la lista los incluye a todos).
      const unidades = r.body.menosVendidos.map((p: { unidades: number }) => p.unidades);
      expect(unidades).toEqual([...unidades].sort((x, y) => x - y));
      // La venta anulada no cuenta.
      const servicio = r.body.porTipo.find((t: { tipo: string }) => t.tipo === 'servicio');
      expect(servicio.monto).toBeGreaterThanOrEqual(130);
      // Filtro por categoría.
      const otra = await reporte(adminNorte, 'productos', { desde: hoy, hasta: hoy, categoriaId: CATEGORIA_MONTURAS });
      expect(otra.body.masVendidos.every((p: { categoria: string }) => p.categoria === 'Monturas')).toBe(true);
    });

    it('la categoría de monturas se elige en Configuración (E2): solo una categoría de la óptica', async () => {
      const r = await reporte(adminNorte, 'productos', { desde: hoy, hasta: hoy, sucursalId: CENTRAL });
      expect(r.body.monturas).toMatchObject({ categoria: 'Monturas' });
      expect(r.body.monturas.unidades).toBeGreaterThanOrEqual(1);

      const datos = await api().get('/api/organizacion').set('Cookie', adminNorte).expect(200);
      const base = { nombre: datos.body.nombre, sufijoUsuarios: datos.body.sufijoUsuarios, contacto: datos.body.contacto };
      const ajena = await api().patch('/api/organizacion').set('Cookie', adminNorte).send({ ...base, reportes: { categoriaMonturasId: CATEGORIA_SUR } });
      expect(ajena.status).toBe(400);
      const sin = await api().patch('/api/organizacion').set('Cookie', adminNorte).send({ ...base, reportes: { categoriaMonturasId: null } });
      expect(sin.status).toBe(200);
      expect(sin.body.reportes).toEqual({ categoriaMonturasId: null });
      expect((await reporte(adminNorte, 'productos', { desde: hoy, hasta: hoy })).body.monturas).toBeNull();
      const inicioSin = await api().get('/api/inicio').set('Cookie', adminNorte).set('X-Sucursal-Id', CENTRAL);
      expect(inicioSin.body.monturas).toBeNull();
      const con = await api().patch('/api/organizacion').set('Cookie', adminNorte).send({ ...base, reportes: { categoriaMonturasId: CATEGORIA_MONTURAS } });
      expect(con.body.reportes).toEqual({ categoriaMonturasId: CATEGORIA_MONTURAS });
      const categorias = await api().get('/api/organizacion/categorias').set('Cookie', adminNorte).expect(200);
      expect(categorias.body.map((c: { id: string }) => c.id)).toContain(CATEGORIA_MONTURAS);
    });
  });

  // ---------------------------------------------------------------------------
  // Pacientes y stock valorizado
  // ---------------------------------------------------------------------------

  describe('pacientes nuevos y stock valorizado', () => {
    it('pacientes nuevos por periodo cuadran con la base', async () => {
      const anio = hoy.slice(0, 4);
      const r = await reporte(adminNorte, 'pacientes', { desde: `${anio}-01-01`, hasta: hoy, agrupacion: 'mes' });
      expect(r.status).toBe(200);
      const base = await dueno.query(
        `SELECT count(*)::int AS n FROM pacientes WHERE organizacion_id = $1 AND (creado_en AT TIME ZONE 'America/La_Paz')::date BETWEEN $2::date AND $3::date`,
        [NORTE, `${anio}-01-01`, hoy],
      );
      expect(r.body.total).toBe(base.rows[0].n);
      expect(r.body.porTipo.reduce((s: number, t: { pacientes: number }) => s + t.pacientes, 0)).toBe(r.body.total);
      expect(r.body.porSucursal.reduce((s: number, t: { pacientes: number }) => s + t.pacientes, 0)).toBe(r.body.total);
    });

    it('stock valorizado = stock × precio de compra, solo con inventario.ver_costos', async () => {
      const r = await reporte(adminNorte, 'stock-valorizado');
      expect(r.status).toBe(200);
      const base = await dueno.query(
        `SELECT coalesce(sum(s.cantidad * v.precio_compra), 0)::float8 AS costo, coalesce(sum(s.cantidad), 0)::int AS unidades
           FROM stock s JOIN variantes v ON v.id = s.variante_id WHERE s.organizacion_id = $1 AND s.cantidad > 0`,
        [NORTE],
      );
      expect(r.body.totales.valorCosto).toBe(base.rows[0].costo);
      expect(r.body.totales.unidades).toBe(base.rows[0].unidades);
      expect((await reporte(reportesCampana, 'stock-valorizado')).status).toBe(403);
    });
  });

  // ---------------------------------------------------------------------------
  // Inicio en tiempo real
  // ---------------------------------------------------------------------------

  describe('inicio (R5, E4)', () => {
    it('la sucursal activa, con cada tarjeta según los permisos', async () => {
      const v = await api().get('/api/inicio').set('Cookie', vendedora).set('X-Sucursal-Id', CENTRAL);
      expect(v.status).toBe(200);
      expect(v.body.sucursal.id).toBe(CENTRAL);
      const base = await enBase(CENTRAL);
      expect(v.body.ventas.hoy.total).toBe(base.ventas);
      // La vendedora solo tiene caja.ver_propia: su cobrado del día (180 de estas pruebas).
      expect(v.body.cobrado.alcance).toBe('propia');
      const propia = await dueno.query(
        `SELECT coalesce(sum(CASE WHEN tipo = 'ingreso' THEN monto ELSE -monto END), 0)::float8 AS n FROM movimientos_caja
          WHERE sucursal_id = $1 AND usuario_id = $2 AND origen <> 'egreso_manual' AND (creado_en AT TIME ZONE 'America/La_Paz')::date = $3::date`,
        [CENTRAL, VENDEDORA, hoy],
      );
      expect(v.body.cobrado.hoy).toBe(propia.rows[0].n);
      expect(v.body.ordenes).toEqual(expect.objectContaining({ pendientes: expect.any(Number), atrasadas: expect.any(Number) }));
      expect(v.body.pacientes).toEqual(expect.objectContaining({ hoy: expect.any(Number), mes: expect.any(Number) }));
      expect(v.body.monturas.hoy).toBeGreaterThanOrEqual(1);

      const a = await api().get('/api/inicio').set('Cookie', adminNorte).set('X-Sucursal-Id', CENTRAL);
      expect(a.body.cobrado).toEqual({ alcance: 'sucursal', hoy: base.caja, mes: expect.any(Number) });

      // El clínico no ve ventas ni caja; sí pacientes.
      const c = await api().get('/api/inicio').set('Cookie', clinico).set('X-Sucursal-Id', CENTRAL);
      expect(c.body).toMatchObject({ ventas: null, cobrado: null, ordenes: null, monturas: null });
      expect(c.body.pacientes).not.toBeNull();

      // Otra sucursal activa, otros números.
      const campana = await api().get('/api/inicio').set('Cookie', adminNorte).set('X-Sucursal-Id', CAMPANA);
      expect(campana.body.sucursal.id).toBe(CAMPANA);
      expect(campana.body.ventas.hoy.total).toBe((await enBase(CAMPANA)).ventas);
    });

    it('sin sucursal activa no hay tarjetas', async () => {
      const r = await api().get('/api/inicio').set('Cookie', adminNorte);
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ sucursal: null, ventas: null, cobrado: null });
    });
  });

  // ---------------------------------------------------------------------------
  // Permisos, validación y exportación
  // ---------------------------------------------------------------------------

  describe('permisos, validación y exportación', () => {
    it('sin reportes.ver → 403', async () => {
      for (const nombre of ['ventas', 'usuarios', 'productos', 'pacientes', 'opciones']) {
        expect((await reporte(vendedora, nombre)).status).toBe(403);
      }
      expect((await api().get('/api/reportes/ventas/exportar').query({ formato: 'xlsx' }).set('Cookie', vendedora)).status).toBe(403);
    });

    it('quien no es administrador general ve solo sus sucursales', async () => {
      const r = await reporte(reportesCampana, 'ventas', { desde: hoy, hasta: hoy, sucursalId: CENTRAL });
      expect(r.status).toBe(200);
      expect(r.body.totales).toMatchObject({ ventas: 0, total: 0, cobrado: 0 });
      const opciones = await reporte(reportesCampana, 'opciones');
      expect(opciones.body.sucursales.map((s: { id: string }) => s.id)).toEqual([CAMPANA]);
      expect(opciones.body.verCostos).toBe(false);
      const usuarios = await reporte(reportesCampana, 'usuarios', { desde: hoy, hasta: hoy });
      expect(usuarios.body.filas.some((f: FilaUsuario) => f.id === VENDEDORA)).toBe(false);
    });

    it('validación de fechas y agrupación', async () => {
      const r = await reporte(adminNorte, 'ventas', { desde: '2026-12-31', hasta: '2026-01-01' });
      expect(r.status).toBe(400);
      expect(r.body.errores[0].campo).toBe('desde');
      expect((await reporte(adminNorte, 'ventas', { desde: '2026-13-01' })).status).toBe(400);
      expect((await reporte(adminNorte, 'ventas', { desde: '01/12/2026' })).status).toBe(400);
      expect((await reporte(adminNorte, 'ventas', { agrupacion: 'semana' })).status).toBe(400);
      expect((await reporte(adminNorte, 'ventas', { desde: '2000-01-01', hasta: '2026-01-01' })).status).toBe(400);
      expect((await reporte(adminNorte, 'ventas', { sucursalId: 'x' })).status).toBe(400);
    });

    it('exporta cada reporte a Excel y PDF, queda en auditoría; un reporte desconocido → 404', async () => {
      for (const nombre of ['ventas', 'usuarios', 'productos', 'pacientes', 'stock-valorizado']) {
        for (const formato of ['xlsx', 'pdf']) {
          const r = await api().get(`/api/reportes/${nombre}/exportar`).query({ formato, desde: hoy, hasta: hoy }).set('Cookie', adminNorte).buffer(true);
          expect(r.status).toBe(200);
          expect(r.headers['content-type']).toContain(formato === 'xlsx' ? 'spreadsheetml' : 'application/pdf');
        }
      }
      const a = await dueno.query(`SELECT detalle FROM auditoria WHERE entidad = 'reporte' AND accion = 'exportar' AND creado_en >= $1`, [inicio]);
      expect(a.rows).toHaveLength(10);
      expect(a.rows[0].detalle).toMatchObject({ reporte: 'ventas', formato: 'xlsx' });
      expect((await api().get('/api/reportes/comisiones/exportar').query({ formato: 'pdf' }).set('Cookie', adminNorte)).status).toBe(404);
      expect((await api().get('/api/reportes/stock-valorizado/exportar').query({ formato: 'pdf' }).set('Cookie', reportesCampana)).status).toBe(403);
    });
  });

  // ---------------------------------------------------------------------------
  // Aislamiento
  // ---------------------------------------------------------------------------

  describe('aislamiento Norte/Sur', () => {
    it('Sur no ve ni cuenta datos de Norte en reportes ni en el inicio', async () => {
      const ventas = await reporte(adminSur, 'ventas', { desde: hoy, hasta: hoy, sucursalId: CENTRAL });
      expect(ventas.body.totales).toMatchObject({ ventas: 0, total: 0, cobrado: 0, anuladas: 0 });
      const usuarios = await reporte(adminSur, 'usuarios', { desde: hoy, hasta: hoy });
      expect(usuarios.body.filas.some((f: FilaUsuario) => f.id === VENDEDORA)).toBe(false);
      const productos = await reporte(adminSur, 'productos', { desde: hoy, hasta: hoy });
      expect(productos.body.menosVendidos.some((p: { id: string }) => p.id === MODELO_MONTURA)).toBe(false);
      expect(productos.body.monturas).toBeNull();
      const stock = await reporte(adminSur, 'stock-valorizado');
      expect(stock.body.filas.every((f: { sucursal_id: string }) => f.sucursal_id === SUCURSAL_SUR)).toBe(true);
      const pacientes = await reporte(adminSur, 'pacientes', { sucursalId: CENTRAL });
      expect(pacientes.body.total).toBe(0);
      const opciones = await reporte(adminSur, 'opciones');
      expect(opciones.body.sucursales.map((s: { id: string }) => s.id)).toEqual([SUCURSAL_SUR]);
      expect(opciones.body.usuarios.some((u: { id: string }) => u.id === VENDEDORA)).toBe(false);
      // Sur no puede elegir una categoría de Norte para sus monturas.
      const datos = await api().get('/api/organizacion').set('Cookie', adminSur).expect(200);
      const r = await api()
        .patch('/api/organizacion')
        .set('Cookie', adminSur)
        .send({ nombre: datos.body.nombre, sufijoUsuarios: datos.body.sufijoUsuarios, contacto: datos.body.contacto, reportes: { categoriaMonturasId: CATEGORIA_MONTURAS } });
      expect(r.status).toBe(400);
      // Inicio de Sur con una sucursal de Norte → 403 (no es suya).
      expect((await api().get('/api/inicio').set('Cookie', adminSur).set('X-Sucursal-Id', CENTRAL)).status).toBe(403);
      const propio = await api().get('/api/inicio').set('Cookie', adminSur).set('X-Sucursal-Id', SUCURSAL_SUR);
      expect(propio.body.sucursal.id).toBe(SUCURSAL_SUR);
      expect(propio.body.monturas).toBeNull();
    });
  });
});
