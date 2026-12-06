/**
 * H3 · Pacientes completo: CRUD, validación, permisos, duplicados, búsqueda sin tildes,
 * filtros, exportación, auditoría, contadores y aislamiento Norte/Sur.
 * Requiere: pnpm db:migrar && pnpm db:semilla
 *
 * Los pacientes que crean estas pruebas se borran al final con el usuario dueño (nalux),
 * para que las demás pruebas (que cuentan pacientes de la semilla) sigan valiendo.
 * La API (nalux_app) no puede borrar pacientes: nada se borra en el sistema.
 */
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { parse } from 'dotenv';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';
import request = require('supertest');
import { AppModule } from '../src/app.module';
import { COOKIE_SESION } from '../src/auth/sesion';
import { siguienteContador } from '../src/comun/contadores';
import { configurarApp } from '../src/configurar-app';
import { BaseDatosService } from '../src/contexto/base-datos.service';

const NORTE = 'a0000000-0000-4000-8000-000000000001';
const SUR = 'b0000000-0000-4000-8000-000000000001';
const SUCURSAL_CENTRAL = 'a0000000-0000-4000-8000-0000000000b1';
const CAMPANA_PASADA = 'a0000000-0000-4000-8000-0000000000b3';
const SUCURSAL_SUR = 'b0000000-0000-4000-8000-0000000000b1';
const PACIENTE_ANA = 'a0000000-0000-4000-8000-0000000000d1'; // Norte, C.I. 9000001, 1990-03-14
const PACIENTE_JOSE = 'a0000000-0000-4000-8000-0000000000d5'; // Norte, con tildes, campaña pasada
const PACIENTE_INACTIVO = 'a0000000-0000-4000-8000-0000000000d6';
const PACIENTE_SUR = 'b0000000-0000-4000-8000-0000000000d1';
const USUARIO_BLOQUEO = 'a0000000-0000-4000-8000-0000000000a4';
const CONTRASENA = 'Demo-2026!';
const IP = '203.0.113.70';
const CLAVE_CONTADOR = 'prueba_h3';

/** C.I. único por corrida, para que la prueba se pueda repetir. */
const sufijo = String(Date.now()).slice(-6);
const ci = (n: number) => `H3${sufijo}${n}`;

describe('H3 · Pacientes', () => {
  let app: NestExpressApplication;
  let baseDatos: BaseDatosService;
  let dueno: Client;
  const api = () => request(app.getHttpServer());
  const creados: string[] = [];

  async function ingresar(identificador: string): Promise<string> {
    const r = await api().post('/api/auth/ingresar').set('X-Forwarded-For', IP).send({ identificador, contrasena: CONTRASENA });
    expect(r.status).toBe(200);
    return ([] as string[])
      .concat(r.headers['set-cookie'] ?? [])
      .find((c) => c.startsWith(`${COOKIE_SESION}=`))!
      .split(';')[0];
  }

  let adminNorte: string;
  let vendedora: string;
  let clinico: string;
  let adminSur: string;
  let sinPermisos: string;

  const datosBase = (n: number) => ({
    tipo: 'propio',
    nombres: `Prueba H3 ${n}`,
    apellidos: `Automática ${sufijo}`,
    ci: ci(n),
    fechaNacimiento: '1980-05-20',
    celular: '+591 700-00000',
    direccion: 'Calle Ficticia 1',
    ocupacion: 'Tester',
  });

  async function crear(cookie: string, cuerpo: object, sucursal = SUCURSAL_CENTRAL) {
    const r = await api().post('/api/pacientes').set('Cookie', cookie).set('X-Sucursal-Id', sucursal).send(cuerpo);
    if (r.status === 201) creados.push(r.body.id);
    return r;
  }

  async function auditoria(organizacion: string, entidadId: string | null, accion: string) {
    return baseDatos.enOrganizacion(organizacion, (m) =>
      m.query(
        `SELECT accion, usuario_id, detalle FROM auditoria
          WHERE entidad = 'paciente' AND accion = $2 AND ($1::uuid IS NULL OR entidad_id = $1)
          ORDER BY id DESC LIMIT 1`,
        [entidadId, accion],
      ),
    ) as Promise<{ accion: string; usuario_id: string; detalle: Record<string, unknown> }[]>;
  }

  beforeAll(async () => {
    const entorno = parse(readFileSync(join(__dirname, '..', '..', 'database', '.env')));
    dueno = new Client({
      host: entorno.DB_HOST,
      port: Number(entorno.DB_PORT),
      database: entorno.DB_NAME,
      user: entorno.DB_OWNER_USER,
      password: entorno.DB_OWNER_PASSWORD,
    });
    await dueno.connect();
    // bloqueo.norte (sin permisos) puede quedar bloqueado por la prueba de aislamiento: se limpia antes de usarlo.
    await dueno.query(`DELETE FROM intentos_ingreso WHERE ip <<= '203.0.113.0/24'::inet OR clave = $1`, [`u:${USUARIO_BLOQUEO}`]);
    await dueno.query(`DELETE FROM contadores WHERE clave = $1`, [CLAVE_CONTADOR]);

    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarApp(app);
    await app.init();
    baseDatos = app.get(BaseDatosService);
    [adminNorte, vendedora, clinico, adminSur, sinPermisos] = await Promise.all([
      ingresar('admin.norte'),
      ingresar('vendedora.norte'),
      ingresar('clinico.norte'),
      ingresar('admin.sur'),
      ingresar('bloqueo.norte'), // usuario activo sin ningún permiso
    ]);
  });

  afterAll(async () => {
    // Deja la semilla como estaba (el inactivo y Ana pueden haber cambiado de estado en las pruebas).
    if (creados.length) {
      await dueno.query(`DELETE FROM auditoria WHERE entidad = 'paciente' AND entidad_id = ANY($1::uuid[])`, [creados]);
      await dueno.query(`DELETE FROM pacientes WHERE id = ANY($1::uuid[])`, [creados]);
    }
    await dueno.query(`UPDATE pacientes SET activo = true WHERE id = $1`, [PACIENTE_ANA]);
    await dueno.query(`UPDATE pacientes SET activo = false WHERE id = $1`, [PACIENTE_INACTIVO]);
    await dueno.query(`DELETE FROM contadores WHERE clave = $1`, [CLAVE_CONTADOR]);
    await dueno.end();
    await app.close();
  });

  describe('Registrar', () => {
    it('crea el paciente con la sucursal activa como sucursal de registro, edad calculada y auditoría', async () => {
      const r = await crear(vendedora, { ...datosBase(1), ci: ` ${ci(1).toLowerCase()} ` });
      expect(r.status).toBe(201);
      expect(r.body).toMatchObject({
        tipo: 'propio',
        nombres: 'Prueba H3 1',
        ci: ci(1), // recortado y en mayúsculas
        fecha_nacimiento: '1980-05-20',
        sucursal_registro_id: SUCURSAL_CENTRAL,
        sucursal_registro: 'Sucursal Central',
        creado_por: 'Vendedora Demo',
        activo: true,
        nro_historia: null,
      });
      expect(typeof r.body.edad).toBe('number');
      expect(r.body.edad).toBeGreaterThanOrEqual(46);

      const [a] = await auditoria(NORTE, r.body.id, 'crear');
      expect(a.usuario_id).toBe('a0000000-0000-4000-8000-0000000000a2');
      expect(a.detalle).toMatchObject({ sucursal_registro_id: SUCURSAL_CENTRAL, datos: { ci: ci(1), nombres: 'Prueba H3 1' } });
    });

    it('solo nombres, apellidos y tipo son obligatorios; vacíos opcionales se guardan como null', async () => {
      const r = await crear(adminNorte, { tipo: 'externo', nombres: '  Solo   Nombre ', apellidos: `Mínimo ${sufijo}`, ci: '', celular: '' });
      expect(r.status).toBe(201);
      expect(r.body).toMatchObject({ nombres: 'Solo Nombre', ci: null, celular: null, fecha_nacimiento: null, edad: null, tipo: 'externo' });
    });

    it('valida los datos con mensajes en español', async () => {
      const casos: [object, string][] = [
        [{ ...datosBase(9), nombres: '   ' }, 'Los nombres son obligatorios'],
        [{ ...datosBase(9), tipo: 'otro' }, 'El tipo debe ser "propio" o "externo"'],
        [{ ...datosBase(9), fechaNacimiento: '20/05/1980' }, 'La fecha de nacimiento debe tener el formato AAAA-MM-DD'],
        [{ ...datosBase(9), fechaNacimiento: '2001-02-30' }, 'La fecha de nacimiento no existe'],
        [{ ...datosBase(9), fechaNacimiento: '2999-01-01' }, 'La fecha de nacimiento no puede ser futura'],
        [{ ...datosBase(9), fechaNacimiento: '1899-12-31' }, 'La fecha de nacimiento no puede ser anterior a 1900'],
        [{ ...datosBase(9), celular: 'llamar' }, 'El celular solo puede tener números, espacios, "+" y "-"'],
        [{ ...datosBase(9), ci: 'x'.repeat(21) }, 'El C.I. no puede pasar de 20 caracteres'],
        [{ ...datosBase(9), organizacion_id: SUR }, 'El campo "organizacion_id" no está permitido'],
        [{ ...datosBase(9), sucursal_registro_id: CAMPANA_PASADA }, 'El campo "sucursal_registro_id" no está permitido'],
      ];
      for (const [cuerpo, mensaje] of casos) {
        const r = await crear(adminNorte, cuerpo);
        expect({ status: r.status, message: r.body.message }).toEqual({ status: 400, message: mensaje });
        expect(r.body.errores?.[0]?.campo).toBeDefined();
      }
    });

    it('exige sucursal activa (400) y válida para el usuario (403)', async () => {
      const sin = await api().post('/api/pacientes').set('Cookie', adminNorte).send(datosBase(8));
      expect(sin.status).toBe(400);
      // La campaña pasada no es vigente: no sirve como sucursal de registro
      const pasada = await crear(adminNorte, datosBase(8), CAMPANA_PASADA);
      expect(pasada.status).toBe(403);
    });
  });

  describe('Duplicados', () => {
    it('un C.I. repetido no se puede registrar (409) y devuelve el paciente existente', async () => {
      const r = await crear(adminNorte, { ...datosBase(2), ci: '9000001' });
      expect(r.status).toBe(409);
      expect(r.body.motivo).toBe('ci');
      expect(r.body.message).toContain('Prueba, Ana');
      expect(r.body.duplicados.map((p: { id: string }) => p.id)).toEqual([PACIENTE_ANA]);
      expect(r.body.errores[0].campo).toBe('ci');
    });

    it('nombre + fecha iguales (sin importar tildes ni mayúsculas) → 409 de aviso; con confirmarDuplicado se registra', async () => {
      const cuerpo = { ...datosBase(3), nombres: 'jose angel', apellidos: 'VARGAS TORREZ', fechaNacimiento: '1968-09-09' };
      const aviso = await crear(adminNorte, cuerpo);
      expect(aviso.status).toBe(409);
      expect(aviso.body.motivo).toBe('nombre_fecha');
      expect(aviso.body.duplicados.map((p: { id: string }) => p.id)).toEqual([PACIENTE_JOSE]);

      const confirmado = await crear(adminNorte, { ...cuerpo, confirmarDuplicado: true });
      expect(confirmado.status).toBe(201);
      const [a] = await auditoria(NORTE, confirmado.body.id, 'crear');
      expect(a.detalle.duplicado_confirmado).toBe(true);
    });

    it('un Nº HC repetido → 409 (es único por óptica; formato libre mientras NALUX lo define)', async () => {
      const primero = await crear(adminNorte, { ...datosBase(4), nroHistoria: `HC-${sufijo}` });
      expect(primero.status).toBe(201);
      expect(primero.body.nro_historia).toBe(`HC-${sufijo}`);
      const repetido = await crear(adminNorte, { ...datosBase(5), nroHistoria: `HC-${sufijo}` });
      expect(repetido.status).toBe(409);
      expect(repetido.body.motivo).toBe('nro_historia');
    });

    it('GET /posibles-duplicados encuentra por C.I. y por nombre + fecha, y excluye al propio paciente', async () => {
      const r = await api()
        .get('/api/pacientes/posibles-duplicados')
        .query({ ci: '9000001', nombres: 'José Ángel', apellidos: 'Vargas Tórrez', fechaNacimiento: '1968-09-09' })
        .set('Cookie', vendedora)
        .expect(200);
      expect(r.body.porCi.map((p: { id: string }) => p.id)).toEqual([PACIENTE_ANA]);
      expect(r.body.porNombreFecha.map((p: { id: string }) => p.id)).toContain(PACIENTE_JOSE);

      const excluido = await api()
        .get('/api/pacientes/posibles-duplicados')
        .query({ ci: '9000001', excluirId: PACIENTE_ANA })
        .set('Cookie', vendedora)
        .expect(200);
      expect(excluido.body.porCi).toEqual([]);
    });

    it('el mismo C.I. puede existir en otra óptica', async () => {
      const r = await crear(adminSur, { ...datosBase(6), ci: '9000002' }, SUCURSAL_SUR); // 9000002 es de Luis en Norte
      expect(r.status).toBe(201);
    });
  });

  describe('Ficha, edición y estado', () => {
    let id: string;

    beforeAll(async () => {
      const r = await crear(adminNorte, datosBase(7));
      expect(r.status).toBe(201);
      id = r.body.id;
    });

    it('GET /:id devuelve la ficha con edad; un id inexistente o no uuid → 404', async () => {
      const r = await api().get(`/api/pacientes/${id}`).set('Cookie', clinico).expect(200);
      expect(r.body).toMatchObject({ id, direccion: 'Calle Ficticia 1', ocupacion: 'Tester', creado_por: 'Administradora Demo Norte' });
      expect(r.body.edad).toBeGreaterThanOrEqual(46);
      await api().get('/api/pacientes/a0000000-0000-4000-8000-0000000000ff').set('Cookie', adminNorte).expect(404);
      await api().get('/api/pacientes/no-es-uuid').set('Cookie', adminNorte).expect(404);
    });

    it('PATCH edita y audita solo lo que cambió (antes y después)', async () => {
      const r = await api()
        .patch(`/api/pacientes/${id}`)
        .set('Cookie', vendedora)
        .send({ ...datosBase(7), ocupacion: 'Ingeniera', celular: '', tipo: 'externo' })
        .expect(200);
      expect(r.body).toMatchObject({ ocupacion: 'Ingeniera', celular: null, tipo: 'externo' });
      const [a] = await auditoria(NORTE, id, 'editar');
      expect(a.detalle.cambios).toEqual({
        ocupacion: { antes: 'Tester', despues: 'Ingeniera' },
        celular: { antes: '+591 700-00000', despues: null },
        tipo: { antes: 'propio', despues: 'externo' },
      });
    });

    it('PATCH sin cambios no deja auditoría nueva', async () => {
      const antes = await auditoria(NORTE, id, 'editar');
      await api()
        .patch(`/api/pacientes/${id}`)
        .set('Cookie', vendedora)
        .send({ ...datosBase(7), ocupacion: 'Ingeniera', celular: null, tipo: 'externo' })
        .expect(200);
      expect(await auditoria(NORTE, id, 'editar')).toEqual(antes);
    });

    it('PATCH valida y no deja usar un C.I. de otro paciente', async () => {
      const r = await api().patch(`/api/pacientes/${id}`).set('Cookie', adminNorte).send({ ...datosBase(7), ci: '9000003' });
      expect(r.status).toBe(409);
      expect(r.body.motivo).toBe('ci');
      await api().patch(`/api/pacientes/${id}`).set('Cookie', adminNorte).send({ ...datosBase(7), apellidos: '' }).expect(400);
    });

    it('desactivar y reactivar: la fila no se borra, se filtra por estado y queda en auditoría', async () => {
      const off = await api().patch(`/api/pacientes/${id}/estado`).set('Cookie', vendedora).send({ activo: false }).expect(200);
      expect(off.body.activo).toBe(false);
      expect((await auditoria(NORTE, id, 'desactivar')).length).toBe(1);

      const activos = await api().get('/api/pacientes').query({ busqueda: ci(7) }).set('Cookie', adminNorte).expect(200);
      expect(activos.body.total).toBe(0);
      const inactivos = await api().get('/api/pacientes').query({ busqueda: ci(7), estado: 'inactivos' }).set('Cookie', adminNorte).expect(200);
      expect(inactivos.body.datos.map((p: { id: string }) => p.id)).toEqual([id]);
      await api().get(`/api/pacientes/${id}`).set('Cookie', adminNorte).expect(200); // la ficha sigue disponible

      const on = await api().patch(`/api/pacientes/${id}/estado`).set('Cookie', adminNorte).send({ activo: true }).expect(200);
      expect(on.body.activo).toBe(true);
      expect((await auditoria(NORTE, id, 'reactivar')).length).toBe(1);
      await api().patch(`/api/pacientes/${id}/estado`).set('Cookie', adminNorte).send({ activo: 'no' }).expect(400);
    });
  });

  describe('Listado: búsqueda sin tildes y filtros', () => {
    it('busca sin tildes ni mayúsculas, por palabras en cualquier orden', async () => {
      for (const busqueda of ['jose angel', 'TORREZ jose', 'Tórrez', 'vargas 9000005', '70000005']) {
        const r = await api().get('/api/pacientes').query({ busqueda }).set('Cookie', adminNorte).expect(200);
        expect(r.body.datos.map((p: { id: string }) => p.id)).toContain(PACIENTE_JOSE);
      }
      const nada = await api().get('/api/pacientes').query({ busqueda: 'jose prueba' }).set('Cookie', adminNorte).expect(200);
      expect(nada.body.datos.map((p: { id: string }) => p.id)).not.toContain(PACIENTE_JOSE);
    });

    it('filtra por tipo, sucursal de registro y estado', async () => {
      const externos = await api().get('/api/pacientes').query({ tipo: 'externo', tamano: 100 }).set('Cookie', adminNorte).expect(200);
      expect(externos.body.datos.every((p: { tipo: string }) => p.tipo === 'externo')).toBe(true);
      expect(externos.body.datos.map((p: { apellidos: string }) => p.apellidos)).toContain('Demo');

      const campana = await api().get('/api/pacientes').query({ sucursalId: CAMPANA_PASADA }).set('Cookie', adminNorte).expect(200);
      expect(campana.body.datos.map((p: { id: string }) => p.id)).toEqual([PACIENTE_JOSE]);

      const inactivos = await api().get('/api/pacientes').query({ estado: 'inactivos' }).set('Cookie', adminNorte).expect(200);
      expect(inactivos.body.datos.map((p: { id: string }) => p.id)).toContain(PACIENTE_INACTIVO);
      const activos = await api().get('/api/pacientes').query({ tamano: 100 }).set('Cookie', adminNorte).expect(200);
      expect(activos.body.datos.map((p: { id: string }) => p.id)).not.toContain(PACIENTE_INACTIVO);
      const todos = await api().get('/api/pacientes').query({ estado: 'todos', tamano: 100 }).set('Cookie', adminNorte).expect(200);
      expect(todos.body.total).toBe(activos.body.total + inactivos.body.total);
    });

    it('ordena por edad: ascendente = menores primero', async () => {
      const asc = await api().get('/api/pacientes').query({ orden: 'edad', direccion: 'asc', tamano: 100 }).set('Cookie', adminNorte).expect(200);
      const edades = asc.body.datos.map((p: { edad: number | null }) => p.edad).filter((e: number | null) => e !== null);
      expect(edades.length).toBeGreaterThan(2);
      expect(edades).toEqual([...edades].sort((a: number, b: number) => a - b));
      const desc = await api().get('/api/pacientes').query({ orden: 'edad', direccion: 'desc' }).set('Cookie', adminNorte).expect(200);
      expect(desc.body.datos[0].fecha_nacimiento).toBe('1968-09-09'); // José (y su duplicado confirmado): los mayores
    });

    it('valida los filtros', async () => {
      await api().get('/api/pacientes').query({ tipo: 'vip' }).set('Cookie', adminNorte).expect(400);
      await api().get('/api/pacientes').query({ sucursalId: 'x' }).set('Cookie', adminNorte).expect(400);
      await api().get('/api/pacientes').query({ estado: 'borrados' }).set('Cookie', adminNorte).expect(400);
    });

    it('GET /filtros lista sucursales y campañas de la óptica, incluida la pasada', async () => {
      const r = await api().get('/api/pacientes/filtros').set('Cookie', vendedora).expect(200);
      const ids = r.body.sucursales.map((s: { id: string }) => s.id);
      expect(ids).toEqual(expect.arrayContaining([SUCURSAL_CENTRAL, CAMPANA_PASADA]));
      expect(ids).not.toContain(SUCURSAL_SUR);
    });
  });

  describe('Exportación', () => {
    it('Excel: archivo xlsx con los filtros aplicados y registro en auditoría', async () => {
      const r = await api()
        .get('/api/pacientes/exportar')
        .query({ formato: 'xlsx', sucursalId: CAMPANA_PASADA })
        .set('Cookie', vendedora)
        .buffer(true)
        .parse((res, cb) => {
          const partes: Buffer[] = [];
          res.on('data', (p: Buffer) => partes.push(p));
          res.on('end', () => cb(null, Buffer.concat(partes)));
        })
        .expect(200);
      expect(r.headers['content-type']).toContain('spreadsheetml');
      expect(r.headers['content-disposition']).toMatch(/attachment; filename="pacientes-\d{4}-\d{2}-\d{2}\.xlsx"/);
      expect((r.body as Buffer).subarray(0, 2).toString()).toBe('PK'); // un .xlsx es un zip

      const [a] = await auditoria(NORTE, null, 'exportar');
      expect(a.usuario_id).toBe('a0000000-0000-4000-8000-0000000000a2');
      expect(a.detalle).toMatchObject({ formato: 'xlsx', filas: 1, filtros: { sucursal_id: CAMPANA_PASADA, estado: 'activos' } });
    });

    it('PDF: archivo pdf', async () => {
      const r = await api()
        .get('/api/pacientes/exportar')
        .query({ formato: 'pdf', busqueda: 'prueba' })
        .set('Cookie', adminNorte)
        .buffer(true)
        .parse((res, cb) => {
          const partes: Buffer[] = [];
          res.on('data', (p: Buffer) => partes.push(p));
          res.on('end', () => cb(null, Buffer.concat(partes)));
        })
        .expect(200);
      expect(r.headers['content-type']).toBe('application/pdf');
      expect((r.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
    });

    it('formato obligatorio y válido', async () => {
      await api().get('/api/pacientes/exportar').set('Cookie', adminNorte).expect(400);
      await api().get('/api/pacientes/exportar').query({ formato: 'csv' }).set('Cookie', adminNorte).expect(400);
    });
  });

  describe('Permisos', () => {
    it('sin sesión → 401', async () => {
      await api().get('/api/pacientes').expect(401);
      await api().get(`/api/pacientes/${PACIENTE_ANA}`).expect(401);
      await api().post('/api/pacientes').send(datosBase(10)).expect(401);
    });

    it('sin pacientes.ver → 403 en listar, filtros, ficha y exportar', async () => {
      for (const ruta of ['/api/pacientes', '/api/pacientes/filtros', `/api/pacientes/${PACIENTE_ANA}`, '/api/pacientes/exportar?formato=pdf']) {
        const r = await api().get(ruta).set('Cookie', sinPermisos);
        expect({ ruta, status: r.status }).toEqual({ ruta, status: 403 });
      }
    });

    it('con solo pacientes.ver (clinico.norte) → ve, pero no crea, edita, desactiva ni busca duplicados', async () => {
      await api().get('/api/pacientes').set('Cookie', clinico).expect(200);
      await api().get(`/api/pacientes/${PACIENTE_ANA}`).set('Cookie', clinico).expect(200);
      expect((await crear(clinico, datosBase(11))).status).toBe(403);
      await api().patch(`/api/pacientes/${PACIENTE_ANA}`).set('Cookie', clinico).send(datosBase(11)).expect(403);
      await api().patch(`/api/pacientes/${PACIENTE_ANA}/estado`).set('Cookie', clinico).send({ activo: false }).expect(403);
      await api().get('/api/pacientes/posibles-duplicados?ci=9000001').set('Cookie', clinico).expect(403);
    });
  });

  describe('Contadores (preparados para el Nº HC)', () => {
    it('siguiente_contador numera 1, 2… por óptica, independiente entre Norte y Sur', async () => {
      const norte1 = await baseDatos.enOrganizacion(NORTE, (m) => siguienteContador(m, CLAVE_CONTADOR));
      const norte2 = await baseDatos.enOrganizacion(NORTE, (m) => siguienteContador(m, CLAVE_CONTADOR));
      const sur1 = await baseDatos.enOrganizacion(SUR, (m) => siguienteContador(m, CLAVE_CONTADOR));
      expect([norte1, norte2, sur1]).toEqual([1, 2, 1]);
    });

    it('sin contexto de organización no numera', async () => {
      await expect(baseDatos.enOrganizacion('', (m) => siguienteContador(m, CLAVE_CONTADOR))).rejects.toThrow();
    });
  });

  describe('Aislamiento Norte/Sur', () => {
    it('Sur no lee, cuenta ni encuentra pacientes de Norte', async () => {
      await api().get(`/api/pacientes/${PACIENTE_ANA}`).set('Cookie', adminSur).expect(404);
      const todos = await api().get('/api/pacientes').query({ estado: 'todos', tamano: 100 }).set('Cookie', adminSur).expect(200);
      const ids = todos.body.datos.map((p: { id: string }) => p.id);
      expect(ids).toContain(PACIENTE_SUR);
      expect(ids).not.toContain(PACIENTE_ANA);
      expect(ids).not.toContain(PACIENTE_JOSE);
      const busqueda = await api().get('/api/pacientes').query({ busqueda: 'jose angel' }).set('Cookie', adminSur).expect(200);
      expect(busqueda.body.total).toBe(0);
      const filtro = await api().get('/api/pacientes').query({ sucursalId: SUCURSAL_CENTRAL }).set('Cookie', adminSur).expect(200);
      expect(filtro.body.total).toBe(0);
    });

    it('Sur no ve pacientes de Norte en posibles duplicados ni en la exportación', async () => {
      const dup = await api()
        .get('/api/pacientes/posibles-duplicados')
        .query({ ci: '9000005', nombres: 'José Ángel', apellidos: 'Vargas Tórrez', fechaNacimiento: '1968-09-09' })
        .set('Cookie', adminSur)
        .expect(200);
      expect(dup.body).toEqual({ porCi: [], porNombreFecha: [] });

      await api().get('/api/pacientes/exportar').query({ formato: 'xlsx', busqueda: 'Vargas' }).set('Cookie', adminSur).expect(200);
      const [a] = await auditoria(SUR, null, 'exportar');
      expect(a.detalle.filas).toBe(0);
    });

    it('Sur no puede editar ni desactivar pacientes de Norte (404) y nada cambia', async () => {
      await api().patch(`/api/pacientes/${PACIENTE_ANA}`).set('Cookie', adminSur).send({ ...datosBase(12), nombres: 'Intruso' }).expect(404);
      await api().patch(`/api/pacientes/${PACIENTE_ANA}/estado`).set('Cookie', adminSur).send({ activo: false }).expect(404);
      const ana = await api().get(`/api/pacientes/${PACIENTE_ANA}`).set('Cookie', adminNorte).expect(200);
      expect(ana.body).toMatchObject({ nombres: 'Ana', activo: true });
    });

    it('Sur no puede registrar pacientes en una sucursal de Norte', async () => {
      const r = await crear(adminSur, datosBase(13), SUCURSAL_CENTRAL);
      expect(r.status).toBe(403);
    });

    it('un paciente creado por Sur queda en Sur aunque el cuerpo diga otra cosa', async () => {
      const r = await crear(adminSur, { ...datosBase(14), organizacionId: NORTE }, SUCURSAL_SUR);
      expect(r.status).toBe(400); // campo no permitido
      const ok = await crear(adminSur, datosBase(14), SUCURSAL_SUR);
      expect(ok.status).toBe(201);
      await api().get(`/api/pacientes/${ok.body.id}`).set('Cookie', adminNorte).expect(404);
      const [fila] = (await dueno.query('SELECT organizacion_id, creado_por FROM pacientes WHERE id = $1', [ok.body.id])).rows;
      expect(fila).toEqual({ organizacion_id: SUR, creado_por: 'b0000000-0000-4000-8000-0000000000a1' });
    });

    it('la administradora de Norte sigue sin ver nada de Sur', async () => {
      await api().get(`/api/pacientes/${PACIENTE_SUR}`).set('Cookie', adminNorte).expect(404);
    });
  });
});
