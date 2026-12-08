/**
 * H9 · Caja: cada pago genera su ingreso y cada reversión (anular la venta) su egreso, en la
 * misma transacción (los ingresos cuadran con los pagos); "Mi caja" solo muestra lo propio;
 * "Caja de la sucursal" solo las sucursales del usuario; totales por medio, usuario y sucursal;
 * egresos manuales con tipo del catálogo y comprobante opcional; anulación de egresos (K6);
 * garantías de la base; exportación; catálogo de tipos de egreso y aislamiento Norte/Sur.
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
const QR = 'a0000000-0000-4000-8000-000000000402';
const EFECTIVO_SUR = 'b0000000-0000-4000-8000-000000000401';
const GASTOS = 'a0000000-0000-4000-8000-000000000441';
const INSUMOS = 'a0000000-0000-4000-8000-000000000442';
const GASTOS_SUR = 'b0000000-0000-4000-8000-000000000441';
const EGRESO_SEMILLA = 'a0000000-0000-4000-8000-000000000451';
const VENDEDORA = 'a0000000-0000-4000-8000-0000000000a2';
const ADMIN_NORTE = 'a0000000-0000-4000-8000-0000000000a1';
const CONTRASENA = 'Demo-2026!';
const IP = '203.0.113.96';
/** Una imagen PNG mínima (la API reconoce el tipo por la firma). */
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);

const sufijo = String(Date.now()).slice(-6);

type Movimiento = { id: string; tipo: string; origen: string; monto: number; usuario_id: string; sucursal_id: string; venta_id: string | null; anulado: boolean };

describe('H9 · Caja', () => {
  let app: NestExpressApplication;
  let dueno: Client;
  let inicio: Date;
  let hoy: string;
  const api = () => request(app.getHttpServer());
  const usuariosCreados: string[] = [];

  let adminNorte: string;
  let vendedora: string;
  let adminSur: string;
  /** caja.ver_propia + caja.registrar_egreso en Central. */
  let cajero: string;
  let cajeroId: string;
  /** Igual que cajero (para probar que no anula egresos ajenos). */
  let otroCajero: string;
  /** caja.ver_sucursal solo en la campaña. */
  let cajaCampana: string;

  let ventaCentral: string;
  let ventaCampana: string;

  async function ingresar(identificador: string, contrasena = CONTRASENA): Promise<string> {
    const r = await api().post('/api/auth/ingresar').set('X-Forwarded-For', IP).send({ identificador, contrasena });
    expect(r.status).toBe(200);
    return ([] as string[])
      .concat(r.headers['set-cookie'] ?? [])
      .find((c) => c.startsWith(`${COOKIE_SESION}=`))!
      .split(';')[0];
  }

  async function crearUsuario(nombre: string, permisos: string[], sucursales: string[]): Promise<{ cookie: string; id: string }> {
    const r = await api()
      .post('/api/usuarios')
      .set('Cookie', adminNorte)
      .send({
        nombreCompleto: `Usuario ${nombre} de prueba`,
        correo: `${nombre}${sufijo}@demo-norte.test`,
        nombreUsuario: `${nombre}${sufijo}.norte`,
        contrasena: 'Clave-inicial-1',
        esAdministradorGeneral: false,
        rolPlantillaId: null,
        permisos,
        sucursales,
      });
    expect(r.status).toBe(201);
    usuariosCreados.push(r.body.id);
    return { cookie: await ingresar(`${nombre}${sufijo}.norte`, 'Clave-inicial-1'), id: r.body.id };
  }

  const movimientos = (cookie: string, consulta: Record<string, string> = {}) =>
    api().get('/api/caja/movimientos').query({ tamano: '100', ...consulta }).set('Cookie', cookie);
  const resumen = (cookie: string, consulta: Record<string, string> = {}) => api().get('/api/caja/resumen').query(consulta).set('Cookie', cookie);
  const egreso = (cookie: string, campos: Record<string, string>, sucursal: string | null = CENTRAL, archivo?: { contenido: Buffer; nombre: string; tipo: string }) => {
    const r = api().post('/api/caja/egresos').set('Cookie', cookie);
    if (sucursal) r.set('X-Sucursal-Id', sucursal);
    for (const [k, v] of Object.entries(campos)) r.field(k, v);
    if (archivo) r.attach('comprobante', archivo.contenido, { filename: archivo.nombre, contentType: archivo.tipo });
    return r;
  };
  const egresoValido = { tipoEgresoId: GASTOS, medioPagoId: EFECTIVO, monto: '15.50', descripcion: 'Agua para la tienda (prueba)' };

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
    [adminNorte, vendedora, adminSur] = await Promise.all([ingresar('admin.norte'), ingresar('vendedora.norte'), ingresar('admin.sur')]);
    ({ cookie: cajero, id: cajeroId } = await crearUsuario('cajero', ['caja.ver_propia', 'caja.registrar_egreso'], [CENTRAL]));
    ({ cookie: otroCajero } = await crearUsuario('cajero2', ['caja.ver_propia', 'caja.registrar_egreso'], [CENTRAL]));
    ({ cookie: cajaCampana } = await crearUsuario('cajacamp', ['caja.ver_sucursal'], [CAMPANA]));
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
      await dueno.query('DELETE FROM movimientos_caja WHERE creado_en >= $1 OR venta_id = ANY($2::uuid[])', [inicio, ventas]);
      await dueno.query('UPDATE movimientos_caja SET anulado_en = NULL, anulado_por = NULL, motivo_anulacion = NULL WHERE id = $1', [EGRESO_SEMILLA]);
      await dueno.query('DELETE FROM pagos WHERE venta_id = ANY($1::uuid[]) AND pago_revertido_id IS NOT NULL', [ventas]);
      await dueno.query('DELETE FROM pagos WHERE venta_id = ANY($1::uuid[])', [ventas]);
      await dueno.query('DELETE FROM venta_lineas WHERE venta_id = ANY($1::uuid[])', [ventas]);
      await dueno.query('DELETE FROM ventas WHERE id = ANY($1::uuid[])', [ventas]);
      await dueno.query('DELETE FROM tipos_egreso WHERE creado_en >= $1', [inicio]);
      await dueno.query('UPDATE tipos_egreso SET activo = true WHERE id = $1', [INSUMOS]);
      await dueno.query(`UPDATE contadores SET valor = 1 WHERE organizacion_id = $1 AND clave = 'nro_venta'`, [NORTE]);
      await dueno.query(`DELETE FROM auditoria WHERE creado_en >= $1 AND entidad IN ('venta', 'movimiento_caja', 'tipo_egreso', 'caja')`, [inicio]);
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

  /** Cada pago tiene exactamente un movimiento con su monto, sucursal, usuario y medio (toda la base). */
  async function cuadraConPagos() {
    const r = await dueno.query(
      `SELECT count(*)::int AS sin_movimiento,
              (SELECT count(*)::int FROM movimientos_caja WHERE origen <> 'egreso_manual') AS movimientos,
              (SELECT count(*)::int FROM pagos) AS pagos
         FROM pagos p
         LEFT JOIN movimientos_caja mc ON mc.organizacion_id = p.organizacion_id AND mc.pago_id = p.id
                AND mc.monto = abs(p.monto) AND mc.sucursal_id = p.sucursal_id AND mc.usuario_id = p.usuario_id
                AND mc.medio_pago_id = p.medio_pago_id
                AND mc.tipo = CASE WHEN p.tipo = 'pago' THEN 'ingreso' ELSE 'egreso' END::tipo_movimiento_caja
        WHERE mc.id IS NULL`,
    );
    expect(r.rows[0].sin_movimiento).toBe(0);
    expect(r.rows[0].movimientos).toBe(r.rows[0].pagos);
  }

  // ---------------------------------------------------------------------------
  // Ingresos y reversos automáticos
  // ---------------------------------------------------------------------------

  describe('ingresos de los pagos (misma operación)', () => {
    it('el anticipo en dos medios y un pago posterior generan sus ingresos en la caja de quien cobra', async () => {
      const v = await api()
        .post('/api/ventas')
        .set('Cookie', vendedora)
        .set('X-Sucursal-Id', CENTRAL)
        .send({
          lineas: [{ tipo: 'servicio', descripcion: 'Servicio de prueba de caja', cantidad: 1, precio: '100' }],
          pagos: [
            { medioPagoId: EFECTIVO, monto: '30' },
            { medioPagoId: QR, monto: '20' },
          ],
        });
      expect(v.status).toBe(201);
      ventaCentral = v.body.id;
      await api().post(`/api/ventas/${ventaCentral}/pagos`).set('Cookie', vendedora).set('X-Sucursal-Id', CENTRAL).send({ medioPagoId: EFECTIVO, monto: '50' }).expect(201);

      const caja = await movimientos(vendedora, { desde: hoy, hasta: hoy });
      expect(caja.status).toBe(200);
      const deLaVenta = caja.body.datos.filter((m: Movimiento) => m.venta_id === ventaCentral);
      expect(deLaVenta.map((m: Movimiento) => [m.tipo, m.origen, m.monto]).sort()).toEqual([
        ['ingreso', 'pago', 20],
        ['ingreso', 'pago', 30],
        ['ingreso', 'pago', 50],
      ]);
      expect(deLaVenta.every((m: Movimiento) => m.usuario_id === VENDEDORA && m.sucursal_id === CENTRAL)).toBe(true);
      await cuadraConPagos();
    });

    it('si el pago falla (sobrepago), no queda ningún movimiento', async () => {
      const antes = (await dueno.query('SELECT count(*)::int AS n FROM movimientos_caja')).rows[0].n;
      const r = await api().post(`/api/ventas/${ventaCentral}/pagos`).set('Cookie', vendedora).set('X-Sucursal-Id', CENTRAL).send({ medioPagoId: EFECTIVO, monto: '1' });
      expect(r.status).toBe(409);
      expect((await dueno.query('SELECT count(*)::int AS n FROM movimientos_caja')).rows[0].n).toBe(antes);
    });

    it('anular la venta registra el reverso: un egreso por pago, a nombre de quien anula, en la sucursal del cobro (K5)', async () => {
      await api().post(`/api/ventas/${ventaCentral}/anular`).set('Cookie', adminNorte).send({ motivo: 'Prueba de reverso en caja' }).expect(201);
      const r = await dueno.query(`SELECT tipo, origen, monto::float8 AS monto, usuario_id, sucursal_id FROM movimientos_caja WHERE venta_id = $1 ORDER BY creado_en`, [
        ventaCentral,
      ]);
      const reversos = r.rows.filter((x) => x.origen === 'reversion');
      expect(reversos).toHaveLength(3);
      expect(reversos.every((x) => x.tipo === 'egreso' && x.usuario_id === ADMIN_NORTE && x.sucursal_id === CENTRAL)).toBe(true);
      expect(reversos.reduce((s, x) => s + x.monto, 0)).toBe(100);
      await cuadraConPagos();

      // En la caja de la sucursal, la venta anulada suma cero.
      const total = await resumen(adminNorte, { alcance: 'sucursal', desde: hoy, hasta: hoy, sucursalId: CENTRAL });
      expect(total.status).toBe(200);
      const porVendedora = total.body.porUsuario.find((u: { id: string }) => u.id === VENDEDORA);
      const porAdmin = total.body.porUsuario.find((u: { id: string }) => u.id === ADMIN_NORTE);
      expect(porVendedora.ingresos).toBe(100);
      expect(porAdmin.egresos).toBeGreaterThanOrEqual(100);
    });

    it('un pago en la campaña entra en la caja de la campaña', async () => {
      const v = await api()
        .post('/api/ventas')
        .set('Cookie', adminNorte)
        .set('X-Sucursal-Id', CAMPANA)
        .send({ lineas: [{ tipo: 'servicio', descripcion: 'Servicio en campaña', cantidad: 1, precio: '40' }], pagos: [{ medioPagoId: EFECTIVO, monto: '40' }] });
      expect(v.status).toBe(201);
      ventaCampana = v.body.id;
      await cuadraConPagos();
    });
  });

  // ---------------------------------------------------------------------------
  // Vistas y totales
  // ---------------------------------------------------------------------------

  describe('Mi caja y caja de la sucursal', () => {
    it('la vendedora solo ve su caja; sin caja.ver_sucursal no ve la de la sucursal', async () => {
      const propia = await movimientos(vendedora);
      expect(propia.body.datos.length).toBeGreaterThan(0);
      expect(propia.body.datos.every((m: Movimiento) => m.usuario_id === VENDEDORA)).toBe(true);
      expect((await movimientos(vendedora, { alcance: 'sucursal' })).status).toBe(403);
      expect((await resumen(vendedora, { alcance: 'sucursal' })).status).toBe(403);
      // Filtrar por otro usuario no amplía "Mi caja".
      const ajena = await movimientos(vendedora, { usuarioId: ADMIN_NORTE });
      expect(ajena.body.total).toBe(0);
    });

    it('totales de Mi caja: por medio, por usuario y general (K4)', async () => {
      const r = await resumen(vendedora, { desde: hoy, hasta: hoy });
      expect(r.status).toBe(200);
      expect(r.body.general).toMatchObject({ ingresos: 100, egresos: 0, neto: 100, movimientos: 3 });
      expect(r.body.porMedio.map((x: { id: string; neto: number }) => [x.id, x.neto]).sort()).toEqual([
        [EFECTIVO, 80],
        [QR, 20],
      ]);
      expect(r.body.porUsuario).toEqual([expect.objectContaining({ id: VENDEDORA, ingresos: 100 })]);
      // Filtro por medio y por tipo.
      const soloQr = await movimientos(vendedora, { desde: hoy, medioPagoId: QR });
      expect(soloQr.body.datos.map((m: Movimiento) => m.monto)).toEqual([20]);
      const egresos = await movimientos(vendedora, { desde: hoy, tipo: 'egreso' });
      expect(egresos.body.total).toBe(0);
    });

    it('caja de la sucursal: solo las sucursales del usuario; el administrador general ve todas', async () => {
      const campana = await movimientos(cajaCampana, { alcance: 'sucursal' });
      expect(campana.status).toBe(200);
      expect(campana.body.datos.length).toBeGreaterThan(0);
      expect(campana.body.datos.every((m: Movimiento) => m.sucursal_id === CAMPANA)).toBe(true);
      expect(campana.body.datos.some((m: Movimiento) => m.venta_id === ventaCampana)).toBe(true);
      // Pedir Central explícitamente no la abre.
      expect((await movimientos(cajaCampana, { alcance: 'sucursal', sucursalId: CENTRAL })).body.total).toBe(0);
      // Sin caja.ver_propia no hay "Mi caja".
      expect((await movimientos(cajaCampana, { alcance: 'propia' })).status).toBe(403);

      const todas = await resumen(adminNorte, { alcance: 'sucursal', desde: hoy, hasta: hoy });
      expect(todas.body.porSucursal.map((s: { id: string }) => s.id).sort()).toEqual([CENTRAL, CAMPANA].sort());
    });

    it('sin permisos de caja → 403', async () => {
      const clinico = await ingresar('clinico.norte');
      expect((await movimientos(clinico)).status).toBe(403);
      expect((await api().get('/api/caja/opciones').set('Cookie', clinico)).status).toBe(403);
    });
  });

  // ---------------------------------------------------------------------------
  // Egresos manuales
  // ---------------------------------------------------------------------------

  describe('egresos manuales', () => {
    let egresoId: string;

    it('se registra en la sucursal activa con tipo, medio y comprobante (número y archivo)', async () => {
      const r = await egreso(cajero, { ...egresoValido, comprobanteNumero: 'F-123' }, CENTRAL, { contenido: PNG, nombre: 'recibo.png', tipo: 'image/png' });
      expect(r.status).toBe(201);
      expect(r.body).toMatchObject({ tipo: 'egreso', origen: 'egreso_manual', monto: 15.5, sucursal_id: CENTRAL, usuario_id: cajeroId, comprobante_numero: 'F-123', tiene_comprobante: true });
      egresoId = r.body.id;
      const archivo = await api().get(`/api/caja/movimientos/${egresoId}/comprobante`).set('Cookie', cajero).buffer(true);
      expect(archivo.status).toBe(200);
      expect(archivo.headers['content-type']).toBe('image/png');
      const a = await dueno.query(`SELECT accion FROM auditoria WHERE entidad = 'movimiento_caja' AND entidad_id = $1`, [egresoId]);
      expect(a.rows.map((x) => x.accion)).toEqual(['registrar_egreso']);

      const total = await resumen(cajero, { desde: hoy });
      expect(total.body.general).toMatchObject({ ingresos: 0, egresos: 15.5, neto: -15.5 });
    });

    it('sin comprobante también; un PDF se acepta', async () => {
      expect((await egreso(cajero, egresoValido)).status).toBe(201);
      const pdf = Buffer.from('%PDF-1.4\n%prueba\n');
      expect((await egreso(cajero, egresoValido, CENTRAL, { contenido: pdf, nombre: 'f.pdf', tipo: 'application/pdf' })).status).toBe(201);
    });

    it('validaciones: tipo inactivo, medio de otra óptica, monto, archivo que no es imagen ni PDF, sin sucursal activa', async () => {
      await api().patch(`/api/tipos-egreso/${INSUMOS}/estado`).set('Cookie', adminNorte).send({ activo: false }).expect(200);
      const inactivo = await egreso(cajero, { ...egresoValido, tipoEgresoId: INSUMOS });
      expect(inactivo.status).toBe(400);
      expect(inactivo.body.errores[0].campo).toBe('tipoEgresoId');
      const medio = await egreso(cajero, { ...egresoValido, medioPagoId: EFECTIVO_SUR });
      expect(medio.body.errores[0].campo).toBe('medioPagoId');
      expect((await egreso(cajero, { ...egresoValido, monto: '0' })).status).toBe(400);
      expect((await egreso(cajero, { ...egresoValido, monto: '-5' })).status).toBe(400);
      const sinDescripcion = await egreso(cajero, { ...egresoValido, descripcion: ' ' });
      expect(sinDescripcion.body.errores[0].campo).toBe('descripcion');
      const texto = await egreso(cajero, egresoValido, CENTRAL, { contenido: Buffer.from('hola'), nombre: 'x.txt', tipo: 'text/plain' });
      expect(texto.status).toBe(400);
      expect(texto.body.errores[0].campo).toBe('comprobante');
      expect((await egreso(cajero, egresoValido, null)).status).toBe(400);
    });

    it('solo con caja.registrar_egreso', async () => {
      expect((await egreso(vendedora, egresoValido)).status).toBe(403);
      expect((await egreso(cajaCampana, egresoValido, CAMPANA)).status).toBe(403);
    });

    it('anular un egreso (K6): con motivo, una sola vez, deja de sumar y queda auditado', async () => {
      expect((await api().post(`/api/caja/movimientos/${egresoId}/anular`).set('Cookie', cajero).send({ motivo: '' })).status).toBe(400);
      // Otro cajero sin caja de la sucursal no lo ve.
      expect((await api().post(`/api/caja/movimientos/${egresoId}/anular`).set('Cookie', otroCajero).send({ motivo: 'No es mío' })).status).toBe(404);
      const r = await api().post(`/api/caja/movimientos/${egresoId}/anular`).set('Cookie', cajero).send({ motivo: 'Monto mal escrito' });
      expect(r.status).toBe(201);
      expect(r.body).toMatchObject({ anulado: true, motivo_anulacion: 'Monto mal escrito' });
      expect((await api().post(`/api/caja/movimientos/${egresoId}/anular`).set('Cookie', cajero).send({ motivo: 'Otra vez' })).status).toBe(409);
      const total = await resumen(cajero, { desde: hoy });
      expect(total.body.general.egresos).toBe(31); // los otros dos egresos de 15.50
      const lista = await movimientos(cajero, { desde: hoy });
      expect(lista.body.datos.find((m: Movimiento) => m.id === egresoId).anulado).toBe(true);
    });

    it('los movimientos de una venta no se anulan desde la caja (409)', async () => {
      const [mov] = (await dueno.query(`SELECT id FROM movimientos_caja WHERE venta_id = $1 AND origen = 'pago' LIMIT 1`, [ventaCampana])).rows;
      expect((await api().post(`/api/caja/movimientos/${mov.id}/anular`).set('Cookie', adminNorte).send({ motivo: 'Prueba' })).status).toBe(409);
    });

    it('la base impide escribir ingresos de pagos a mano (NX007) y cambiar un movimiento anulado o de una venta (NX008)', async () => {
      const [pago] = (await dueno.query('SELECT id, venta_id FROM pagos WHERE venta_id = $1 LIMIT 1', [ventaCampana])).rows;
      await expect(
        dueno.query(
          `INSERT INTO movimientos_caja (organizacion_id, sucursal_id, usuario_id, tipo, origen, monto, medio_pago_id, venta_id)
           VALUES ($1, $2, $3, 'ingreso', 'pago', 10, $4, $5)`,
          [NORTE, CAMPANA, ADMIN_NORTE, EFECTIVO, pago.venta_id],
        ),
      ).rejects.toMatchObject({ code: 'NX007' });
      await expect(
        dueno.query(`UPDATE movimientos_caja SET motivo_anulacion = 'otro' WHERE id = $1`, [egresoId]),
      ).rejects.toMatchObject({ code: 'NX008' });
      await expect(
        dueno.query(`UPDATE movimientos_caja SET anulado_en = now(), anulado_por = $2, motivo_anulacion = 'x' WHERE pago_id = $1`, [pago.id, ADMIN_NORTE]),
      ).rejects.toMatchObject({ code: 'NX008' });
    });
  });

  // ---------------------------------------------------------------------------
  // Exportación y catálogo
  // ---------------------------------------------------------------------------

  describe('exportación y tipos de egreso', () => {
    it('exporta a Excel y PDF con los mismos filtros, y queda en auditoría', async () => {
      const xlsx = await api().get('/api/caja/exportar').query({ formato: 'xlsx', desde: hoy }).set('Cookie', vendedora).buffer(true);
      expect(xlsx.status).toBe(200);
      expect(xlsx.headers['content-type']).toContain('spreadsheetml');
      const pdf = await api().get('/api/caja/exportar').query({ formato: 'pdf', alcance: 'sucursal' }).set('Cookie', adminNorte).buffer(true);
      expect(pdf.status).toBe(200);
      expect(pdf.headers['content-type']).toContain('application/pdf');
      expect((await api().get('/api/caja/exportar').query({ formato: 'pdf', alcance: 'sucursal' }).set('Cookie', vendedora)).status).toBe(403);
      const a = await dueno.query(`SELECT detalle FROM auditoria WHERE entidad = 'caja' AND accion = 'exportar' AND creado_en >= $1`, [inicio]);
      expect(a.rows.length).toBe(2);
    });

    it('catálogo de tipos de egreso: crear, nombre repetido sin tildes, editar y desactivar (caja.administrar)', async () => {
      const r = await api().post('/api/tipos-egreso').set('Cookie', adminNorte).send({ nombre: `Movilidad ${sufijo}` });
      expect(r.status).toBe(201);
      const repetido = await api().post('/api/tipos-egreso').set('Cookie', adminNorte).send({ nombre: `MOVILIDAD ${sufijo}` });
      expect(repetido.status).toBe(409);
      expect((await api().patch(`/api/tipos-egreso/${r.body.id}`).set('Cookie', adminNorte).send({ nombre: `Pasajes ${sufijo}` })).body.nombre).toBe(`Pasajes ${sufijo}`);
      expect((await api().patch(`/api/tipos-egreso/${r.body.id}/estado`).set('Cookie', adminNorte).send({ activo: false })).body.activo).toBe(false);
      const opciones = await api().get('/api/caja/opciones').set('Cookie', cajero).expect(200);
      expect(opciones.body.tiposEgreso.map((t: { id: string }) => t.id)).not.toContain(r.body.id);
      expect((await api().get('/api/tipos-egreso').set('Cookie', vendedora)).status).toBe(403);
    });
  });

  // ---------------------------------------------------------------------------
  // Aislamiento
  // ---------------------------------------------------------------------------

  describe('aislamiento Norte/Sur', () => {
    it('Sur no lee, no cuenta, no anula ni usa datos de caja de Norte', async () => {
      const lista = await movimientos(adminSur, { alcance: 'sucursal' });
      expect(lista.status).toBe(200);
      expect(lista.body.datos.every((m: Movimiento) => m.sucursal_id === SUCURSAL_SUR)).toBe(true);
      const total = await resumen(adminSur, { alcance: 'sucursal', sucursalId: CENTRAL });
      expect(total.body.general.movimientos).toBe(0);
      expect((await api().get(`/api/caja/movimientos/${EGRESO_SEMILLA}/comprobante`).set('Cookie', adminSur)).status).toBe(404);
      expect((await api().post(`/api/caja/movimientos/${EGRESO_SEMILLA}/anular`).set('Cookie', adminSur).send({ motivo: 'Intento de Sur' })).status).toBe(404);
      expect((await api().patch(`/api/tipos-egreso/${GASTOS}`).set('Cookie', adminSur).send({ nombre: 'X' })).status).toBe(404);
      const conTipoNorte = await egreso(adminSur, { ...egresoValido, medioPagoId: EFECTIVO_SUR }, SUCURSAL_SUR);
      expect(conTipoNorte.status).toBe(400);
      expect(conTipoNorte.body.errores[0].campo).toBe('tipoEgresoId');
      const propio = await egreso(adminSur, { ...egresoValido, tipoEgresoId: GASTOS_SUR, medioPagoId: EFECTIVO_SUR }, SUCURSAL_SUR);
      expect(propio.status).toBe(201);
      // Y Norte no ve el egreso de Sur.
      expect((await api().get(`/api/caja/movimientos/${propio.body.id}/comprobante`).set('Cookie', adminNorte)).status).toBe(404);
      const norte = await movimientos(adminNorte, { alcance: 'sucursal' });
      expect(norte.body.datos.some((m: Movimiento) => m.id === propio.body.id)).toBe(false);
      const opciones = await api().get('/api/caja/opciones').set('Cookie', adminSur).expect(200);
      expect(opciones.body.mediosPago.map((m: { id: string }) => m.id)).toEqual([EFECTIVO_SUR]);
    });
  });
});
