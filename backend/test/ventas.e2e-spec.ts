/**
 * H8 · Ventas y pagos (parte A): permisos, venta directa (descuenta stock), solo cristal
 * (precio de la tarifa por ojo, sin stock), por pedido (sin stock), servicio, precio decidido
 * por el servidor, sin stock suficiente, anticipo y saldo sin pagar de más (API y base, también
 * con dos cobros a la vez), numeración correlativa con prefijo, anulación que devuelve el stock
 * y revierte los pagos, visibilidad por sucursal, catálogo de medios de pago, garantías de la
 * base (total = suma de líneas, nada se borra) y aislamiento Norte/Sur.
 * Corre en la base de pruebas (nalux_test). Lo que crea se borra al final con el usuario dueño
 * (y el stock vuelve a quedar como estaba).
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
const ANA = 'a0000000-0000-4000-8000-0000000000d1';
const MARIA = 'a0000000-0000-4000-8000-0000000000d3';
const ROSA_INACTIVA = 'a0000000-0000-4000-8000-0000000000d6';
const PACIENTE_SUR = 'b0000000-0000-4000-8000-0000000000d1';
const MONTURA = 'a0000000-0000-4000-8000-000000000101'; // Bs 350, stock 5 en Central
const MONTURA_UNA = 'a0000000-0000-4000-8000-000000000102'; // Bs 350, stock 1 en Central
const ESTUCHE = 'a0000000-0000-4000-8000-000000000104'; // Bs 25, stock 10 en Central
const LENTE_CONTACTO = 'a0000000-0000-4000-8000-000000000105'; // Bs 150, por pedido
const VARIANTE_SUR = 'b0000000-0000-4000-8000-000000000101';
const MATERIAL_BLANCO = 'a0000000-0000-4000-8000-000000000301'; // [-2, 2] → 100; [2.25, 4] → 150
const MATERIAL_SIN_TARIFAS = 'a0000000-0000-4000-8000-000000000303';
const MEDIDA_MARIA = 'a0000000-0000-4000-8000-000000000331';
const EFECTIVO = 'a0000000-0000-4000-8000-000000000401';
const QR = 'a0000000-0000-4000-8000-000000000402';
const EFECTIVO_SUR = 'b0000000-0000-4000-8000-000000000401';
const VENTA_SEMILLA = 'a0000000-0000-4000-8000-000000000411';
const CONTRASENA = 'Demo-2026!';
const IP = '203.0.113.98';

const sufijo = String(Date.now()).slice(-6);

describe('H8 · Ventas y pagos', () => {
  let app: NestExpressApplication;
  let dueno: Client;
  let inicio: Date;
  const api = () => request(app.getHttpServer());
  const usuariosCreados: string[] = [];

  let adminNorte: string;
  let vendedora: string;
  let clinico: string;
  let adminSur: string;
  /** ventas.ver + ventas.registrar, sin cotizador.usar. */
  let sinCotizador: string;
  /** ventas.ver solo en la campaña (no ve las ventas de Central). */
  let soloCampana: string;

  async function ingresar(identificador: string, contrasena = CONTRASENA): Promise<string> {
    const r = await api().post('/api/auth/ingresar').set('X-Forwarded-For', IP).send({ identificador, contrasena });
    expect(r.status).toBe(200);
    return ([] as string[])
      .concat(r.headers['set-cookie'] ?? [])
      .find((c) => c.startsWith(`${COOKIE_SESION}=`))!
      .split(';')[0];
  }

  async function crearUsuario(nombre: string, permisos: string[], sucursales: string[]): Promise<string> {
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
    return ingresar(`${nombre}${sufijo}.norte`, 'Clave-inicial-1');
  }

  const vender = (cookie: string, cuerpo: Record<string, unknown>, sucursal: string | null = CENTRAL) => {
    const r = api().post('/api/ventas').set('Cookie', cookie);
    if (sucursal) r.set('X-Sucursal-Id', sucursal);
    return r.send(cuerpo);
  };
  const pagar = (cookie: string, id: string, cuerpo: Record<string, unknown>, sucursal = CENTRAL) =>
    api().post(`/api/ventas/${id}/pagos`).set('Cookie', cookie).set('X-Sucursal-Id', sucursal).send(cuerpo);
  const anular = (cookie: string, id: string, motivo = 'Prueba de anulación') => api().post(`/api/ventas/${id}/anular`).set('Cookie', cookie).send({ motivo });

  async function stock(variante: string, sucursal = CENTRAL): Promise<number> {
    const r = await dueno.query('SELECT cantidad FROM stock WHERE variante_id = $1 AND sucursal_id = $2', [variante, sucursal]);
    return r.rows[0]?.cantidad ?? 0;
  }

  async function configurarPrefijo(prefijo: string | null) {
    const actual = await api().get('/api/organizacion').set('Cookie', adminNorte).expect(200);
    const { nombre, sufijoUsuarios, prefijoCodigos, contacto } = actual.body;
    await api()
      .patch('/api/organizacion')
      .set('Cookie', adminNorte)
      .send({ nombre, sufijoUsuarios, prefijoCodigos, contacto, ventas: { prefijoNumero: prefijo } })
      .expect(200);
  }

  beforeAll(async () => {
    dueno = await conexionDueno();
    await dueno.query(`DELETE FROM intentos_ingreso WHERE ip <<= '203.0.113.0/24'::inet`);
    inicio = (await dueno.query('SELECT now() AS ahora')).rows[0].ahora;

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
    sinCotizador = await crearUsuario('sincotiza', ['ventas.ver', 'ventas.registrar'], [CENTRAL]);
    soloCampana = await crearUsuario('campana', ['ventas.ver'], [CAMPANA]);
  });

  afterAll(async () => {
    try {
      await limpiar();
    } finally {
      await dueno.end();
      await app.close();
    }
  });

  /** Borra lo creado (como dueño) y devuelve el stock movido por las ventas de la prueba. */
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
      // Cada pago tiene su movimiento de caja (H9).
      await dueno.query('DELETE FROM movimientos_caja WHERE venta_id = ANY($1::uuid[]) OR creado_en >= $2', [ventas, inicio]);
      await dueno.query('DELETE FROM pagos WHERE venta_id = ANY($1::uuid[]) AND pago_revertido_id IS NOT NULL', [ventas]);
      await dueno.query('DELETE FROM pagos WHERE venta_id = ANY($1::uuid[])', [ventas]);
      await dueno.query('DELETE FROM pagos WHERE creado_en >= $1 AND pago_revertido_id IS NOT NULL', [inicio]);
      await dueno.query('DELETE FROM pagos WHERE creado_en >= $1', [inicio]);
      // Las ventas con cristales crean su orden de trabajo (H8, parte B).
      await dueno.query('DELETE FROM orden_etapas_historial WHERE orden_id IN (SELECT id FROM ordenes_trabajo WHERE venta_id = ANY($1::uuid[]))', [ventas]);
      await dueno.query('DELETE FROM ordenes_trabajo WHERE venta_id = ANY($1::uuid[])', [ventas]);
      await dueno.query(`UPDATE contadores SET valor = 1 WHERE organizacion_id = $1 AND clave = 'nro_orden'`, [NORTE]);
      await dueno.query(`DELETE FROM contadores WHERE organizacion_id = $1 AND clave = 'nro_orden'`, [SUR]);
      await dueno.query('DELETE FROM venta_lineas WHERE venta_id = ANY($1::uuid[])', [ventas]);
      await dueno.query('DELETE FROM ventas WHERE id = ANY($1::uuid[])', [ventas]);
      await dueno.query('DELETE FROM medios_pago WHERE creado_en >= $1', [inicio]);
      await dueno.query(`UPDATE contadores SET valor = 1 WHERE organizacion_id = $1 AND clave = 'nro_venta'`, [NORTE]);
      await dueno.query(`DELETE FROM contadores WHERE organizacion_id = $1 AND clave = 'nro_venta'`, [SUR]);
      await dueno.query(`UPDATE organizaciones SET configuracion = configuracion - 'ventas' WHERE id IN ($1, $2)`, [NORTE, SUR]);
      await dueno.query(`DELETE FROM auditoria WHERE creado_en >= $1 AND entidad IN ('venta', 'medio_pago', 'organizacion', 'orden')`, [inicio]);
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
  describe('Permisos', () => {
    it('sin ventas.ver no se listan ni se ven ventas (403)', async () => {
      await api().get('/api/ventas').set('Cookie', clinico).expect(403);
      await api().get(`/api/ventas/${VENTA_SEMILLA}`).set('Cookie', clinico).expect(403);
    });

    it('la vendedora vende y cobra, pero no anula ni administra medios de pago', async () => {
      await api().get('/api/ventas').set('Cookie', vendedora).expect(200);
      await anular(vendedora, VENTA_SEMILLA).expect(403);
      await api().get('/api/medios-pago').set('Cookie', vendedora).expect(403);
      await api().post('/api/medios-pago').set('Cookie', vendedora).send({ nombre: 'No debería' }).expect(403);
    });

    it('vender y cobrar exigen la sucursal activa', async () => {
      const r = await vender(vendedora, { lineas: [{ tipo: 'servicio', descripcion: 'Ajuste', cantidad: 1, precio: '10' }] }, null);
      expect(r.status).toBe(400);
      expect(r.body.message).toMatch(/sucursal/i);
    });

    it('vender cristales exige el permiso del cotizador', async () => {
      const r = await vender(sinCotizador, { lineas: [{ tipo: 'cristal', materialId: MATERIAL_BLANCO, od: { esfera: '-1.00' } }] });
      expect(r.status).toBe(403);
    });
  });

  // ---------------------------------------------------------------------------
  describe('Registrar una venta', () => {
    it('venta directa: descuenta el stock de la sucursal activa con un movimiento de la venta', async () => {
      const antes = await stock(MONTURA);
      const r = await vender(vendedora, { lineas: [{ tipo: 'producto', varianteId: MONTURA, cantidad: 2 }] });
      expect(r.status).toBe(201);
      expect(r.body.total).toBe(700);
      expect(r.body.saldo).toBe(700);
      expect(r.body.estado).toBe('vigente');
      expect(r.body.vendedor.nombre).toBe('Vendedora Demo');
      expect(r.body.lineas[0]).toMatchObject({ tipo: 'producto', cantidad: 2, precio_unitario: 350, subtotal: 700, codigo_interno: 'NT-000001' });
      expect(await stock(MONTURA)).toBe(antes - 2);
      const mov = await dueno.query('SELECT tipo, cantidad, sucursal_id, motivo FROM movimientos_stock WHERE venta_id = $1', [r.body.id]);
      expect(mov.rows).toEqual([{ tipo: 'salida', cantidad: -2, sucursal_id: CENTRAL, motivo: `Venta ${r.body.numero}` }]);
    });

    it('solo cristal: una línea por ojo con el precio de la tarifa y sin tocar el stock', async () => {
      const movimientos = (await dueno.query('SELECT count(*)::int AS n FROM movimientos_stock')).rows[0].n;
      const r = await vender(vendedora, {
        pacienteId: MARIA,
        lineas: [{ tipo: 'cristal', materialId: MATERIAL_BLANCO, medidaId: MEDIDA_MARIA, od: { esfera: '+2.25', cilindro: '-0.75', eje: '90' }, oi: { esfera: '1.25' } }],
      });
      expect(r.status).toBe(201);
      expect(r.body.paciente.id).toBe(MARIA);
      expect(r.body.lineas.map((l: { ojo: string; precio_unitario: number }) => [l.ojo, l.precio_unitario])).toEqual([
        ['OD', 150],
        ['OI', 100],
      ]);
      expect(r.body.lineas[0]).toMatchObject({ tipo: 'cristal', esfera: 2.25, cilindro: -0.75, eje: 90, medida_id: MEDIDA_MARIA });
      expect(r.body.lineas[1]).toMatchObject({ esfera: 1.25, cilindro: null, eje: null });
      expect(r.body.total).toBe(250);
      expect((await dueno.query('SELECT count(*)::int AS n FROM movimientos_stock')).rows[0].n).toBe(movimientos);
    });

    it('cristal sin tarifa para la medida → 400 en el ojo de esa línea', async () => {
      const r = await vender(vendedora, { lineas: [{ tipo: 'cristal', materialId: MATERIAL_SIN_TARIFAS, od: { esfera: '-1.00' } }] });
      expect(r.status).toBe(400);
      expect(r.body.errores[0].campo).toBe('lineas.0.od');
    });

    it('la medida debe ser del paciente de la venta', async () => {
      const r = await vender(vendedora, {
        pacienteId: ANA,
        lineas: [{ tipo: 'cristal', materialId: MATERIAL_BLANCO, medidaId: MEDIDA_MARIA, od: { esfera: '-1.00' } }],
      });
      expect(r.status).toBe(400);
      expect(r.body.errores[0].campo).toBe('lineas.0.medidaId');
    });

    it('por pedido (lentes de contacto): se vende sin stock y no mueve inventario', async () => {
      const r = await vender(vendedora, { lineas: [{ tipo: 'producto', varianteId: LENTE_CONTACTO, cantidad: 3 }] });
      expect(r.status).toBe(201);
      expect(r.body.lineas[0]).toMatchObject({ tipo: 'por_pedido', cantidad: 3, precio_unitario: 150 });
      const mov = await dueno.query('SELECT count(*)::int AS n FROM movimientos_stock WHERE venta_id = $1', [r.body.id]);
      expect(mov.rows[0].n).toBe(0);
    });

    it('el precio lo decide el servidor: no se acepta un precio para productos ni cristales', async () => {
      const r = await vender(vendedora, { lineas: [{ tipo: 'producto', varianteId: ESTUCHE, cantidad: 1, precio: '1.00' }] });
      // El campo se ignora para productos: la línea sale con el precio de la variante.
      expect(r.status).toBe(201);
      expect(r.body.lineas[0].precio_unitario).toBe(25);
    });

    it('servicio con precio libre y venta mixta (producto + cristal + servicio)', async () => {
      const r = await vender(vendedora, {
        pacienteId: ANA,
        lineas: [
          { tipo: 'producto', varianteId: ESTUCHE, cantidad: 2 },
          { tipo: 'cristal', materialId: MATERIAL_BLANCO, od: { esfera: '-1.00' } },
          { tipo: 'servicio', descripcion: '  Ajuste   de montura ', cantidad: 1, precio: '15,50' },
        ],
      });
      expect(r.status).toBe(201);
      expect(r.body.lineas.map((l: { tipo: string; subtotal: number }) => [l.tipo, l.subtotal])).toEqual([
        ['producto', 50],
        ['cristal', 100],
        ['servicio', 15.5],
      ]);
      expect(r.body.lineas[2].descripcion).toBe('Ajuste de montura');
      expect(r.body.total).toBe(165.5);
    });

    it('sin stock suficiente → 409 con el disponible y no se guarda nada', async () => {
      const ventasAntes = (await dueno.query('SELECT count(*)::int AS n FROM ventas')).rows[0].n;
      const r = await vender(vendedora, {
        lineas: [
          { tipo: 'producto', varianteId: MONTURA_UNA, cantidad: 1 },
          { tipo: 'producto', varianteId: MONTURA_UNA, cantidad: 1 },
        ],
      });
      expect(r.status).toBe(409);
      expect(r.body.disponible).toBe(1);
      expect((await dueno.query('SELECT count(*)::int AS n FROM ventas')).rows[0].n).toBe(ventasAntes);
      expect(await stock(MONTURA_UNA)).toBe(1);
    });

    it('validaciones: sin líneas, paciente desactivado, producto o medio de otra óptica', async () => {
      expect((await vender(vendedora, { lineas: [] })).status).toBe(400);
      const inactivo = await vender(vendedora, { pacienteId: ROSA_INACTIVA, lineas: [{ tipo: 'servicio', descripcion: 'X', cantidad: 1, precio: '5' }] });
      expect(inactivo.status).toBe(400);
      expect(inactivo.body.errores[0].campo).toBe('pacienteId');
      const ajeno = await vender(vendedora, { lineas: [{ tipo: 'producto', varianteId: VARIANTE_SUR, cantidad: 1 }] });
      expect(ajeno.status).toBe(400);
      expect(ajeno.body.errores[0].campo).toBe('lineas.0.varianteId');
      const medio = await vender(vendedora, {
        lineas: [{ tipo: 'servicio', descripcion: 'X', cantidad: 1, precio: '5' }],
        pagos: [{ medioPagoId: EFECTIVO_SUR, monto: '5' }],
      });
      expect(medio.status).toBe(400);
      expect(medio.body.errores[0].campo).toBe('pagos.0.medioPagoId');
    });

    it('numeración correlativa por óptica con el prefijo de la configuración', async () => {
      await configurarPrefijo('VT-');
      const a = await vender(vendedora, { lineas: [{ tipo: 'servicio', descripcion: 'Uno', cantidad: 1, precio: '1' }] });
      const b = await vender(vendedora, { lineas: [{ tipo: 'servicio', descripcion: 'Dos', cantidad: 1, precio: '1' }] });
      expect(a.body.numero).toMatch(/^VT-\d{6}$/);
      expect(Number(b.body.numero.slice(3))).toBe(Number(a.body.numero.slice(3)) + 1);
      await configurarPrefijo(null);
      const c = await vender(vendedora, { lineas: [{ tipo: 'servicio', descripcion: 'Tres', cantidad: 1, precio: '1' }] });
      expect(c.body.numero).toMatch(/^\d{6}$/);
      // Sur empieza su propia numeración.
      const sur = await vender(adminSur, { lineas: [{ tipo: 'servicio', descripcion: 'Sur', cantidad: 1, precio: '1' }] }, SUCURSAL_SUR);
      expect(sur.status).toBe(201);
      expect(sur.body.numero).toBe('000001');
    });
  });

  // ---------------------------------------------------------------------------
  describe('Anticipo y saldo', () => {
    let ventaId: string;

    it('anticipo al registrar (en dos medios) y saldo calculado', async () => {
      const r = await vender(vendedora, {
        pacienteId: ANA,
        lineas: [{ tipo: 'producto', varianteId: MONTURA, cantidad: 1 }],
        pagos: [
          { medioPagoId: EFECTIVO, monto: '100' },
          { medioPagoId: QR, monto: '50.00' },
        ],
      });
      expect(r.status).toBe(201);
      ventaId = r.body.id;
      expect(r.body.pagado).toBe(150);
      expect(r.body.saldo).toBe(200);
      expect(r.body.pagos).toHaveLength(2);
      expect(r.body.pagos[0]).toMatchObject({ tipo: 'pago', monto: 100, medio_pago: 'Efectivo (ejemplo)', sucursal: 'Sucursal Central', usuario: 'Vendedora Demo' });
    });

    it('el anticipo no puede superar el total', async () => {
      const r = await vender(vendedora, { lineas: [{ tipo: 'servicio', descripcion: 'X', cantidad: 1, precio: '10' }], pagos: [{ medioPagoId: EFECTIVO, monto: '10.01' }] });
      expect(r.status).toBe(400);
      expect(r.body.errores[0].campo).toBe('pagos');
    });

    it('un pago mayor que el saldo se rechaza; cero también', async () => {
      const r = await pagar(vendedora, ventaId, { medioPagoId: EFECTIVO, monto: '200.01' });
      expect(r.status).toBe(400);
      expect(r.body.errores[0].campo).toBe('monto');
      expect((await pagar(vendedora, ventaId, { medioPagoId: EFECTIVO, monto: '0' })).status).toBe(400);
    });

    it('dos cobros del saldo a la vez: solo uno pasa (la base bloquea la venta)', async () => {
      const [a, b] = await Promise.all([
        pagar(vendedora, ventaId, { medioPagoId: EFECTIVO, monto: '200' }),
        pagar(adminNorte, ventaId, { medioPagoId: QR, monto: '200' }),
      ]);
      expect([a.status, b.status].sort()).toEqual([201, 400]);
      const ficha = await api().get(`/api/ventas/${ventaId}`).set('Cookie', vendedora).expect(200);
      expect(ficha.body.pagado).toBe(350);
      expect(ficha.body.saldo).toBe(0);
    });

    it('una venta pagada no admite más pagos (409) y figura en el filtro "pagadas"', async () => {
      const r = await pagar(vendedora, ventaId, { medioPagoId: EFECTIVO, monto: '1' });
      expect(r.status).toBe(409);
      const pagadas = await api().get('/api/ventas?saldo=pagadas&tamano=100').set('Cookie', vendedora).expect(200);
      expect(pagadas.body.datos.map((v: { id: string }) => v.id)).toContain(ventaId);
      const conSaldo = await api().get('/api/ventas?saldo=con_saldo&tamano=100').set('Cookie', vendedora).expect(200);
      expect(conSaldo.body.datos.map((v: { id: string }) => v.id)).not.toContain(ventaId);
      expect(conSaldo.body.datos.map((v: { id: string }) => v.id)).toContain(VENTA_SEMILLA);
    });

    it('la base impide pagar de más aunque se salte la API', async () => {
      await dueno.query('BEGIN');
      try {
        await dueno.query(`SELECT set_config('app.organizacion_actual', $1, true)`, [NORTE]);
        await expect(
          dueno.query(
            `INSERT INTO pagos (organizacion_id, venta_id, sucursal_id, usuario_id, medio_pago_id, monto)
             VALUES ($1, $2, $3, 'a0000000-0000-4000-8000-0000000000a2', $4, 101)`,
            [NORTE, VENTA_SEMILLA, CENTRAL, EFECTIVO],
          ),
        ).rejects.toMatchObject({ code: 'NX004' });
      } finally {
        await dueno.query('ROLLBACK');
      }
    });
  });

  // ---------------------------------------------------------------------------
  describe('Anulación', () => {
    it('anula con motivo: devuelve el stock, revierte cada pago y no borra nada', async () => {
      const antes = await stock(ESTUCHE);
      const v = await vender(vendedora, {
        lineas: [
          { tipo: 'producto', varianteId: ESTUCHE, cantidad: 3 },
          { tipo: 'servicio', descripcion: 'Limpieza', cantidad: 1, precio: '25' },
        ],
        pagos: [{ medioPagoId: EFECTIVO, monto: '60' }],
      });
      expect(v.status).toBe(201);
      await pagar(vendedora, v.body.id, { medioPagoId: QR, monto: '40' }).expect(201);
      expect(await stock(ESTUCHE)).toBe(antes - 3);

      expect((await api().post(`/api/ventas/${v.body.id}/anular`).set('Cookie', adminNorte).send({ motivo: ' ' })).status).toBe(400);
      const r = await anular(adminNorte, v.body.id, 'El cliente desistió');
      expect(r.status).toBe(201);
      expect(r.body.estado).toBe('anulada');
      expect(r.body.anulacion).toMatchObject({ motivo: 'El cliente desistió', por: 'Administradora Demo Norte' });
      expect(r.body.saldo).toBe(0);
      expect(r.body.pagado).toBe(0);
      expect(r.body.pagos.map((p: { tipo: string; monto: number }) => [p.tipo, p.monto])).toEqual([
        ['pago', 60],
        ['pago', 40],
        ['reversion', -60],
        ['reversion', -40],
      ]);
      // Cada reversión apunta a su pago y queda en la sucursal donde se cobró (caja de H9).
      const rev = await dueno.query(
        `SELECT r.sucursal_id, r.medio_pago_id, p.medio_pago_id AS medio_original FROM pagos r JOIN pagos p ON p.id = r.pago_revertido_id WHERE r.venta_id = $1`,
        [v.body.id],
      );
      expect(rev.rows).toHaveLength(2);
      for (const f of rev.rows) {
        expect(f.sucursal_id).toBe(CENTRAL);
        expect(f.medio_pago_id).toBe(f.medio_original);
      }
      expect(await stock(ESTUCHE)).toBe(antes);
      const mov = await dueno.query('SELECT tipo, cantidad FROM movimientos_stock WHERE venta_id = $1 ORDER BY creado_en', [v.body.id]);
      expect(mov.rows).toEqual([
        { tipo: 'salida', cantidad: -3 },
        { tipo: 'entrada', cantidad: 3 },
      ]);
      // Sigue en la base y en el listado de anuladas.
      expect((await dueno.query('SELECT count(*)::int AS n FROM venta_lineas WHERE venta_id = $1', [v.body.id])).rows[0].n).toBe(2);
      const anuladas = await api().get('/api/ventas?estado=anuladas&tamano=100').set('Cookie', adminNorte).expect(200);
      expect(anuladas.body.datos.map((x: { id: string }) => x.id)).toContain(v.body.id);

      // No se anula dos veces, ni se cobra una venta anulada.
      expect((await anular(adminNorte, v.body.id)).status).toBe(409);
      expect((await pagar(vendedora, v.body.id, { medioPagoId: EFECTIVO, monto: '1' })).status).toBe(409);

      const audit = await dueno.query(`SELECT detalle FROM auditoria WHERE entidad = 'venta' AND entidad_id = $1 AND accion = 'anular'`, [v.body.id]);
      expect(audit.rows[0].detalle).toMatchObject({ motivo: 'El cliente desistió', unidades_devueltas: 3, pagos_revertidos: 2, monto_revertido: '100.00' });
    });

    it('nalux_app no puede borrar ventas, líneas ni pagos', async () => {
      const r = await dueno.query(
        `SELECT t, has_table_privilege('nalux_app', t, 'DELETE') AS borra FROM unnest(ARRAY['ventas', 'venta_lineas', 'pagos', 'medios_pago']) AS t`,
      );
      expect(r.rows.every((f) => f.borra === false)).toBe(true);
      const total = await dueno.query(`SELECT has_column_privilege('nalux_app', 'ventas', 'total', 'UPDATE') AS cambia`);
      expect(total.rows[0].cambia).toBe(false);
    });

    it('la base exige que el total sea la suma de las líneas', async () => {
      await dueno.query('BEGIN');
      try {
        await dueno.query(`SELECT set_config('app.organizacion_actual', $1, true)`, [NORTE]);
        await dueno.query(
          `INSERT INTO ventas (organizacion_id, numero, sucursal_id, vendedor_id, total) VALUES ($1, $2, $3, 'a0000000-0000-4000-8000-0000000000a1', 10)`,
          [NORTE, `PRUEBA-${sufijo}`, CENTRAL],
        );
        await expect(dueno.query('SET CONSTRAINTS ALL IMMEDIATE')).rejects.toMatchObject({ code: 'NX005' });
      } finally {
        await dueno.query('ROLLBACK');
      }
    });
  });

  // ---------------------------------------------------------------------------
  describe('Listado y visibilidad', () => {
    it('busca por número o por paciente sin tildes', async () => {
      const r = await api().get('/api/ventas?busqueda=maria&tamano=100').set('Cookie', vendedora).expect(200);
      expect(r.body.datos.length).toBeGreaterThan(0);
      expect(r.body.datos.every((v: { paciente: string }) => v.paciente === 'María Demo')).toBe(true);
      const semilla = await api().get('/api/ventas?busqueda=000001&tamano=100').set('Cookie', vendedora).expect(200);
      expect(semilla.body.datos.map((v: { id: string }) => v.id)).toContain(VENTA_SEMILLA);
    });

    it('quien no es administrador general solo ve las ventas de sus sucursales', async () => {
      const lista = await api().get('/api/ventas').set('Cookie', soloCampana).expect(200);
      expect(lista.body.total).toBe(0);
      await api().get(`/api/ventas/${VENTA_SEMILLA}`).set('Cookie', soloCampana).expect(404);
    });
  });

  // ---------------------------------------------------------------------------
  describe('Medios de pago (catálogo)', () => {
    it('crear, renombrar, no repetir y desactivar (un medio inactivo no se usa)', async () => {
      const c = await api().post('/api/medios-pago').set('Cookie', adminNorte).send({ nombre: `Transferencia ${sufijo}` });
      expect(c.status).toBe(201);
      const repetido = await api().post('/api/medios-pago').set('Cookie', adminNorte).send({ nombre: `transferencia ${sufijo}` });
      expect(repetido.status).toBe(409);
      const e = await api().patch(`/api/medios-pago/${c.body.id}`).set('Cookie', adminNorte).send({ nombre: `Transf. bancaria ${sufijo}` });
      expect(e.body.nombre).toBe(`Transf. bancaria ${sufijo}`);
      await api().patch(`/api/medios-pago/${c.body.id}/estado`).set('Cookie', adminNorte).send({ activo: false }).expect(200);
      const opciones = await api().get('/api/ventas/opciones').set('Cookie', vendedora).expect(200);
      expect(opciones.body.mediosPago.map((m: { id: string }) => m.id)).not.toContain(c.body.id);
      const r = await vender(vendedora, { lineas: [{ tipo: 'servicio', descripcion: 'X', cantidad: 1, precio: '5' }], pagos: [{ medioPagoId: c.body.id, monto: '5' }] });
      expect(r.status).toBe(400);
    });
  });

  // ---------------------------------------------------------------------------
  describe('Aislamiento Norte/Sur', () => {
    it('Sur no lee, no cuenta, no cobra ni anula ventas de Norte', async () => {
      const lista = await api().get('/api/ventas?tamano=100').set('Cookie', adminSur).expect(200);
      expect(lista.body.datos.map((v: { id: string }) => v.id)).not.toContain(VENTA_SEMILLA);
      expect(lista.body.datos.every((v: { sucursal: string }) => v.sucursal === 'Sucursal Única')).toBe(true);
      await api().get(`/api/ventas/${VENTA_SEMILLA}`).set('Cookie', adminSur).expect(404);
      expect((await pagar(adminSur, VENTA_SEMILLA, { medioPagoId: EFECTIVO_SUR, monto: '1' }, SUCURSAL_SUR)).status).toBe(404);
      expect((await anular(adminSur, VENTA_SEMILLA)).status).toBe(404);
      const medios = await api().get('/api/medios-pago?tamano=100').set('Cookie', adminSur).expect(200);
      expect(medios.body.datos.map((m: { id: string }) => m.id)).toEqual([EFECTIVO_SUR]);
      await api().patch(`/api/medios-pago/${EFECTIVO}`).set('Cookie', adminSur).send({ nombre: 'Robado' }).expect(404);
    });

    it('Sur no vende a un paciente de Norte ni Norte a uno de Sur', async () => {
      const r = await vender(adminSur, { pacienteId: ANA, lineas: [{ tipo: 'servicio', descripcion: 'X', cantidad: 1, precio: '1' }] }, SUCURSAL_SUR);
      expect(r.status).toBe(400);
      const n = await vender(adminNorte, { pacienteId: PACIENTE_SUR, lineas: [{ tipo: 'servicio', descripcion: 'X', cantidad: 1, precio: '1' }] });
      expect(n.status).toBe(400);
    });
  });
});
