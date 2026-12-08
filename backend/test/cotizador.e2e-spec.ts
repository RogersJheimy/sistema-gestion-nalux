/**
 * H7 · Cotizador y receta externa: permisos, búsqueda de tarifa por rangos cerrados (bordes),
 * solapes rechazados (API y carga), vigencia, regla del total configurable (sin regla por
 * defecto), carga masiva todo o nada con 4.000 materiales y búsqueda en el servidor, el
 * cotizador no toca el inventario, "usar medida del paciente" (última medida, auditado),
 * receta externa (registrar y anular) y aislamiento Norte/Sur.
 * Corre en la base de pruebas (nalux_test). Lo que crea se borra al final con el usuario dueño.
 */
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import * as ExcelJS from 'exceljs';
import { Client } from 'pg';
import request = require('supertest');
import { AppModule } from '../src/app.module';
import { COOKIE_SESION } from '../src/auth/sesion';
import { configurarApp } from '../src/configurar-app';
import { hoyEnZona } from '../src/pacientes/pacientes.service';
import { conexionDueno } from './utilidades';

const NORTE = 'a0000000-0000-4000-8000-000000000001';
const SUR = 'b0000000-0000-4000-8000-000000000001';
const CENTRAL = 'a0000000-0000-4000-8000-0000000000b1';
const ANA = 'a0000000-0000-4000-8000-0000000000d1';
const LUIS = 'a0000000-0000-4000-8000-0000000000d2';
const MARIA = 'a0000000-0000-4000-8000-0000000000d3';
const ROSA_INACTIVA = 'a0000000-0000-4000-8000-0000000000d6';
const PACIENTE_SUR = 'b0000000-0000-4000-8000-0000000000d1';
const MATERIAL_BLANCO = 'a0000000-0000-4000-8000-000000000301';
const MATERIAL_AR = 'a0000000-0000-4000-8000-000000000302';
const MATERIAL_SIN_TARIFAS = 'a0000000-0000-4000-8000-000000000303';
const MATERIAL_SUR = 'b0000000-0000-4000-8000-000000000301';
const MEDIDA_MARIA = 'a0000000-0000-4000-8000-000000000331';
const CONTRASENA = 'Demo-2026!';
const IP = '203.0.113.97';

const sufijo = String(Date.now()).slice(-6);
/** Códigos de material de esta corrida: solo dígitos y únicos. */
const codigo = (n: number) => `9${sufijo}${String(n).padStart(2, '0')}`;

type Fila = (string | number | null)[];

async function libroXlsx(materiales: Fila[] | null, tarifas: Fila[] | null): Promise<Buffer> {
  const libro = new ExcelJS.Workbook();
  if (materiales) {
    const h = libro.addWorksheet('Materiales');
    h.addRow(['Código *', 'Nombre *', 'Tipo de lente', 'Tratamiento']);
    for (const f of materiales) h.addRow(f);
  }
  if (tarifas) {
    const h = libro.addWorksheet('Tarifas');
    h.addRow(['Código del material *', 'Esfera desde *', 'Esfera hasta *', 'Cilindro desde *', 'Cilindro hasta *', 'Precio (Bs) *', 'Vigente desde', 'Vigente hasta']);
    for (const f of tarifas) h.addRow(f);
  }
  return Buffer.from(await libro.xlsx.writeBuffer());
}

describe('H7 · Cotizador y receta externa', () => {
  let app: NestExpressApplication;
  let dueno: Client;
  let inicio: Date;
  const api = () => request(app.getHttpServer());
  const usuariosCreados: string[] = [];
  let inventarioAntes: { stock: string; movimientos: string };

  let adminNorte: string;
  let vendedora: string;
  let clinico: string;
  let adminSur: string;
  /** cotizador.usar sin pacientes.ver. */
  let soloCotiza: string;

  async function ingresar(identificador: string, contrasena = CONTRASENA): Promise<string> {
    const r = await api().post('/api/auth/ingresar').set('X-Forwarded-For', IP).send({ identificador, contrasena });
    expect(r.status).toBe(200);
    return ([] as string[])
      .concat(r.headers['set-cookie'] ?? [])
      .find((c) => c.startsWith(`${COOKIE_SESION}=`))!
      .split(';')[0];
  }

  async function crearUsuario(nombre: string, permisos: string[]): Promise<string> {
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
        sucursales: [CENTRAL],
      });
    expect(r.status).toBe(201);
    usuariosCreados.push(r.body.id);
    return ingresar(`${nombre}${sufijo}.norte`, 'Clave-inicial-1');
  }

  const cotizar = (cookie: string, cuerpo: Record<string, unknown>) => api().post('/api/cotizador/cotizar').set('Cookie', cookie).send(cuerpo);

  async function reglaTotal(regla: 'suma_ojos' | null) {
    const actual = await api().get('/api/organizacion').set('Cookie', adminNorte).expect(200);
    const { nombre, sufijoUsuarios, prefijoCodigos, contacto } = actual.body;
    await api()
      .patch('/api/organizacion')
      .set('Cookie', adminNorte)
      .send({ nombre, sufijoUsuarios, prefijoCodigos, contacto, cotizador: { reglaTotal: regla } })
      .expect(200);
  }

  const subir = (cookie: string, accion: 'validar' | 'confirmar', archivo: Buffer, crearClasificaciones = false) =>
    api()
      .post(`/api/cotizador/carga/${accion}`)
      .set('Cookie', cookie)
      .field('crearClasificaciones', String(crearClasificaciones))
      .attach('archivo', archivo, 'carga.xlsx');

  async function contarInventario() {
    const r = await dueno.query(
      `SELECT (SELECT md5(coalesce(string_agg(variante_id::text || sucursal_id::text || cantidad::text, ',' ORDER BY variante_id, sucursal_id), '')) FROM stock) AS stock,
              (SELECT count(*)::text FROM movimientos_stock) AS movimientos`,
    );
    return r.rows[0] as { stock: string; movimientos: string };
  }

  beforeAll(async () => {
    dueno = await conexionDueno();
    await dueno.query(`DELETE FROM intentos_ingreso WHERE ip <<= '203.0.113.0/24'::inet`);
    inicio = (await dueno.query('SELECT now() AS ahora')).rows[0].ahora;
    inventarioAntes = await contarInventario();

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
    soloCotiza = await crearUsuario('solocotiza', ['cotizador.usar']);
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
      const materiales = (await dueno.query('SELECT id FROM materiales_cristal WHERE creado_en >= $1', [inicio])).rows.map((r) => r.id);
      await dueno.query('DELETE FROM tarifas_cristal WHERE creado_en >= $1 OR material_id = ANY($2::uuid[])', [inicio, materiales]);
      await dueno.query('DELETE FROM materiales_cristal WHERE id = ANY($1::uuid[])', [materiales]);
      await dueno.query('DELETE FROM clasificaciones_cristal WHERE creado_en >= $1', [inicio]);
      // Las tarifas de la semilla vuelven a estar activas.
      await dueno.query(`UPDATE tarifas_cristal SET activo = true WHERE id::text LIKE '_0000000-0000-4000-8000-0000000003__'`);
      await dueno.query('DELETE FROM medidas WHERE creado_en >= $1', [inicio]);
      await dueno.query(`UPDATE organizaciones SET configuracion = configuracion - 'cotizador' WHERE id IN ($1, $2)`, [NORTE, SUR]);
      await dueno.query(
        `DELETE FROM auditoria WHERE creado_en >= $1
           AND (entidad IN ('material_cristal', 'tarifa_cristal', 'clasificacion_cristal', 'cotizador', 'medida', 'organizacion')
                OR accion IN ('usar_medida', 'registrar_receta_externa', 'ver_historia'))`,
        [inicio],
      );
      if (usuariosCreados.length) {
        await dueno.query(`DELETE FROM auditoria WHERE usuario_id = ANY($1::uuid[]) OR (entidad = 'usuario' AND entidad_id = ANY($1::uuid[]))`, [usuariosCreados]);
        await dueno.query(`DELETE FROM sesiones WHERE usuario_id = ANY($1::uuid[])`, [usuariosCreados]);
        await dueno.query(`DELETE FROM intentos_ingreso WHERE clave = ANY($1::text[])`, [usuariosCreados.map((u) => `u:${u}`)]);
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
    it('sin cotizador.usar (plantilla Clínico) no cotiza ni ve materiales', async () => {
      await api().get('/api/cotizador/materiales').set('Cookie', clinico).expect(403);
      await cotizar(clinico, { materialId: MATERIAL_BLANCO, od: { esfera: '1' } }).expect(403);
      await api().get(`/api/cotizador/medida-paciente/${ANA}`).set('Cookie', clinico).expect(403);
    });

    it('la vendedora cotiza y busca materiales, pero no administra tarifas ni la carga', async () => {
      const lista = await api().get('/api/cotizador/materiales').set('Cookie', vendedora).expect(200);
      expect(lista.body.datos.map((m: { codigo: string }) => m.codigo)).toEqual(expect.arrayContaining(['101', '102', '205']));
      await api().post('/api/cotizador/materiales').set('Cookie', vendedora).send({ codigo: '999', nombre: 'X' }).expect(403);
      await api()
        .post(`/api/cotizador/materiales/${MATERIAL_BLANCO}/tarifas`)
        .set('Cookie', vendedora)
        .send({ esferaDesde: '10', esferaHasta: '11', cilindroDesde: '0', cilindroHasta: '0', precio: '1' })
        .expect(403);
      await api().get('/api/cotizador/carga/plantilla').set('Cookie', vendedora).expect(403);
      await api().get('/api/cotizador/clasificaciones').set('Cookie', vendedora).expect(403);
    });

    it('"usar medida" exige además pacientes.ver', async () => {
      await api().get(`/api/cotizador/medida-paciente/${ANA}`).set('Cookie', soloCotiza).expect(403);
      await cotizar(soloCotiza, { materialId: MATERIAL_BLANCO, od: { esfera: '1' } }).expect(201);
    });
  });

  // ---------------------------------------------------------------------------
  describe('Cotización por rangos cerrados', () => {
    it('busca la tarifa incluyendo los bordes; esfera y cilindro vacíos valen 0.00; el eje no cambia el precio', async () => {
      const r = await cotizar(vendedora, {
        materialId: MATERIAL_BLANCO,
        od: { esfera: '2.00', cilindro: '-0.50', eje: '90' },
        oi: { esfera: '+2.25', eje: '180' },
      }).expect(201);
      expect(r.body.material).toMatchObject({ codigo: '101' });
      expect(r.body.od).toMatchObject({ esfera: 2, cilindro: -0.5, eje: 90, precio: 100 });
      expect(r.body.oi).toMatchObject({ esfera: 2.25, cilindro: 0, precio: 150 });

      const bordes = await cotizar(vendedora, { materialId: MATERIAL_BLANCO, od: { esfera: '-2.25', cilindro: '-2' }, oi: { esfera: '4', cilindro: '0' } }).expect(201);
      expect(bordes.body.od.precio).toBe(150);
      expect(bordes.body.oi.precio).toBe(150);

      const soloCilindro = await cotizar(vendedora, { materialId: MATERIAL_BLANCO, od: { cilindro: '-1.00', eje: '45' } }).expect(201);
      expect(soloCilindro.body.od).toMatchObject({ esfera: 0, cilindro: -1, precio: 100 });
      expect(soloCilindro.body.oi).toBeNull();
    });

    it('fuera de rango o sin tarifas: precio nulo con mensaje, nunca un precio inventado', async () => {
      const r = await cotizar(vendedora, { materialId: MATERIAL_BLANCO, od: { esfera: '4.25' }, oi: { esfera: '0', cilindro: '-2.25' } }).expect(201);
      expect(r.body.od.precio).toBeNull();
      expect(r.body.od.mensaje).toMatch(/No hay tarifa vigente/);
      expect(r.body.oi.precio).toBeNull();
      const sin = await cotizar(vendedora, { materialId: MATERIAL_SIN_TARIFAS, od: { esfera: '0' } }).expect(201);
      expect(sin.body.od.precio).toBeNull();
    });

    it('valida la entrada', async () => {
      await cotizar(vendedora, { materialId: MATERIAL_BLANCO }).expect(400);
      await cotizar(vendedora, { materialId: MATERIAL_BLANCO, od: {}, oi: { esfera: '' } }).expect(400);
      const formato = await cotizar(vendedora, { materialId: MATERIAL_BLANCO, od: { esfera: 'dos' } }).expect(400);
      expect(formato.body.errores[0].campo).toBe('od.esfera');
      await cotizar(vendedora, { materialId: 'no-es-uuid', od: { esfera: '1' } }).expect(400);
    });
  });

  // ---------------------------------------------------------------------------
  describe('Regla del total', () => {
    it('por defecto no hay regla: solo precios por ojo y el aviso', async () => {
      const conf = await api().get('/api/cotizador/configuracion').set('Cookie', vendedora).expect(200);
      expect(conf.body).toMatchObject({ reglaTotal: null });
      expect(conf.body.avisoTotal).toMatch(/pendiente de configurar/);
      const r = await cotizar(vendedora, { materialId: MATERIAL_AR, od: { esfera: '1' }, oi: { esfera: '-1' } }).expect(201);
      expect(r.body.od.precio).toBe(220);
      expect(r.body.oi.precio).toBe(220);
      expect(r.body.total).toBeNull();
      expect(r.body.reglaTotal).toBeNull();
      expect(r.body.avisoTotal).toMatch(/pendiente de configurar/);
      const org = await api().get('/api/organizacion').set('Cookie', adminNorte).expect(200);
      expect(org.body.cotizador).toEqual({ reglaTotal: null });
    });

    it('con "suma de ambos ojos" activada, el total es la suma; si falta un precio, no hay total', async () => {
      await reglaTotal('suma_ojos');
      const r = await cotizar(vendedora, { materialId: MATERIAL_BLANCO, od: { esfera: '1' }, oi: { esfera: '3' } }).expect(201);
      expect(r.body).toMatchObject({ total: 250, reglaTotal: 'suma_ojos', avisoTotal: null });
      const unOjo = await cotizar(vendedora, { materialId: MATERIAL_BLANCO, od: { esfera: '1' } }).expect(201);
      expect(unOjo.body.total).toBe(100);
      const falta = await cotizar(vendedora, { materialId: MATERIAL_BLANCO, od: { esfera: '1' }, oi: { esfera: '9' } }).expect(201);
      expect(falta.body.total).toBeNull();
      expect(falta.body.avisoTotal).toMatch(/falta la tarifa/);

      const auditoria = await dueno.query(
        `SELECT detalle FROM auditoria WHERE entidad = 'organizacion' AND accion = 'editar' AND creado_en >= $1 ORDER BY creado_en DESC LIMIT 1`,
        [inicio],
      );
      expect(auditoria.rows[0].detalle.cambios['cotizador.regla_total']).toEqual({ antes: null, despues: 'suma_ojos' });

      // Sur no se ve afectada.
      const sur = await api().get('/api/cotizador/configuracion').set('Cookie', adminSur).expect(200);
      expect(sur.body.reglaTotal).toBeNull();

      await reglaTotal(null);
      const otra = await cotizar(vendedora, { materialId: MATERIAL_BLANCO, od: { esfera: '1' }, oi: { esfera: '3' } }).expect(201);
      expect(otra.body.total).toBeNull();
    });

    it('rechaza una regla desconocida', async () => {
      const actual = await api().get('/api/organizacion').set('Cookie', adminNorte).expect(200);
      const { nombre, contacto } = actual.body;
      await api().patch('/api/organizacion').set('Cookie', adminNorte).send({ nombre, contacto, cotizador: { reglaTotal: 'promedio' } }).expect(400);
    });
  });

  // ---------------------------------------------------------------------------
  describe('Materiales y tarifas', () => {
    let materialId: string;

    it('crea un material con código numérico único por óptica', async () => {
      const r = await api().post('/api/cotizador/materiales').set('Cookie', adminNorte).send({ codigo: codigo(1), nombre: 'Material de prueba (ficticio)' }).expect(201);
      materialId = r.body.id;
      expect(r.body).toMatchObject({ codigo: codigo(1), tarifas: [], tarifas_vigentes: 0 });
      await api().post('/api/cotizador/materiales').set('Cookie', adminNorte).send({ codigo: codigo(1), nombre: 'Otro' }).expect(409);
      await api().post('/api/cotizador/materiales').set('Cookie', adminNorte).send({ codigo: 'AB-1', nombre: 'Otro' }).expect(400);
      // El mismo código en Sur es otro material.
      await api().post('/api/cotizador/materiales').set('Cookie', adminSur).send({ codigo: codigo(1), nombre: 'Material Sur de prueba (ficticio)' }).expect(201);
    });

    it('rechaza tarifas que se solapan (bordes incluidos) y acepta las contiguas', async () => {
      const base = { cilindroDesde: '-2', cilindroHasta: '0', vigenteDesde: '2026-01-01' };
      await api()
        .post(`/api/cotizador/materiales/${materialId}/tarifas`)
        .set('Cookie', adminNorte)
        .send({ ...base, esferaDesde: '-2', esferaHasta: '2', precio: '80' })
        .expect(201);
      const solape = await api()
        .post(`/api/cotizador/materiales/${materialId}/tarifas`)
        .set('Cookie', adminNorte)
        .send({ ...base, esferaDesde: '2', esferaHasta: '4', cilindroDesde: '-0.25', precio: '90' })
        .expect(409);
      expect(solape.body.message).toMatch(/Se solapa con la tarifa de esfera -2\.00 a \+2\.00/);
      const ok = await api()
        .post(`/api/cotizador/materiales/${materialId}/tarifas`)
        .set('Cookie', adminNorte)
        .send({ ...base, esferaDesde: '2.25', esferaHasta: '4', precio: '90.50' })
        .expect(201);
      expect(ok.body.tarifas).toHaveLength(2);
      // Cilindros que no se tocan no se solapan.
      await api()
        .post(`/api/cotizador/materiales/${materialId}/tarifas`)
        .set('Cookie', adminNorte)
        .send({ ...base, esferaDesde: '-2', esferaHasta: '2', cilindroDesde: '-4', cilindroHasta: '-2.25', precio: '120' })
        .expect(201);
      await api()
        .post(`/api/cotizador/materiales/${materialId}/tarifas`)
        .set('Cookie', adminNorte)
        .send({ ...base, esferaDesde: '3', esferaHasta: '1', precio: '1' })
        .expect(400);
      const r = await cotizar(vendedora, { materialId, od: { esfera: '2.25' }, oi: { esfera: '0', cilindro: '-3' } }).expect(201);
      expect(r.body.od.precio).toBe(90.5);
      expect(r.body.oi.precio).toBe(120);
    });

    it('la base también impide el solape (restricción EXCLUDE)', async () => {
      await expect(
        dueno.query(
          `INSERT INTO tarifas_cristal (organizacion_id, material_id, esfera_desde, esfera_hasta, cilindro_desde, cilindro_hasta, precio, vigente_desde)
           VALUES ($1, $2, 1, 1, -1, -1, 5, '2026-06-01')`,
          [NORTE, materialId],
        ),
      ).rejects.toMatchObject({ code: '23P01' });
    });

    it('respeta la vigencia y la desactivación', async () => {
      const otro = await api().post('/api/cotizador/materiales').set('Cookie', adminNorte).send({ codigo: codigo(2), nombre: 'Material vigencia (ficticio)' }).expect(201);
      const rango = { esferaDesde: '-1', esferaHasta: '1', cilindroDesde: '0', cilindroHasta: '0' };
      await api()
        .post(`/api/cotizador/materiales/${otro.body.id}/tarifas`)
        .set('Cookie', adminNorte)
        .send({ ...rango, precio: '10', vigenteDesde: '2020-01-01', vigenteHasta: '2020-12-31' })
        .expect(201);
      let r = await cotizar(vendedora, { materialId: otro.body.id, od: { esfera: '0' } }).expect(201);
      expect(r.body.od.precio).toBeNull();
      const nueva = await api()
        .post(`/api/cotizador/materiales/${otro.body.id}/tarifas`)
        .set('Cookie', adminNorte)
        .send({ ...rango, precio: '20', vigenteDesde: '2021-01-01' })
        .expect(201);
      r = await cotizar(vendedora, { materialId: otro.body.id, od: { esfera: '0' } }).expect(201);
      expect(r.body.od.precio).toBe(20);

      const vigente = nueva.body.tarifas.find((t: { precio: number }) => t.precio === 20);
      await api().patch(`/api/cotizador/materiales/${otro.body.id}/tarifas/${vigente.id}/estado`).set('Cookie', adminNorte).send({ activo: false }).expect(200);
      r = await cotizar(vendedora, { materialId: otro.body.id, od: { esfera: '0' } }).expect(201);
      expect(r.body.od.precio).toBeNull();
      // Con otra tarifa en el mismo rango, la desactivada no puede volver.
      await api()
        .post(`/api/cotizador/materiales/${otro.body.id}/tarifas`)
        .set('Cookie', adminNorte)
        .send({ ...rango, precio: '25', vigenteDesde: '2021-01-01' })
        .expect(201);
      await api().patch(`/api/cotizador/materiales/${otro.body.id}/tarifas/${vigente.id}/estado`).set('Cookie', adminNorte).send({ activo: true }).expect(409);

      // Material desactivado: no se cotiza y la vendedora no lo ve.
      await api().patch(`/api/cotizador/materiales/${otro.body.id}/estado`).set('Cookie', adminNorte).send({ activo: false }).expect(200);
      await cotizar(vendedora, { materialId: otro.body.id, od: { esfera: '0' } }).expect(400);
      await api().get(`/api/cotizador/materiales/${otro.body.id}`).set('Cookie', vendedora).expect(404);
      const lista = await api().get('/api/cotizador/materiales').query({ busqueda: codigo(2), estado: 'todos' }).set('Cookie', vendedora).expect(200);
      expect(lista.body.total).toBe(0);
      const admin = await api().get('/api/cotizador/materiales').query({ busqueda: codigo(2), estado: 'todos' }).set('Cookie', adminNorte).expect(200);
      expect(admin.body.total).toBe(1);
    });

    it('audita la creación de materiales y tarifas', async () => {
      const r = await dueno.query(
        `SELECT accion, entidad FROM auditoria WHERE creado_en >= $1 AND entidad IN ('material_cristal', 'tarifa_cristal') AND organizacion_id = $2`,
        [inicio, NORTE],
      );
      expect(r.rows).toEqual(expect.arrayContaining([{ accion: 'crear', entidad: 'material_cristal' }, { accion: 'crear', entidad: 'tarifa_cristal' }]));
    });
  });

  // ---------------------------------------------------------------------------
  describe('Carga masiva', () => {
    it('descarga la plantilla con sus hojas', async () => {
      const r = await api()
        .get('/api/cotizador/carga/plantilla')
        .set('Cookie', adminNorte)
        .buffer(true)
        .parse((res, fin) => {
          const partes: Buffer[] = [];
          res.on('data', (p: Buffer) => partes.push(p));
          res.on('end', () => fin(null, Buffer.concat(partes)));
        })
        .expect(200);
      const libro = new ExcelJS.Workbook();
      await libro.xlsx.load(r.body);
      expect(libro.worksheets.map((h) => h.name)).toEqual(['Materiales', 'Tarifas', 'Ejemplo', 'Instrucciones', 'Valores válidos']);
    });

    it('con errores no guarda nada y los informa por hoja, fila y columna', async () => {
      const antes = (await dueno.query('SELECT count(*)::int AS n FROM materiales_cristal')).rows[0].n;
      const archivo = await libroXlsx(
        [
          [codigo(10), 'Material carga A (ficticio)', 'Monofocal (ejemplo)', null],
          [codigo(11), 'Material carga B (ficticio)', 'Clasificación inexistente', null],
          [codigo(10), 'Repetido', null, null],
        ],
        [
          [codigo(10), -2, 2, -2, 0, 100, null, null],
          [codigo(10), 2, 4, -1, 0, 120, null, null],
          ['55555555', 0, 1, 0, 0, 10, null, null],
          [codigo(11), 'x', 1, 0, 0, 10, null, null],
          [codigo(11), 0, 1, 0, 0, -5, '2026-02-30', null],
        ],
      );
      const v = await subir(adminNorte, 'validar', archivo).expect(201);
      const mensajes = v.body.errores.map((e: { hoja: string; fila: number; columna: string }) => `${e.hoja}:${e.fila}:${e.columna}`);
      expect(mensajes).toEqual(
        expect.arrayContaining([
          'Materiales:3:Tipo de lente',
          'Materiales:4:Código',
          'Tarifas:3:Esfera desde',
          'Tarifas:4:Código del material',
          'Tarifas:5:Esfera desde',
          'Tarifas:6:Precio (Bs)',
          'Tarifas:6:Vigente desde',
        ]),
      );
      expect(v.body.errores.find((e: { fila: number; hoja: string }) => e.hoja === 'Tarifas' && e.fila === 3).mensaje).toMatch(/Se solapa con la fila 2/);
      expect(v.body.clasificacionesNuevas.tipo_lente).toEqual(['Clasificación inexistente']);
      const c = await subir(adminNorte, 'confirmar', archivo).expect(400);
      expect(c.body.resultado.totalErrores).toBeGreaterThan(0);
      expect((await dueno.query('SELECT count(*)::int AS n FROM materiales_cristal')).rows[0].n).toBe(antes);
    });

    it('rechaza archivos que no son .xlsx', async () => {
      await subir(adminNorte, 'validar', Buffer.from('codigo,nombre\n1,x')).expect(400);
    });

    it('carga 4.000 materiales con sus tarifas, todo junto, y se buscan en el servidor', async () => {
      const prefijo = `8${sufijo.slice(-4)}`;
      const materiales: Fila[] = [];
      const tarifas: Fila[] = [];
      for (let i = 0; i < 4000; i++) {
        const c = `${prefijo}${String(i).padStart(4, '0')}`;
        materiales.push([c, `Material masivo ${i} ${i % 2 ? 'Policarbonato' : 'Orgánico'} (ficticio)`, i % 3 ? 'Monofocal (ejemplo)' : 'Tipo nuevo de carga', null]);
        tarifas.push([c, -2, 2, -2, 0, 100 + (i % 50), null, null]);
        tarifas.push([c, 2.25, 6, -2, 0, 150 + (i % 50), null, null]);
      }
      const archivo = await libroXlsx(materiales, tarifas);
      const sinCrear = await subir(adminNorte, 'validar', archivo).expect(201);
      expect(sinCrear.body.totalErrores).toBeGreaterThan(0);
      expect(sinCrear.body.clasificacionesNuevas.tipo_lente).toEqual(['Tipo nuevo de carga']);

      const r = await subir(adminNorte, 'confirmar', archivo, true).expect(201);
      expect(r.body).toMatchObject({ materiales: 4000, materialesNuevos: 4000, materialesActualizados: 0, tarifas: 8000, materialesConTarifas: 4000, tarifasReemplazadas: 0, materialesReemplazados: 0, totalErrores: 0 });
      const n = await dueno.query(
        `SELECT count(*)::int AS materiales, (SELECT count(*)::int FROM tarifas_cristal t JOIN materiales_cristal m ON m.id = t.material_id WHERE m.codigo LIKE $1 || '%' AND t.activo) AS tarifas
           FROM materiales_cristal WHERE codigo LIKE $1 || '%' AND organizacion_id = $2`,
        [prefijo, NORTE],
      );
      expect(n.rows[0]).toEqual({ materiales: 4000, tarifas: 8000 });

      const porCodigo = await api().get('/api/cotizador/materiales').query({ busqueda: `${prefijo}012`, tamano: 50 }).set('Cookie', vendedora).expect(200);
      expect(porCodigo.body.total).toBe(10);
      expect(porCodigo.body.datos[0].codigo).toBe(`${prefijo}0120`);
      const porNombre = await api().get('/api/cotizador/materiales').query({ busqueda: 'policarbonato masivo 3999' }).set('Cookie', vendedora).expect(200);
      expect(porNombre.body.total).toBe(1);
      const sinTildes = await api().get('/api/cotizador/materiales').query({ busqueda: 'ORGANICO masivo 3998' }).set('Cookie', vendedora).expect(200);
      expect(sinTildes.body.total).toBe(1);

      const cot = await cotizar(vendedora, { materialId: porCodigo.body.datos[0].id, od: { esfera: '-2' }, oi: { esfera: '6', cilindro: '-2' } }).expect(201);
      expect(cot.body.od.precio).toBe(100 + (120 % 50));
      expect(cot.body.oi.precio).toBe(150 + (120 % 50));

      const auditoria = await dueno.query(`SELECT detalle FROM auditoria WHERE accion = 'carga_masiva' AND entidad = 'cotizador' AND creado_en >= $1`, [inicio]);
      expect(auditoria.rows).toHaveLength(1);
      expect(auditoria.rows[0].detalle).toMatchObject({ materiales_nuevos: 4000, tarifas: 8000 });
    }, 120000);

    it('una nueva carga actualiza el material y reemplaza sus tarifas activas', async () => {
      const prefijo = `8${sufijo.slice(-4)}`;
      const c = `${prefijo}0001`;
      const archivo = await libroXlsx([[c, 'Material masivo renombrado (ficticio)', null, null]], [[c, -10, 10, -6, 0, 300, null, null]]);
      const v = await subir(adminNorte, 'validar', archivo).expect(201);
      expect(v.body).toMatchObject({ materialesNuevos: 0, materialesActualizados: 1, tarifas: 1, tarifasReemplazadas: 2, materialesReemplazados: 1, totalErrores: 0 });
      await subir(adminNorte, 'confirmar', archivo).expect(201);
      const filas = await dueno.query(
        `SELECT m.nombre, m.tipo_lente_id, t.precio::float8 AS precio, t.activo FROM materiales_cristal m JOIN tarifas_cristal t ON t.material_id = m.id
          WHERE m.codigo = $1 AND m.organizacion_id = $2 ORDER BY t.activo DESC, t.precio`,
        [c, NORTE],
      );
      expect(filas.rows.map((f) => [f.precio, f.activo])).toEqual([
        [300, true],
        [101, false],
        [151, false],
      ]);
      expect(filas.rows[0]).toMatchObject({ nombre: 'Material masivo renombrado (ficticio)', tipo_lente_id: null });
      // Solo tarifas: los materiales que no aparecen conservan las suyas.
      const otro = await dueno.query(
        `SELECT count(*)::int AS n FROM tarifas_cristal t JOIN materiales_cristal m ON m.id = t.material_id WHERE m.codigo = $1 AND t.activo`,
        [`${prefijo}0002`],
      );
      expect(otro.rows[0].n).toBe(2);
    });

    it('la vendedora no puede cargar', async () => {
      await subir(vendedora, 'validar', await libroXlsx([[codigo(30), 'X', null, null]], null)).expect(403);
    });
  });

  // ---------------------------------------------------------------------------
  describe('El cotizador no toca el inventario', () => {
    it('stock y movimientos siguen iguales después de cotizar y cargar', async () => {
      expect(await contarInventario()).toEqual(inventarioAntes);
    });
  });

  // ---------------------------------------------------------------------------
  describe('Usar medida del paciente', () => {
    it('trae la última medida activa (consulta o receta externa), solo números, y queda auditado', async () => {
      const maria = await api().get(`/api/cotizador/medida-paciente/${MARIA}`).set('Cookie', vendedora).expect(200);
      expect(maria.body.medida).toMatchObject({ id: MEDIDA_MARIA, origen: 'receta_externa', esfera_od: 1.5, cilindro_od: -0.75, eje_od: 90, esfera_oi: 1.25, dip_total: 61 });
      expect(Object.keys(maria.body.medida).sort()).toEqual(
        ['add_od', 'add_oi', 'cilindro_od', 'cilindro_oi', 'dip_od', 'dip_oi', 'dip_total', 'eje_od', 'eje_oi', 'esfera_od', 'esfera_oi', 'fecha', 'id', 'origen'].sort(),
      );
      const ana = await api().get(`/api/cotizador/medida-paciente/${ANA}`).set('Cookie', vendedora).expect(200);
      expect(ana.body.medida).toMatchObject({ origen: 'consulta', esfera_od: -1.25 });
      const luis = await api().get(`/api/cotizador/medida-paciente/${LUIS}`).set('Cookie', vendedora).expect(200);
      expect(luis.body.medida).toBeNull();
      const auditoria = await dueno.query(`SELECT entidad_id, detalle FROM auditoria WHERE accion = 'usar_medida' AND creado_en >= $1`, [inicio]);
      expect(auditoria.rows.map((a) => a.entidad_id)).toEqual(expect.arrayContaining([MARIA, ANA, LUIS]));
      expect(auditoria.rows.find((a) => a.entidad_id === MARIA).detalle).toEqual({ medida_id: MEDIDA_MARIA });
    });

    it('un paciente de otra óptica o un id inválido → 404', async () => {
      await api().get(`/api/cotizador/medida-paciente/${PACIENTE_SUR}`).set('Cookie', vendedora).expect(404);
      await api().get('/api/cotizador/medida-paciente/no-es-uuid').set('Cookie', vendedora).expect(404);
    });
  });

  // ---------------------------------------------------------------------------
  describe('Receta externa', () => {
    const receta = { fechaReceta: hoyEnZona(), esferaOd: '-0.75', cilindroOd: '-0.50', ejeOd: '170', esferaOi: '-1', addOd: '1.50', dipTotal: '63', emitidaPor: '  Consultorio externo (ficticio) ' };
    let nuevaId: string;

    it('exige clinica.registrar', async () => {
      await api().post(`/api/pacientes/${MARIA}/medidas`).set('Cookie', vendedora).send(receta).expect(403);
    });

    it('valida fecha y valores', async () => {
      const futura = await api()
        .post(`/api/pacientes/${MARIA}/medidas`)
        .set('Cookie', clinico)
        .send({ ...receta, fechaReceta: '2999-01-01' })
        .expect(400);
      expect(futura.body.errores[0].campo).toBe('fechaReceta');
      await api().post(`/api/pacientes/${MARIA}/medidas`).set('Cookie', clinico).send({ esferaOd: '1' }).expect(400);
      await api().post(`/api/pacientes/${MARIA}/medidas`).set('Cookie', clinico).send({ fechaReceta: '2026-11-01' }).expect(400);
      await api().post(`/api/pacientes/${MARIA}/medidas`).set('Cookie', clinico).send({ ...receta, esferaOd: 'abc' }).expect(400);
      await api().post(`/api/pacientes/${ROSA_INACTIVA}/medidas`).set('Cookie', clinico).send(receta).expect(409);
      await api().post(`/api/pacientes/${PACIENTE_SUR}/medidas`).set('Cookie', clinico).send(receta).expect(404);
    });

    it('se registra, aparece en la historia clínica y pasa a ser la última medida', async () => {
      const r = await api().post(`/api/pacientes/${MARIA}/medidas`).set('Cookie', clinico).send(receta).expect(201);
      nuevaId = r.body.id;
      const historia = await api().get(`/api/pacientes/${MARIA}/historia`).set('Cookie', clinico).expect(200);
      expect(historia.body.medidas[0]).toMatchObject({
        id: nuevaId,
        origen: 'receta_externa',
        fecha_receta: hoyEnZona(),
        emitida_por: 'Consultorio externo (ficticio)',
        esfera_od: -0.75,
        add_od: 1.5,
        dip_total: 63,
        creado_por: 'Clínico Demo',
      });
      expect(historia.body.medidas.map((m: { id: string }) => m.id)).toContain(MEDIDA_MARIA);
      const ultima = await api().get(`/api/cotizador/medida-paciente/${MARIA}`).set('Cookie', vendedora).expect(200);
      expect(ultima.body.medida.id).toBe(nuevaId);

      // Una receta más antigua que la consulta no reemplaza a la última medida.
      await api().post(`/api/pacientes/${ANA}/medidas`).set('Cookie', clinico).send({ ...receta, fechaReceta: '2020-01-01' }).expect(201);
      const ana = await api().get(`/api/cotizador/medida-paciente/${ANA}`).set('Cookie', vendedora).expect(200);
      expect(ana.body.medida.origen).toBe('consulta');

      const auditoria = await dueno.query(`SELECT detalle FROM auditoria WHERE accion = 'registrar_receta_externa' AND entidad_id = $1 AND creado_en >= $2`, [MARIA, inicio]);
      expect(auditoria.rows[0].detalle).toEqual({ medida_id: nuevaId, fecha_receta: hoyEnZona() });
    });

    it('se anula (no se borra) y deja de ser la última; la medida de una consulta no se anula', async () => {
      await api().post(`/api/medidas/${nuevaId}/anular`).set('Cookie', vendedora).expect(403);
      await api().post(`/api/medidas/${nuevaId}/anular`).set('Cookie', adminSur).expect(404);
      await api().post(`/api/medidas/${nuevaId}/anular`).set('Cookie', clinico).expect(201);
      const fila = await dueno.query('SELECT activo FROM medidas WHERE id = $1', [nuevaId]);
      expect(fila.rows[0].activo).toBe(false);
      const historia = await api().get(`/api/pacientes/${MARIA}/historia`).set('Cookie', clinico).expect(200);
      expect(historia.body.medidas.map((m: { id: string }) => m.id)).not.toContain(nuevaId);
      const ultima = await api().get(`/api/cotizador/medida-paciente/${MARIA}`).set('Cookie', vendedora).expect(200);
      expect(ultima.body.medida.id).toBe(MEDIDA_MARIA);

      const deConsulta = (await dueno.query(`SELECT id FROM medidas WHERE paciente_id = $1 AND origen = 'consulta' LIMIT 1`, [ANA])).rows[0].id;
      await api().post(`/api/medidas/${deConsulta}/anular`).set('Cookie', clinico).expect(409);
      const auditoria = await dueno.query(`SELECT count(*)::int AS n FROM auditoria WHERE accion = 'anular_medida' AND entidad_id = $1`, [nuevaId]);
      expect(auditoria.rows[0].n).toBe(1);
    });

    it('nalux_app no puede cambiar los valores de una medida (solo activo)', async () => {
      const r = await dueno.query(
        `SELECT has_column_privilege('nalux_app', 'medidas', 'esfera_od', 'UPDATE') AS valores, has_column_privilege('nalux_app', 'medidas', 'activo', 'UPDATE') AS activo,
                has_table_privilege('nalux_app', 'medidas', 'DELETE') AS borrar`,
      );
      expect(r.rows[0]).toEqual({ valores: false, activo: true, borrar: false });
    });
  });

  // ---------------------------------------------------------------------------
  describe('Aislamiento Norte/Sur', () => {
    it('Sur no ve, no cuenta, no edita ni cotiza con materiales de Norte', async () => {
      const lista = await api().get('/api/cotizador/materiales').query({ estado: 'todos', tamano: 100 }).set('Cookie', adminSur).expect(200);
      const codigos = lista.body.datos.map((m: { codigo: string }) => m.codigo);
      expect(codigos).toContain('101');
      expect(lista.body.total).toBe(2); // el de la semilla y el creado en estas pruebas
      expect(codigos.filter((c: string) => c === '101')).toHaveLength(1);
      await api().get(`/api/cotizador/materiales/${MATERIAL_BLANCO}`).set('Cookie', adminSur).expect(404);
      await api().patch(`/api/cotizador/materiales/${MATERIAL_BLANCO}`).set('Cookie', adminSur).send({ codigo: '101', nombre: 'Hackeado' }).expect(404);
      await api().patch(`/api/cotizador/materiales/${MATERIAL_BLANCO}/estado`).set('Cookie', adminSur).send({ activo: false }).expect(404);
      await api()
        .post(`/api/cotizador/materiales/${MATERIAL_BLANCO}/tarifas`)
        .set('Cookie', adminSur)
        .send({ esferaDesde: '10', esferaHasta: '11', cilindroDesde: '0', cilindroHasta: '0', precio: '1' })
        .expect(404);
      await cotizar(adminSur, { materialId: MATERIAL_BLANCO, od: { esfera: '0' } }).expect(400);
      const propia = await cotizar(adminSur, { materialId: MATERIAL_SUR, od: { esfera: '0' } }).expect(201);
      expect(propia.body.od.precio).toBe(90);
      // Norte tampoco ve lo de Sur.
      await api().get(`/api/cotizador/materiales/${MATERIAL_SUR}`).set('Cookie', adminNorte).expect(404);
      await cotizar(vendedora, { materialId: MATERIAL_SUR, od: { esfera: '0' } }).expect(400);
      const clasificaciones = await api().get('/api/cotizador/opciones').set('Cookie', adminSur).expect(200);
      expect(clasificaciones.body.tipo_lente).toEqual([]);
    });

    it('una carga de Sur con códigos de Norte crea materiales propios y no toca los de Norte', async () => {
      const antesNorte = (await dueno.query(`SELECT nombre FROM materiales_cristal WHERE id = $1`, [MATERIAL_BLANCO])).rows[0].nombre;
      const archivo = await libroXlsx([['101', 'Material Demo Sur renombrado (ficticio)', null, null], [codigo(2), 'Nuevo de Sur (ficticio)', null, null]], null);
      const v = await subir(adminSur, 'validar', archivo).expect(201);
      expect(v.body).toMatchObject({ materialesNuevos: 1, materialesActualizados: 1, totalErrores: 0 });
      await subir(adminSur, 'confirmar', archivo).expect(201);
      expect((await dueno.query(`SELECT nombre FROM materiales_cristal WHERE id = $1`, [MATERIAL_BLANCO])).rows[0].nombre).toBe(antesNorte);
      await dueno.query(`UPDATE materiales_cristal SET nombre = 'Material Demo Sur' WHERE id = $1`, [MATERIAL_SUR]);
    });

    it('Sur no ve las medidas de Norte en el cotizador', async () => {
      await api().get(`/api/cotizador/medida-paciente/${MARIA}`).set('Cookie', adminSur).expect(404);
      await api().get(`/api/cotizador/medida-paciente/${PACIENTE_SUR}`).set('Cookie', adminSur).expect(200);
    });
  });
});
