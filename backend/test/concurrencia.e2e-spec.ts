/**
 * Revisión general (10/12/2026) · Concurrencia: A1 (interbloqueo de ventas y traspasos
 * cruzados), M2 (dos anulaciones a la vez) y M3 (errores de la base traducidos, nunca 500).
 * Las peticiones salen a la vez contra la misma API; la base serializa con bloqueos de fila.
 * Corre en nalux_test. Lo que crea se borra al final con el usuario dueño y el stock vuelve a
 * quedar como estaba.
 */
import type { ArgumentsHost } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { Client } from 'pg';
import request = require('supertest');
import { QueryFailedError } from 'typeorm';
import { AppModule } from '../src/app.module';
import { COOKIE_SESION } from '../src/auth/sesion';
import { FiltroErroresBase } from '../src/comun/filtro-errores-base';
import { configurarApp } from '../src/configurar-app';
import { conexionDueno } from './utilidades';

const NORTE = 'a0000000-0000-4000-8000-000000000001';
const CENTRAL = 'a0000000-0000-4000-8000-0000000000b1';
const CAMPANA = 'a0000000-0000-4000-8000-0000000000b2';
const MONTURA = 'a0000000-0000-4000-8000-000000000101';
const MONTURA_UNA = 'a0000000-0000-4000-8000-000000000102';
const ESTUCHE = 'a0000000-0000-4000-8000-000000000104';
const EFECTIVO = 'a0000000-0000-4000-8000-000000000401';
const IP = '203.0.113.97';

/** Pares (variante, sucursal) cuyo stock se fija para la prueba y se restaura al final. */
const STOCK_PRUEBA: [string, string][] = [
  [MONTURA, CENTRAL],
  [ESTUCHE, CENTRAL],
  [MONTURA_UNA, CENTRAL],
  [ESTUCHE, CAMPANA],
];

describe('Revisión general · Concurrencia (A1, M2, M3)', () => {
  let app: NestExpressApplication;
  let dueno: Client;
  let inicio: Date;
  let admin: string;
  let contadorVentas: string | null;
  let stockOriginal: { variante_id: string; sucursal_id: string; cantidad: number }[];
  const api = () => request(app.getHttpServer());

  const vender = (lineas: Record<string, unknown>[], pagos?: Record<string, unknown>[]) =>
    api().post('/api/ventas').set('Cookie', admin).set('X-Sucursal-Id', CENTRAL).send({ lineas, ...(pagos ? { pagos } : {}) });
  const producto = (varianteId: string) => ({ tipo: 'producto', varianteId, cantidad: 1 });
  const servicio = (precio: string) => ({ tipo: 'servicio', descripcion: 'Servicio de prueba (ficticio)', cantidad: 1, precio });

  async function stock(variante: string, sucursal: string): Promise<number> {
    const r = await dueno.query('SELECT cantidad FROM stock WHERE variante_id = $1 AND sucursal_id = $2', [variante, sucursal]);
    return r.rows[0]?.cantidad ?? 0;
  }
  async function fijarStock(variante: string, sucursal: string, cantidad: number) {
    await dueno.query(
      `INSERT INTO stock (organizacion_id, variante_id, sucursal_id, cantidad) VALUES ($1, $2, $3, $4)
       ON CONFLICT (organizacion_id, variante_id, sucursal_id) DO UPDATE SET cantidad = EXCLUDED.cantidad`,
      [NORTE, variante, sucursal, cantidad],
    );
  }

  beforeAll(async () => {
    dueno = await conexionDueno();
    await dueno.query(`DELETE FROM intentos_ingreso WHERE ip <<= '203.0.113.0/24'::inet`);
    inicio = (await dueno.query('SELECT now() AS ahora')).rows[0].ahora;
    contadorVentas = (await dueno.query(`SELECT valor FROM contadores WHERE organizacion_id = $1 AND clave = 'nro_venta'`, [NORTE])).rows[0]?.valor ?? null;
    stockOriginal = (
      await dueno.query(
        `SELECT variante_id, sucursal_id, cantidad FROM stock WHERE (variante_id, sucursal_id) IN (SELECT * FROM unnest($1::uuid[], $2::uuid[]))`,
        [STOCK_PRUEBA.map((p) => p[0]), STOCK_PRUEBA.map((p) => p[1])],
      )
    ).rows;

    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarApp(app);
    await app.init();
    const r = await api().post('/api/auth/ingresar').set('X-Forwarded-For', IP).send({ identificador: 'admin.norte', contrasena: 'Demo-2026!' });
    expect(r.status).toBe(200);
    admin = ([] as string[])
      .concat(r.headers['set-cookie'] ?? [])
      .find((c) => c.startsWith(`${COOKIE_SESION}=`))!
      .split(';')[0];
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
      await dueno.query('DELETE FROM movimientos_caja WHERE venta_id = ANY($1::uuid[]) OR creado_en >= $2', [ventas, inicio]);
      await dueno.query('DELETE FROM pagos WHERE venta_id = ANY($1::uuid[]) AND pago_revertido_id IS NOT NULL', [ventas]);
      await dueno.query('DELETE FROM pagos WHERE venta_id = ANY($1::uuid[])', [ventas]);
      await dueno.query('DELETE FROM movimientos_stock WHERE venta_id = ANY($1::uuid[]) OR creado_en >= $2', [ventas, inicio]);
      await dueno.query('DELETE FROM venta_lineas WHERE venta_id = ANY($1::uuid[])', [ventas]);
      await dueno.query('DELETE FROM ventas WHERE id = ANY($1::uuid[])', [ventas]);
      if (contadorVentas !== null) {
        await dueno.query(`UPDATE contadores SET valor = $2 WHERE organizacion_id = $1 AND clave = 'nro_venta'`, [NORTE, contadorVentas]);
      }
      // Stock tal como estaba (las filas que no existían se quitan).
      for (const [variante, sucursal] of STOCK_PRUEBA) {
        const original = stockOriginal.find((s) => s.variante_id === variante && s.sucursal_id === sucursal);
        if (original) await fijarStock(variante, sucursal, original.cantidad);
        else await dueno.query('DELETE FROM stock WHERE variante_id = $1 AND sucursal_id = $2', [variante, sucursal]);
      }
      await dueno.query(`DELETE FROM auditoria WHERE creado_en >= $1 AND entidad IN ('venta', 'movimiento_stock', 'inventario')`, [inicio]);
      await dueno.query('COMMIT');
    } catch (e) {
      await dueno.query('ROLLBACK');
      throw e;
    }
  }

  it('A1: ventas cruzadas [A, B] y [B, A] a la vez no se interbloquean y el stock cuadra', async () => {
    await fijarStock(MONTURA, CENTRAL, 100);
    await fijarStock(ESTUCHE, CENTRAL, 100);
    const estados: number[] = [];
    const rondas = 12;
    for (let i = 0; i < rondas; i++) {
      const r = await Promise.all([vender([producto(MONTURA), producto(ESTUCHE)]), vender([producto(ESTUCHE), producto(MONTURA)])]);
      estados.push(...r.map((x) => x.status));
    }
    expect(estados.filter((s) => s !== 201)).toEqual([]);
    expect(await stock(MONTURA, CENTRAL)).toBe(100 - 2 * rondas);
    expect(await stock(ESTUCHE, CENTRAL)).toBe(100 - 2 * rondas);
  });

  it('A1: traspasos cruzados Central → Campaña y Campaña → Central a la vez no se interbloquean', async () => {
    await fijarStock(ESTUCHE, CENTRAL, 50);
    await fijarStock(ESTUCHE, CAMPANA, 50);
    const traspaso = (desde: string, hacia: string) =>
      api()
        .post('/api/inventario/movimientos')
        .set('Cookie', admin)
        .set('X-Sucursal-Id', desde)
        .send({ tipo: 'traspaso', varianteId: ESTUCHE, cantidad: 1, sucursalDestinoId: hacia, motivo: 'Prueba de concurrencia' });
    const estados: number[] = [];
    for (let i = 0; i < 12; i++) {
      const r = await Promise.all([traspaso(CENTRAL, CAMPANA), traspaso(CAMPANA, CENTRAL)]);
      estados.push(...r.map((x) => x.status));
    }
    expect(estados.filter((s) => s !== 201)).toEqual([]);
    expect((await stock(ESTUCHE, CENTRAL)) + (await stock(ESTUCHE, CAMPANA))).toBe(100);
  });

  it('la última unidad la vende una sola de dos ventas simultáneas (409 para la otra)', async () => {
    await fijarStock(MONTURA_UNA, CENTRAL, 1);
    const r = await Promise.all([vender([producto(MONTURA_UNA)]), vender([producto(MONTURA_UNA)])]);
    expect(r.map((x) => x.status).sort()).toEqual([201, 409]);
    expect(await stock(MONTURA_UNA, CENTRAL)).toBe(0);
  });

  it('M2: dos anulaciones simultáneas de la misma venta → 201 y 409, con una sola reversión', async () => {
    const venta = await vender([servicio('100.00')], [{ medioPagoId: EFECTIVO, monto: '40.00' }]).expect(201);
    const anular = () => api().post(`/api/ventas/${venta.body.id}/anular`).set('Cookie', admin).send({ motivo: 'Prueba de concurrencia' });
    const r = await Promise.all([anular(), anular()]);
    expect(r.map((x) => x.status).sort()).toEqual([201, 409]);
    expect(r.find((x) => x.status === 409)!.body.message).toMatch(/ya está anulada/);
    const pagos = await dueno.query(`SELECT tipo, monto::numeric::float AS monto FROM pagos WHERE venta_id = $1 ORDER BY monto`, [venta.body.id]);
    expect(pagos.rows).toEqual([
      { tipo: 'reversion', monto: -40 },
      { tipo: 'pago', monto: 40 },
    ]);
    const caja = await dueno.query(`SELECT tipo FROM movimientos_caja WHERE venta_id = $1 ORDER BY tipo`, [venta.body.id]);
    expect(caja.rows.map((c) => c.tipo).sort()).toEqual(['egreso', 'ingreso']);
  });

  it('dos cobros simultáneos del saldo completo: uno se registra y el otro se rechaza', async () => {
    const venta = await vender([servicio('60.00')]).expect(201);
    const pagar = () => api().post(`/api/ventas/${venta.body.id}/pagos`).set('Cookie', admin).set('X-Sucursal-Id', CENTRAL).send({ medioPagoId: EFECTIVO, monto: '60.00' });
    const r = await Promise.all([pagar(), pagar()]);
    expect(r.map((x) => x.status).sort()).toEqual([201, 400]);
    const suma = await dueno.query(`SELECT sum(monto)::numeric::float AS total FROM pagos WHERE venta_id = $1`, [venta.body.id]);
    expect(suma.rows[0].total).toBe(60);
  });

  it('diez ventas a la vez reciben diez números distintos y correlativos', async () => {
    const r = await Promise.all(Array.from({ length: 10 }, () => vender([servicio('1.00')])));
    expect(r.every((x) => x.status === 201)).toBe(true);
    const numeros = r.map((x) => Number(String(x.body.numero).replace(/\D/g, ''))).sort((a, b) => a - b);
    expect(new Set(numeros).size).toBe(10);
    expect(numeros[9] - numeros[0]).toBe(9);
  });

  describe('M3: filtro global de errores de la base', () => {
    function responder(codigo: string) {
      let estado = 0;
      let cuerpo: Record<string, unknown> = {};
      const respuesta = {
        status(s: number) {
          estado = s;
          return this;
        },
        json(c: Record<string, unknown>) {
          cuerpo = c;
        },
      };
      const host = { switchToHttp: () => ({ getResponse: () => respuesta }) } as unknown as ArgumentsHost;
      const error = new QueryFailedError('SELECT 1', [], Object.assign(new Error('error de prueba'), { code: codigo }));
      new FiltroErroresBase().catch(error, host);
      return { estado, cuerpo };
    }

    it('interbloqueo y serialización → 409 "vuelve a intentarlo"', () => {
      for (const codigo of ['40P01', '40001', '55P03']) {
        const r = responder(codigo);
        expect(r.estado).toBe(409);
        expect(r.cuerpo.message).toMatch(/Vuelve a intentarlo/);
      }
    });

    it('reglas de los triggers y unicidad → 409 o 400 con mensaje en español', () => {
      expect(responder('NX003')).toMatchObject({ estado: 409, cuerpo: { message: expect.stringMatching(/anulada/) } });
      expect(responder('NX002').estado).toBe(409);
      expect(responder('NX004').estado).toBe(400);
      expect(responder('23505').estado).toBe(409);
    });

    it('cualquier otro error de la base sigue siendo 500 sin detalles', () => {
      const r = responder('42P01');
      expect(r.estado).toBe(500);
      expect(r.cuerpo).toEqual({ statusCode: 500, message: 'Internal server error' });
    });
  });
});
