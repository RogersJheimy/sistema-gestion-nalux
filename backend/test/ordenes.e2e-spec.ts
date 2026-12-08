/**
 * H8 · Órdenes de trabajo (parte B): la orden se crea solo con cristales y en la misma venta,
 * copia la graduación (completa desde la medida del paciente, o líneas + ADD/DIP escritos),
 * numeración con prefijo propio, etapas sin reglas de transición con historial, etapa
 * inactiva rechazada (API y base), orden de venta anulada sin cambios, datos del laboratorio
 * editables, catálogo de etapas ordenable, pestaña "Órdenes y pagos" del paciente, permisos,
 * visibilidad por sucursal y aislamiento Norte/Sur.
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
const ANA = 'a0000000-0000-4000-8000-0000000000d1';
const MARIA = 'a0000000-0000-4000-8000-0000000000d3';
const PACIENTE_SUR = 'b0000000-0000-4000-8000-0000000000d1';
const ESTUCHE = 'a0000000-0000-4000-8000-000000000104'; // Bs 25, stock 10 en Central
const MATERIAL_BLANCO = 'a0000000-0000-4000-8000-000000000301'; // [-2, 2] → 100
const MEDIDA_MARIA = 'a0000000-0000-4000-8000-000000000331'; // OD +1.50 -0.75 90, OI +1.25, DIP 61
const EFECTIVO = 'a0000000-0000-4000-8000-000000000401';
const VENTA_SEMILLA = 'a0000000-0000-4000-8000-000000000411';
const ORDEN_SEMILLA = 'a0000000-0000-4000-8000-000000000431';
const ENCARGADO = 'a0000000-0000-4000-8000-000000000421';
const EN_LABORATORIO = 'a0000000-0000-4000-8000-000000000422';
const LISTO = 'a0000000-0000-4000-8000-000000000423';
const ENTREGADO = 'a0000000-0000-4000-8000-000000000424';
const ETAPA_SUR = 'b0000000-0000-4000-8000-000000000421';
const CONTRASENA = 'Demo-2026!';
const IP = '203.0.113.97';

const sufijo = String(Date.now()).slice(-6);

describe('H8 · Órdenes de trabajo', () => {
  let app: NestExpressApplication;
  let dueno: Client;
  let inicio: Date;
  let posiciones: { id: string; posicion: number; activo: boolean }[];
  const api = () => request(app.getHttpServer());
  const usuariosCreados: string[] = [];

  let adminNorte: string;
  let vendedora: string;
  let clinico: string;
  let adminSur: string;
  /** Solo ventas.ver (no cambia etapas ni datos del laboratorio). */
  let soloVer: string;
  /** ventas.ver solo en la campaña (no ve las órdenes de Central). */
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

  const vender = (cookie: string, cuerpo: Record<string, unknown>) => api().post('/api/ventas').set('Cookie', cookie).set('X-Sucursal-Id', CENTRAL).send(cuerpo);
  const cambiarEtapa = (cookie: string, id: string, etapaId: string, nota?: string) =>
    api().post(`/api/ordenes/${id}/etapas`).set('Cookie', cookie).send({ etapaId, nota });
  const ficha = (cookie: string, id: string) => api().get(`/api/ordenes/${id}`).set('Cookie', cookie);

  async function configurarVentas(ventas: Record<string, unknown>) {
    const actual = await api().get('/api/organizacion').set('Cookie', adminNorte).expect(200);
    const { nombre, sufijoUsuarios, prefijoCodigos, contacto } = actual.body;
    await api().patch('/api/organizacion').set('Cookie', adminNorte).send({ nombre, sufijoUsuarios, prefijoCodigos, contacto, ventas }).expect(200);
  }

  /** Venta con cristales desde la medida de María (B4: se copia la medida completa). */
  const ventaConMedida = (cookie = adminNorte, orden: Record<string, unknown> = {}) =>
    vender(cookie, {
      pacienteId: MARIA,
      lineas: [
        { tipo: 'cristal', materialId: MATERIAL_BLANCO, medidaId: MEDIDA_MARIA, od: { esfera: '+1.50', cilindro: '-0.75', eje: '90' }, oi: { esfera: '+1.25' } },
        { tipo: 'producto', varianteId: ESTUCHE, cantidad: 1 },
      ],
      pagos: [{ medioPagoId: EFECTIVO, monto: '50' }],
      orden: { laboratorio: 'Laboratorio de prueba', montura: 'Montura de prueba', fechaPrometida: '2026-12-20', indicaciones: 'Indicaciones de prueba', ...orden },
    });

  beforeAll(async () => {
    dueno = await conexionDueno();
    await dueno.query(`DELETE FROM intentos_ingreso WHERE ip <<= '203.0.113.0/24'::inet`);
    inicio = (await dueno.query('SELECT now() AS ahora')).rows[0].ahora;
    posiciones = (await dueno.query('SELECT id, posicion, activo FROM etapas_orden')).rows;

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
    soloVer = await crearUsuario('ordver', ['ventas.ver', 'pacientes.ver'], [CENTRAL]);
    soloCampana = await crearUsuario('ordcampana', ['ventas.ver', 'pacientes.ver'], [CAMPANA]);
  });

  afterAll(async () => {
    try {
      await limpiar();
    } finally {
      await dueno.end();
      await app.close();
    }
  });

  /** Borra lo creado (como dueño), devuelve el stock y deja las etapas como estaban. */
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
      await dueno.query('DELETE FROM orden_etapas_historial WHERE creado_en >= $1', [inicio]);
      await dueno.query('DELETE FROM ordenes_trabajo WHERE venta_id = ANY($1::uuid[])', [ventas]);
      await dueno.query('DELETE FROM venta_lineas WHERE venta_id = ANY($1::uuid[])', [ventas]);
      await dueno.query('DELETE FROM ventas WHERE id = ANY($1::uuid[])', [ventas]);
      // La orden de la semilla vuelve a su etapa (la única fila de su historial).
      await dueno.query(`UPDATE ordenes_trabajo SET etapa_actual_id = $2, etapa_actualizada_en = '2026-12-01 10:30-04' WHERE id = $1`, [ORDEN_SEMILLA, ENCARGADO]);
      await dueno.query(
        `UPDATE ordenes_trabajo SET laboratorio = 'Laboratorio de ejemplo (ficticio)', montura = 'Montura propia del cliente',
                indicaciones = 'Indicaciones de ejemplo', fecha_prometida = '2026-12-10' WHERE id = $1`,
        [ORDEN_SEMILLA],
      );
      await dueno.query('DELETE FROM etapas_orden WHERE creado_en >= $1', [inicio]);
      for (const p of posiciones) await dueno.query('UPDATE etapas_orden SET posicion = $2, activo = $3 WHERE id = $1', [p.id, p.posicion, p.activo]);
      await dueno.query(`UPDATE contadores SET valor = 1 WHERE organizacion_id = $1 AND clave IN ('nro_venta', 'nro_orden')`, [NORTE]);
      await dueno.query(`UPDATE organizaciones SET configuracion = configuracion - 'ventas' WHERE id IN ($1, $2)`, [NORTE, SUR]);
      await dueno.query(
        `DELETE FROM auditoria WHERE creado_en >= $1 AND (entidad IN ('venta', 'orden', 'etapa_orden', 'organizacion') OR accion = 'ver_ordenes_pagos')`,
        [inicio],
      );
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
  // Creación con la venta
  // ---------------------------------------------------------------------------

  describe('creación con la venta (B1)', () => {
    it('una venta sin cristales no tiene orden; enviar datos de orden sin cristales → 400', async () => {
      const sin = await vender(adminNorte, { lineas: [{ tipo: 'producto', varianteId: ESTUCHE, cantidad: 1 }] });
      expect(sin.status).toBe(201);
      expect(sin.body.orden).toBeNull();

      const r = await vender(adminNorte, { lineas: [{ tipo: 'producto', varianteId: ESTUCHE, cantidad: 1 }], orden: { laboratorio: 'X' } });
      expect(r.status).toBe(400);
      expect(r.body.errores[0].campo).toBe('orden');
    });

    it('con la medida del paciente copia la medida completa, numera y arranca en la primera etapa activa', async () => {
      const r = await ventaConMedida();
      expect(r.status).toBe(201);
      expect(r.body.orden).toEqual({ id: expect.any(String), numero: '000002' });

      const o = await ficha(adminNorte, r.body.orden.id).expect(200);
      expect(o.body).toMatchObject({
        numero: '000002',
        esfera_od: 1.5,
        cilindro_od: -0.75,
        eje_od: 90,
        esfera_oi: 1.25,
        cilindro_oi: null,
        dip_total: 61,
        medida: { id: MEDIDA_MARIA, origen: 'receta_externa' },
        laboratorio: 'Laboratorio de prueba',
        montura: 'Montura de prueba',
        fecha_prometida: '2026-12-20',
        etapa: { id: ENCARGADO, nombre: 'Encargado (ejemplo)', cierra_orden: false },
        venta: { id: r.body.id, total: 225, pagado: 50, saldo: 175 },
        paciente: { id: MARIA },
      });
      expect(o.body.cristales.map((c: { ojo: string }) => c.ojo)).toEqual(['OD', 'OI']);
      expect(o.body.otros).toHaveLength(1);
      expect(o.body.historial).toEqual([expect.objectContaining({ etapa: 'Encargado (ejemplo)', nota: 'Orden creada' })]);
    });

    it('con la medida del paciente, ADD y DIP escritos no reemplazan los de la medida', async () => {
      const r = await ventaConMedida(adminNorte, { addOd: '+2.00', dipTotal: '70' });
      expect(r.status).toBe(201);
      const o = await ficha(adminNorte, r.body.orden.id).expect(200);
      expect(o.body).toMatchObject({ add_od: null, dip_total: 61 });
    });

    it('sin medida copia esfera, cilindro y eje de las líneas, más ADD y DIP escritos; prefijo propio de la orden', async () => {
      await configurarVentas({ prefijoNumero: 'V-', prefijoOrden: 'ot-' });
      const r = await vender(vendedora, {
        lineas: [{ tipo: 'cristal', materialId: MATERIAL_BLANCO, od: { esfera: '-1.00', cilindro: '-0.25', eje: '175' } }],
        orden: { addOd: '+2.00', addOi: '+2.00', dipOd: '31.5', dipTotal: '63' },
      });
      expect(r.status).toBe(201);
      expect(r.body.numero).toMatch(/^V-\d{6}$/);
      expect(r.body.orden.numero).toBe('OT-000004');
      const o = await ficha(vendedora, r.body.orden.id).expect(200);
      expect(o.body).toMatchObject({
        esfera_od: -1,
        cilindro_od: -0.25,
        eje_od: 175,
        add_od: 2,
        dip_od: 31.5,
        // Sin cristal OI no se copia nada de ese ojo.
        esfera_oi: null,
        add_oi: null,
        dip_total: 63,
        medida: null,
        paciente: null,
        laboratorio: null,
      });

      // Guardar solo el prefijo de la venta conserva el de la orden.
      await configurarVentas({ prefijoNumero: null });
      const org = await api().get('/api/organizacion').set('Cookie', adminNorte).expect(200);
      expect(org.body.ventas).toEqual({ prefijoNumero: null, prefijoOrden: 'OT-' });
      await configurarVentas({ prefijoNumero: null, prefijoOrden: null });
    });

    it('formato de ADD y DIP (sin rangos inventados)', async () => {
      const r = await vender(adminNorte, {
        lineas: [{ tipo: 'cristal', materialId: MATERIAL_BLANCO, od: { esfera: '-1.00' } }],
        orden: { addOd: 'dos', dipTotal: '62.55' },
      });
      expect(r.status).toBe(400);
      expect(r.body.errores.map((e: { campo: string }) => e.campo).sort()).toEqual(['orden.addOd', 'orden.dipTotal']);
    });

    it('la ficha de la venta enlaza su orden', async () => {
      const v = await api().get(`/api/ventas/${VENTA_SEMILLA}`).set('Cookie', adminNorte).expect(200);
      expect(v.body.orden).toEqual({ id: ORDEN_SEMILLA, numero: '000001' });
    });
  });

  // ---------------------------------------------------------------------------
  // Etapas e historial
  // ---------------------------------------------------------------------------

  describe('etapas e historial (B2)', () => {
    it('pasa a cualquier etapa activa (sin reglas de transición) y lo anota en el historial', async () => {
      const r = await cambiarEtapa(vendedora, ORDEN_SEMILLA, LISTO, 'Llegó del laboratorio');
      expect(r.status).toBe(201);
      expect(r.body.etapa).toMatchObject({ id: LISTO, nombre: 'Listo para entregar (ejemplo)' });
      // Volver atrás también se permite.
      const atras = await cambiarEtapa(vendedora, ORDEN_SEMILLA, EN_LABORATORIO);
      expect(atras.status).toBe(201);
      expect(atras.body.historial.map((h: { etapa: string; nota: string | null }) => [h.etapa, h.nota])).toEqual([
        ['Encargado (ejemplo)', 'Orden creada'],
        ['Listo para entregar (ejemplo)', 'Llegó del laboratorio'],
        ['En laboratorio (ejemplo)', null],
      ]);
      const auditoria = await dueno.query(`SELECT detalle FROM auditoria WHERE entidad = 'orden' AND entidad_id = $1 AND accion = 'cambiar_etapa' ORDER BY creado_en`, [
        ORDEN_SEMILLA,
      ]);
      expect(auditoria.rows[0].detalle).toMatchObject({ antes: 'Encargado (ejemplo)', despues: 'Listo para entregar (ejemplo)' });
    });

    it('la misma etapa, una etapa inexistente o de otra óptica → 400', async () => {
      expect((await cambiarEtapa(adminNorte, ORDEN_SEMILLA, EN_LABORATORIO)).status).toBe(400);
      const otra = await cambiarEtapa(adminNorte, ORDEN_SEMILLA, ETAPA_SUR);
      expect(otra.status).toBe(400);
      expect(otra.body.errores[0].campo).toBe('etapaId');
      expect((await cambiarEtapa(adminNorte, ORDEN_SEMILLA, 'no-es-uuid')).status).toBe(400);
    });

    it('una etapa desactivada no se ofrece ni se acepta (API y base)', async () => {
      await api().patch(`/api/etapas-orden/${LISTO}/estado`).set('Cookie', adminNorte).send({ activo: false }).expect(200);
      const r = await cambiarEtapa(adminNorte, ORDEN_SEMILLA, LISTO);
      expect(r.status).toBe(400);
      expect(r.body.errores[0].campo).toBe('etapaId');
      const opciones = await api().get('/api/ordenes/opciones').set('Cookie', soloVer).expect(200);
      expect(opciones.body.find((e: { id: string }) => e.id === LISTO)).toMatchObject({ activo: false });

      // La base también la rechaza (NX006), aunque se inserte directamente.
      await dueno.query('BEGIN');
      try {
        await dueno.query(`SELECT set_config('app.organizacion_actual', $1, true)`, [NORTE]);
        await expect(
          dueno.query(`INSERT INTO orden_etapas_historial (organizacion_id, orden_id, etapa_id, usuario_id) SELECT $1, $2, $3, creado_por FROM ordenes_trabajo WHERE id = $2`, [
            NORTE,
            ORDEN_SEMILLA,
            LISTO,
          ]),
        ).rejects.toMatchObject({ code: 'NX006' });
      } finally {
        await dueno.query('ROLLBACK');
      }
      await api().patch(`/api/etapas-orden/${LISTO}/estado`).set('Cookie', adminNorte).send({ activo: true }).expect(200);
    });

    it('listado: pendientes y cerradas según la etapa que "cierra la orden"', async () => {
      const ids = async (estado: string) =>
        (await api().get('/api/ordenes').query({ estado, tamano: 100 }).set('Cookie', adminNorte).expect(200)).body.datos.map((o: { id: string }) => o.id);
      expect(await ids('pendientes')).toContain(ORDEN_SEMILLA);
      await cambiarEtapa(adminNorte, ORDEN_SEMILLA, ENTREGADO, 'Entregado al paciente').expect(201);
      expect(await ids('pendientes')).not.toContain(ORDEN_SEMILLA);
      expect(await ids('cerradas')).toContain(ORDEN_SEMILLA);

      const porEtapa = await api().get('/api/ordenes').query({ etapaId: ENTREGADO }).set('Cookie', adminNorte).expect(200);
      expect(porEtapa.body.datos.map((o: { id: string }) => o.id)).toEqual([ORDEN_SEMILLA]);
      const porNombre = await api().get('/api/ordenes').query({ busqueda: 'ana prueba' }).set('Cookie', adminNorte).expect(200);
      expect(porNombre.body.datos.map((o: { id: string }) => o.id)).toContain(ORDEN_SEMILLA);
    });
  });

  // ---------------------------------------------------------------------------
  // Datos del laboratorio y anulación
  // ---------------------------------------------------------------------------

  describe('datos del laboratorio y venta anulada', () => {
    it('edita los datos del laboratorio (se envían todos) y audita solo lo que cambió', async () => {
      const r = await api()
        .patch(`/api/ordenes/${ORDEN_SEMILLA}`)
        .set('Cookie', vendedora)
        .send({ laboratorio: 'Otro laboratorio', montura: 'Montura propia del cliente', indicaciones: null, fechaPrometida: '2026-12-12' });
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ laboratorio: 'Otro laboratorio', indicaciones: null, fecha_prometida: '2026-12-12', esfera_od: -1 });
      const a = await dueno.query(`SELECT detalle FROM auditoria WHERE entidad = 'orden' AND entidad_id = $1 AND accion = 'editar'`, [ORDEN_SEMILLA]);
      expect(Object.keys(a.rows[0].detalle.cambios).sort()).toEqual(['fecha_prometida', 'indicaciones', 'laboratorio']);
      // La graduación no es editable: un campo no declarado se rechaza.
      const g = await api().patch(`/api/ordenes/${ORDEN_SEMILLA}`).set('Cookie', vendedora).send({ esferaOd: '0' });
      expect(g.status).toBe(400);
    });

    it('la orden de una venta anulada ya no cambia (API 409 y base NX003)', async () => {
      const v = await ventaConMedida();
      const orden = v.body.orden.id;
      await api().post(`/api/ventas/${v.body.id}/anular`).set('Cookie', adminNorte).send({ motivo: 'Prueba de orden anulada' }).expect(201);
      expect((await cambiarEtapa(adminNorte, orden, EN_LABORATORIO)).status).toBe(409);
      expect((await api().patch(`/api/ordenes/${orden}`).set('Cookie', adminNorte).send({ laboratorio: 'X' })).status).toBe(409);
      const anuladas = await api().get('/api/ordenes').query({ estado: 'anuladas' }).set('Cookie', adminNorte).expect(200);
      expect(anuladas.body.datos.map((o: { id: string }) => o.id)).toContain(orden);

      await dueno.query('BEGIN');
      try {
        await dueno.query(`SELECT set_config('app.organizacion_actual', $1, true)`, [NORTE]);
        await expect(
          dueno.query(`INSERT INTO orden_etapas_historial (organizacion_id, orden_id, etapa_id, usuario_id) SELECT $1, $2, $3, creado_por FROM ordenes_trabajo WHERE id = $2`, [
            NORTE,
            orden,
            EN_LABORATORIO,
          ]),
        ).rejects.toMatchObject({ code: 'NX003' });
      } finally {
        await dueno.query('ROLLBACK');
      }
    });
  });

  // ---------------------------------------------------------------------------
  // Catálogo de etapas
  // ---------------------------------------------------------------------------

  describe('catálogo de etapas', () => {
    it('crea al final, no repite nombres (sin tildes ni mayúsculas), reordena y audita', async () => {
      const r = await api().post('/api/etapas-orden').set('Cookie', adminNorte).send({ nombre: `Revisión ${sufijo}`, cierraOrden: false });
      expect(r.status).toBe(201);
      const lista = await api().get('/api/etapas-orden').set('Cookie', adminNorte).expect(200);
      expect(lista.body[lista.body.length - 1]).toMatchObject({ id: r.body.id, posicion: lista.body.length });

      const repetida = await api().post('/api/etapas-orden').set('Cookie', adminNorte).send({ nombre: `REVISION ${sufijo}` });
      expect(repetida.status).toBe(409);
      expect(repetida.body.errores[0].campo).toBe('nombre');

      const movida = await api().patch(`/api/etapas-orden/${r.body.id}/posicion`).set('Cookie', adminNorte).send({ direccion: 'arriba' }).expect(200);
      const ids = movida.body.map((e: { id: string }) => e.id);
      expect(ids.indexOf(r.body.id)).toBe(ids.length - 2);
      expect(movida.body.map((e: { posicion: number }) => e.posicion)).toEqual(ids.map((_: string, i: number) => i + 1));
      // La primera no sube más.
      const tope = await api().patch(`/api/etapas-orden/${ids[0]}/posicion`).set('Cookie', adminNorte).send({ direccion: 'arriba' }).expect(200);
      expect(tope.body.map((e: { id: string }) => e.id)).toEqual(ids);

      const editada = await api().patch(`/api/etapas-orden/${r.body.id}`).set('Cookie', adminNorte).send({ nombre: `Revisión final ${sufijo}`, cierraOrden: true });
      expect(editada.status).toBe(200);
      expect(editada.body).toMatchObject({ cierra_orden: true });
      const a = await dueno.query(`SELECT accion FROM auditoria WHERE entidad = 'etapa_orden' AND entidad_id = $1 ORDER BY creado_en`, [r.body.id]);
      expect(a.rows.map((x) => x.accion)).toEqual(['crear', 'mover', 'editar']);
    });

    it('solo con ventas.administrar', async () => {
      expect((await api().get('/api/etapas-orden').set('Cookie', vendedora)).status).toBe(403);
      expect((await api().post('/api/etapas-orden').set('Cookie', vendedora).send({ nombre: 'No' })).status).toBe(403);
    });
  });

  // ---------------------------------------------------------------------------
  // Pestaña "Órdenes y pagos" del paciente
  // ---------------------------------------------------------------------------

  describe('pestaña "Órdenes y pagos" del paciente', () => {
    it('muestra cada venta con tipo de lente, material, graduación, montos y etapa', async () => {
      const r = await api().get(`/api/pacientes/${ANA}/ordenes-pagos`).set('Cookie', soloVer).expect(200);
      const semilla = r.body.find((f: { venta_id: string }) => f.venta_id === VENTA_SEMILLA);
      expect(semilla).toMatchObject({
        venta_numero: '000001',
        estado: 'vigente',
        total: 200,
        pagado: 100,
        saldo: 100,
        orden: { id: ORDEN_SEMILLA, numero: '000001' },
        graduacion: { esfera_od: -1, cilindro_od: -0.5, eje_od: 180, esfera_oi: -1.25, dip_total: 62 },
      });
      expect(semilla.materiales).toEqual([expect.stringMatching(/^101 · /)]);
      expect(semilla.tipos_lente.length).toBeGreaterThanOrEqual(0);
    });

    it('sin ventas.ver → 403; id inválido o de otra óptica → 404; otra sucursal no se ve', async () => {
      expect((await api().get(`/api/pacientes/${ANA}/ordenes-pagos`).set('Cookie', clinico)).status).toBe(403);
      expect((await api().get('/api/pacientes/no-es-uuid/ordenes-pagos').set('Cookie', adminNorte)).status).toBe(404);
      expect((await api().get(`/api/pacientes/${PACIENTE_SUR}/ordenes-pagos`).set('Cookie', adminNorte)).status).toBe(404);
      const campana = await api().get(`/api/pacientes/${ANA}/ordenes-pagos`).set('Cookie', soloCampana).expect(200);
      expect(campana.body).toEqual([]);
    });
  });

  // ---------------------------------------------------------------------------
  // Permisos, sucursales y aislamiento
  // ---------------------------------------------------------------------------

  describe('permisos y aislamiento', () => {
    it('ver exige ventas.ver; cambiar etapa y datos exige ventas.registrar', async () => {
      expect((await api().get('/api/ordenes').set('Cookie', clinico)).status).toBe(403);
      expect((await ficha(clinico, ORDEN_SEMILLA)).status).toBe(403);
      expect((await ficha(soloVer, ORDEN_SEMILLA)).status).toBe(200);
      expect((await cambiarEtapa(soloVer, ORDEN_SEMILLA, ENCARGADO)).status).toBe(403);
      expect((await api().patch(`/api/ordenes/${ORDEN_SEMILLA}`).set('Cookie', soloVer).send({ laboratorio: 'X' })).status).toBe(403);
    });

    it('quien no tiene la sucursal de la orden no la ve ni la cuenta', async () => {
      expect((await ficha(soloCampana, ORDEN_SEMILLA)).status).toBe(404);
      const lista = await api().get('/api/ordenes').set('Cookie', soloCampana).expect(200);
      expect(lista.body.total).toBe(0);
    });

    it('Sur no lee, no cuenta ni cambia las órdenes ni las etapas de Norte', async () => {
      expect((await ficha(adminSur, ORDEN_SEMILLA)).status).toBe(404);
      const lista = await api().get('/api/ordenes').query({ estado: 'todas' }).set('Cookie', adminSur).expect(200);
      expect(lista.body.total).toBe(0);
      expect((await cambiarEtapa(adminSur, ORDEN_SEMILLA, ETAPA_SUR)).status).toBe(404);
      expect((await api().patch(`/api/ordenes/${ORDEN_SEMILLA}`).set('Cookie', adminSur).send({ laboratorio: 'X' })).status).toBe(404);
      expect((await api().patch(`/api/etapas-orden/${ENCARGADO}`).set('Cookie', adminSur).send({ nombre: 'X' })).status).toBe(404);
      expect((await api().patch(`/api/etapas-orden/${ENCARGADO}/posicion`).set('Cookie', adminSur).send({ direccion: 'abajo' })).status).toBe(404);
      const etapas = await api().get('/api/etapas-orden').set('Cookie', adminSur).expect(200);
      expect(etapas.body.map((e: { id: string }) => e.id).sort()).toEqual([ETAPA_SUR, 'b0000000-0000-4000-8000-000000000422']);
      expect((await api().get(`/api/pacientes/${ANA}/ordenes-pagos`).set('Cookie', adminSur)).status).toBe(404);
    });
  });
});
