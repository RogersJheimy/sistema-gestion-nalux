/**
 * Login, sesión, bloqueo por intentos fallidos y aislamiento entre las dos ópticas de demostración.
 * Corre contra la base local con el rol nalux_app (el mismo que usa la API).
 * Requiere: pnpm db:migrar && pnpm db:semilla
 *
 * Todas las peticiones llevan X-Forwarded-For con IPs de documentación (203.0.113.0/24),
 * así las pruebas no bloquean la IP local. Al empezar, se borran los intentos de esas IPs
 * con el usuario dueño (database/.env): nalux_app no tiene privilegios sobre intentos_ingreso.
 */
import { Controller, Get, Req } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { parse } from 'dotenv';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';
import request = require('supertest');
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { RequierePermiso } from '../src/auth/decoradores';
import { COOKIE_SESION, PeticionConSesion, TokenSesion } from '../src/auth/sesion';
import { configurarApp } from '../src/configurar-app';
import { BaseDatosService } from '../src/contexto/base-datos.service';

const NORTE = 'a0000000-0000-4000-8000-000000000001';
const SUR = 'b0000000-0000-4000-8000-000000000001';
const PACIENTE_NORTE = 'a0000000-0000-4000-8000-0000000000d1';
const PACIENTE_SUR = 'b0000000-0000-4000-8000-0000000000d1';
const USUARIO_BLOQUEO = 'a0000000-0000-4000-8000-0000000000a4';
const VENDEDORA_NORTE = 'a0000000-0000-4000-8000-0000000000a2';
const CONTRASENA = 'Demo-2026!';
const CREDENCIALES_INVALIDAS = 'Correo, usuario o contraseña incorrectos';
const IP = '203.0.113.10';

/** Endpoints solo para estas pruebas: leen la base con el contexto de la petición. */
@Controller('prueba')
class PruebaController {
  constructor(private readonly baseDatos: BaseDatosService) {}

  @Get('pacientes')
  @RequierePermiso('pacientes.ver')
  async pacientes(@Req() peticion: PeticionConSesion) {
    const filas: { id: string }[] = await this.baseDatos.manager().query('SELECT id FROM pacientes ORDER BY id');
    return { organizacion: peticion.sesion!.organizacionId, ids: filas.map((f) => f.id) };
  }

  @Get('administracion')
  @RequierePermiso('usuarios.administrar')
  administracion() {
    return { ok: true };
  }
}

describe('Login y aislamiento entre ópticas', () => {
  let app: NestExpressApplication;
  let baseDatos: BaseDatosService;
  let dataSource: DataSource;
  let jwt: JwtService;

  const api = () => request(app.getHttpServer());

  function intentar(identificador: string, contrasena = CONTRASENA, ip = IP) {
    return api().post('/api/auth/ingresar').set('X-Forwarded-For', ip).send({ identificador, contrasena });
  }

  function cookieDe(r: request.Response): string | undefined {
    return ([] as string[])
      .concat(r.headers['set-cookie'] ?? [])
      .find((c) => c.startsWith(`${COOKIE_SESION}=`))
      ?.split(';')[0];
  }

  async function ingresar(identificador: string, ip = IP): Promise<string> {
    const r = await intentar(identificador, CONTRASENA, ip);
    expect(r.status).toBe(200);
    const cookie = cookieDe(r);
    expect(cookie).toBeDefined();
    return cookie!;
  }

  function tokenDe(cookie: string): TokenSesion {
    return jwt.verify<TokenSesion>(cookie.split('=')[1]);
  }

  /** Últimas acciones de auditoría de un usuario, más recientes primero. */
  async function auditoriaDe(organizacion: string, usuarioId: string, limite: number) {
    return baseDatos.enOrganizacion(organizacion, (m) =>
      m.query('SELECT accion, detalle FROM auditoria WHERE usuario_id = $1 ORDER BY id DESC LIMIT $2', [usuarioId, limite]),
    ) as Promise<{ accion: string; detalle: Record<string, string> }[]>;
  }

  beforeAll(async () => {
    const entorno = parse(readFileSync(join(__dirname, '..', '..', 'database', '.env')));
    const dueno = new Client({
      host: entorno.DB_HOST,
      port: Number(entorno.DB_PORT),
      database: entorno.DB_NAME,
      user: entorno.DB_OWNER_USER,
      password: entorno.DB_OWNER_PASSWORD,
    });
    await dueno.connect();
    await dueno.query(`DELETE FROM intentos_ingreso WHERE ip <<= '203.0.113.0/24'::inet OR clave = $1`, [`u:${USUARIO_BLOQUEO}`]);
    await dueno.end();

    const modulo = await Test.createTestingModule({ imports: [AppModule], controllers: [PruebaController] }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarApp(app);
    await app.init();
    baseDatos = app.get(BaseDatosService);
    dataSource = app.get(DataSource);
    jwt = app.get(JwtService);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('Ingreso', () => {
    it('ingresa con correo y con nombre de usuario; la cookie es httpOnly, SameSite=Lax y dura 8 horas', async () => {
      const r = await intentar('ADMIN@demo-norte.test');
      expect(r.status).toBe(200);
      const cookie = ([] as string[]).concat(r.headers['set-cookie'] ?? [])[0];
      expect(cookie).toMatch(/HttpOnly/i);
      expect(cookie).toMatch(/SameSite=Lax/i);
      expect(cookie).toMatch(/Max-Age=28800/);
      expect(cookie).not.toMatch(/Secure/i); // Secure solo con NODE_ENV=production
      expect(tokenDe(await ingresar('admin.norte')).org).toBe(NORTE);
      expect(tokenDe(await ingresar('  admin.sur  ')).org).toBe(SUR);
    });

    it.each([
      ['contraseña incorrecta', 'admin@demo-norte.test', 'otra-cosa'],
      ['correo inexistente', 'nadie@demo-norte.test', CONTRASENA],
      ['usuario inexistente', 'nadie', CONTRASENA],
      ['usuario desactivado', 'inactivo@demo-norte.test', CONTRASENA],
    ])('rechaza %s con el mismo mensaje', async (_caso, identificador, contrasena) => {
      const r = await intentar(identificador, contrasena);
      expect(r.status).toBe(401);
      expect(r.body.message).toBe(CREDENCIALES_INVALIDAS);
      expect(r.headers['set-cookie']).toBeUndefined();
    });

    it('valida el cuerpo con mensajes en español', async () => {
      const sinContrasena = await api().post('/api/auth/ingresar').set('X-Forwarded-For', IP).send({ identificador: 'admin.norte' });
      expect(sinContrasena.status).toBe(400);
      expect(sinContrasena.body.message).toBe('Ingresa tu contraseña');

      const vacio = await api().post('/api/auth/ingresar').set('X-Forwarded-For', IP).send({ identificador: '   ', contrasena: 'x' });
      expect(vacio.status).toBe(400);
      expect(vacio.body.message).toBe('Ingresa tu correo o usuario');

      const campoExtra = await api()
        .post('/api/auth/ingresar')
        .set('X-Forwarded-For', IP)
        .send({ identificador: 'admin.norte', contrasena: CONTRASENA, organizacion_id: SUR });
      expect(campoExtra.status).toBe(400);
      expect(campoExtra.body.message).toBe('El campo "organizacion_id" no está permitido');
    });

    it('sin sesión, con un token alterado o firmado con otro secreto responde 401', async () => {
      await api().get('/api/sesion').expect(401);
      const cookie = await ingresar('admin.sur');
      const alterado = cookie.slice(0, -3) + (cookie.endsWith('abc') ? 'xyz' : 'abc');
      await api().get('/api/sesion').set('Cookie', alterado).expect(401);
      const { sub, org, sid } = tokenDe(cookie);
      const falsificado = `${COOKIE_SESION}=${jwt.sign({ sub, org, sid }, { secret: 'otro-secreto-de-al-menos-32-caracteres!!' })}`;
      await api().get('/api/sesion').set('Cookie', falsificado).expect(401);
    });

    it('un token válido sin sesión en la base (sin sid) responde 401', async () => {
      const { sub, org } = tokenDe(await ingresar('admin.sur'));
      await api().get('/api/sesion').set('Cookie', `${COOKIE_SESION}=${jwt.sign({ sub, org })}`).expect(401);
    });

    it('/api/salud sigue siendo público', async () => {
      await api().get('/api/salud').expect(200);
    });

    it('registra el ingreso exitoso en auditoría con la IP y la sesión', async () => {
      const { sid } = tokenDe(await ingresar('vendedora.norte', '203.0.113.11'));
      const [ultima] = await auditoriaDe(NORTE, VENDEDORA_NORTE, 1);
      expect(ultima).toEqual({ accion: 'ingresar', detalle: { ip: '203.0.113.11', sesion_id: sid } });
    });
  });

  describe('GET /api/sesion', () => {
    it('vendedora: su óptica, sus sucursales, sus permisos y el vencimiento', async () => {
      const r = await api().get('/api/sesion').set('Cookie', await ingresar('vendedora.norte')).expect(200);
      expect(r.body.organizacion).toEqual({ id: NORTE, nombre: 'Óptica Demo Norte' });
      expect(r.body.usuario).toMatchObject({ id: VENDEDORA_NORTE, nombreUsuario: 'vendedora.norte', esAdministradorGeneral: false });
      expect(r.body.usuario.hashContrasena).toBeUndefined();
      expect(r.body.sucursales).toEqual([{ id: 'a0000000-0000-4000-8000-0000000000b1', nombre: 'Sucursal Central', tipo: 'sucursal' }]);
      expect(r.body.permisos).toContain('pacientes.ver');
      expect(r.body.permisos).not.toContain('usuarios.administrar');
      const restante = new Date(r.body.expiraEn).getTime() - Date.now();
      expect(restante).toBeGreaterThan(7.9 * 3600 * 1000);
      expect(restante).toBeLessThanOrEqual(8 * 3600 * 1000 + 5000);
    });

    it('administrador general: todo el catálogo de permisos y todas las sucursales activas de su óptica', async () => {
      const catalogo: { codigo: string }[] = await dataSource.query('SELECT codigo FROM permisos ORDER BY codigo');
      const r = await api().get('/api/sesion').set('Cookie', await ingresar('admin.norte')).expect(200);
      expect(r.body.permisos).toEqual(catalogo.map((p) => p.codigo));
      expect(r.body.sucursales.map((s: { nombre: string }) => s.nombre).sort()).toEqual(['Campaña Demo Enero', 'Sucursal Central']);
    });

    it('un usuario de Sur solo recibe datos de Sur', async () => {
      const r = await api().get('/api/sesion').set('Cookie', await ingresar('admin.sur')).expect(200);
      expect(r.body.organizacion.id).toBe(SUR);
      expect(r.body.sucursales).toEqual([{ id: 'b0000000-0000-4000-8000-0000000000b1', nombre: 'Sucursal Única', tipo: 'sucursal' }]);
    });
  });

  describe('Cierre y vencimiento de sesión', () => {
    it('después de salir, la misma cookie copiada ya no sirve, y queda en auditoría', async () => {
      const cookie = await ingresar('vendedora.norte');
      await api().get('/api/sesion').set('Cookie', cookie).expect(200);

      const r = await api().post('/api/auth/salir').set('Cookie', cookie).set('X-Forwarded-For', IP).expect(200);
      expect(([] as string[]).concat(r.headers['set-cookie'] ?? []).join()).toMatch(new RegExp(`${COOKIE_SESION}=;.*Expires=Thu, 01 Jan 1970`));

      await api().get('/api/sesion').set('Cookie', cookie).expect(401);
      const [ultima] = await auditoriaDe(NORTE, VENDEDORA_NORTE, 1);
      expect(ultima).toEqual({ accion: 'salir', detalle: { ip: IP, sesion_id: tokenDe(cookie).sid } });
    });

    it('salir cierra solo esa sesión, no las otras del mismo usuario', async () => {
      const una = await ingresar('vendedora.norte');
      const otra = await ingresar('vendedora.norte');
      await api().post('/api/auth/salir').set('Cookie', una).expect(200);
      await api().get('/api/sesion').set('Cookie', otra).expect(200);
    });

    it('salir sin cookie o con una cookie no válida responde 200 y borra la cookie', async () => {
      await api().post('/api/auth/salir').expect(200);
      await api().post('/api/auth/salir').set('Cookie', `${COOKIE_SESION}=basura`).expect(200);
    });

    it('una sesión vencida en la base responde 401 aunque el JWT siga vigente', async () => {
      const cookie = await ingresar('vendedora.norte');
      await baseDatos.enOrganizacion(NORTE, (m) =>
        m.query(`UPDATE sesiones SET creada_en = now() - interval '9 hours', expira_en = now() - interval '1 hour' WHERE id = $1`, [
          tokenDe(cookie).sid,
        ]),
      );
      await api().get('/api/sesion').set('Cookie', cookie).expect(401);
    });
  });

  describe('Límite de intentos fallidos', () => {
    it('por cuenta: tras 5 fallos (correo y usuario suman juntos) ni la contraseña correcta entra; queda en auditoría', async () => {
      const ip = '203.0.113.20';
      for (const identificador of ['bloqueo.norte', 'bloqueo@demo-norte.test', 'BLOQUEO.NORTE', 'bloqueo.norte', 'bloqueo@demo-norte.test']) {
        const r = await intentar(identificador, 'incorrecta', ip);
        expect(r.status).toBe(401);
        expect(r.body.message).toBe(CREDENCIALES_INVALIDAS);
      }
      const bloqueado = await intentar('bloqueo.norte', CONTRASENA, ip);
      expect(bloqueado.status).toBe(429);
      expect(bloqueado.body.message).toBe('Demasiados intentos fallidos. Vuelve a intentarlo en 15 minutos.');
      expect(bloqueado.headers['set-cookie']).toBeUndefined();
      // Bloqueada la cuenta, no la IP: otra cuenta entra desde la misma IP
      await ingresar('vendedora.norte', ip);
      // Ni siquiera desde otra IP
      expect((await intentar('bloqueo@demo-norte.test', CONTRASENA, '203.0.113.21')).status).toBe(429);

      const acciones = await auditoriaDe(NORTE, USUARIO_BLOQUEO, 7);
      expect(acciones.map((a) => [a.accion, a.detalle.motivo])).toEqual([
        ['ingreso_fallido', 'bloqueado'],
        ['ingreso_fallido', 'bloqueado'],
        ...Array(5).fill(['ingreso_fallido', 'contrasena']),
      ]);
      expect(acciones[2].detalle.ip).toBe(ip);
    });

    it('un identificador que no existe se bloquea igual (no delata si la cuenta existe)', async () => {
      const ip = '203.0.113.22';
      const inexistente = `nadie.${Date.now()}`;
      for (let i = 0; i < 5; i++) expect((await intentar(inexistente, 'x', ip)).status).toBe(401);
      const r = await intentar(inexistente, 'x', ip);
      expect(r.status).toBe(429);
      expect(r.body.message).toMatch(/^Demasiados intentos fallidos/);
    });

    it('un ingreso exitoso reinicia el contador de la cuenta', async () => {
      const ip = '203.0.113.23';
      for (let i = 0; i < 4; i++) expect((await intentar('admin.sur', 'x', ip)).status).toBe(401);
      await ingresar('admin.sur', ip);
      for (let i = 0; i < 4; i++) expect((await intentar('admin.sur', 'x', ip)).status).toBe(401);
      await ingresar('admin.sur', ip);
    });

    it('por IP: tras el máximo de fallos desde una IP (50 por defecto), ninguna cuenta entra desde ella; desde otra IP sí', async () => {
      const ip = '203.0.113.30';
      const maxFallosIp = Number(process.env.INGRESO_MAX_FALLOS_IP || 50);
      for (let i = 0; i < maxFallosIp; i++) expect((await intentar(`ip.${Date.now()}.${i}`, 'x', ip)).status).toBe(401);
      expect((await intentar('admin.norte', CONTRASENA, ip)).status).toBe(429);
      await ingresar('admin.norte', '203.0.113.31');
    });
  });

  describe('Permisos por endpoint', () => {
    it('la vendedora entra a lo que tiene marcado y no a lo demás', async () => {
      const cookie = await ingresar('vendedora.norte');
      await api().get('/api/prueba/pacientes').set('Cookie', cookie).expect(200);
      await api().get('/api/prueba/administracion').set('Cookie', cookie).expect(403);
    });

    it('el administrador general entra a todo', async () => {
      const cookie = await ingresar('admin.norte');
      await api().get('/api/prueba/administracion').set('Cookie', cookie).expect(200);
    });
  });

  describe('Aislamiento por la API (contexto por petición)', () => {
    it('Norte ve solo sus 6 pacientes (5 activos y 1 inactivo) y Sur solo su paciente', async () => {
      const norte = await api().get('/api/prueba/pacientes').set('Cookie', await ingresar('admin.norte')).expect(200);
      expect(norte.body.ids).toHaveLength(6);
      expect(norte.body.ids).not.toContain(PACIENTE_SUR);

      const sur = await api().get('/api/prueba/pacientes').set('Cookie', await ingresar('admin.sur')).expect(200);
      expect(sur.body.ids).toEqual([PACIENTE_SUR]);
    });

    it('la organización enviada por el cliente (encabezado, URL o cookie extra) se ignora', async () => {
      const r = await api()
        .get(`/api/prueba/pacientes?organizacion_id=${NORTE}`)
        .set('Cookie', [await ingresar('admin.sur'), `organizacion_id=${NORTE}`].join('; '))
        .set('X-Organizacion-Id', NORTE)
        .set('X-Organizacion', NORTE)
        .expect(200);
      expect(r.body.organizacion).toBe(SUR);
      expect(r.body.ids).toEqual([PACIENTE_SUR]);
    });

    it('un usuario de Sur no puede cerrar una sesión de Norte con su propia cookie', async () => {
      const norte = await ingresar('vendedora.norte');
      const sur = await ingresar('admin.sur');
      // Sur envía su cookie y además la de Norte como otro nombre: solo cuenta la cookie de sesión de Sur
      await api().post('/api/auth/salir').set('Cookie', [sur, `otra=${norte.split('=')[1]}`].join('; ')).expect(200);
      await api().get('/api/sesion').set('Cookie', norte).expect(200);
    });
  });

  describe.each([
    ['Norte', 'admin.norte', NORTE, SUR, PACIENTE_SUR, 6, 5],
    ['Sur', 'admin.sur', SUR, NORTE, PACIENTE_NORTE, 1, 1],
  ])('Aislamiento en la base: un usuario de %s', (_nombre, usuario, propia, ajena, pacienteAjeno, pacientesPropios, usuariosPropios) => {
    let organizacion: string;
    let sesionAjena: string;
    let usuarioAjeno: string;

    beforeAll(async () => {
      organizacion = tokenDe(await ingresar(usuario)).org;
      expect(organizacion).toBe(propia);
      const otra = tokenDe(await ingresar(ajena === NORTE ? 'admin.norte' : 'admin.sur'));
      sesionAjena = otra.sid;
      usuarioAjeno = otra.sub;
    });

    it('no puede leer al paciente ni la sesión de la otra óptica', async () => {
      const [pacientes, sesiones] = await baseDatos.enOrganizacion(organizacion, async (m) => [
        await m.query('SELECT * FROM pacientes WHERE id = $1', [pacienteAjeno]),
        await m.query('SELECT * FROM sesiones WHERE id = $1', [sesionAjena]),
      ]);
      expect(pacientes).toHaveLength(0);
      expect(sesiones).toHaveLength(0);
    });

    it('no puede contar datos de la otra óptica', async () => {
      const [r] = await baseDatos.enOrganizacion(organizacion, (m) =>
        m.query(
          `SELECT (SELECT count(*) FROM pacientes)::int AS pacientes,
                  (SELECT count(*) FROM pacientes WHERE organizacion_id = $1)::int AS pacientes_ajenos,
                  (SELECT count(*) FROM usuarios)::int AS usuarios,
                  (SELECT count(*) FROM sucursales WHERE organizacion_id = $1)::int AS sucursales_ajenas,
                  (SELECT count(*) FROM sesiones WHERE organizacion_id = $1)::int AS sesiones_ajenas,
                  (SELECT count(*) FROM auditoria WHERE organizacion_id = $1)::int AS auditoria_ajena`,
          [ajena],
        ),
      );
      expect(r).toEqual({
        pacientes: pacientesPropios,
        pacientes_ajenos: 0,
        usuarios: usuariosPropios,
        sucursales_ajenas: 0,
        sesiones_ajenas: 0,
        auditoria_ajena: 0,
      });
    });

    it('no puede editar al paciente ni cerrar la sesión de la otra óptica', async () => {
      // En un UPDATE, TypeORM devuelve [filas devueltas, filas afectadas]
      const [[, pacientes], [, sesiones]] = await baseDatos.enOrganizacion(organizacion, async (m) => [
        await m.query(`UPDATE pacientes SET ocupacion = 'Alterado' WHERE id = $1 RETURNING id`, [pacienteAjeno]),
        await m.query(`UPDATE sesiones SET cerrada_en = now() WHERE id = $1 RETURNING id`, [sesionAjena]),
      ]);
      expect(pacientes).toBe(0);
      expect(sesiones).toBe(0);
      const [original] = await baseDatos.enOrganizacion(ajena, (m) =>
        m.query(
          `SELECT (SELECT ocupacion FROM pacientes WHERE id = $1) AS ocupacion,
                  (SELECT cerrada_en FROM sesiones WHERE id = $2) AS cerrada_en`,
          [pacienteAjeno, sesionAjena],
        ),
      );
      expect(original.ocupacion).not.toBe('Alterado');
      expect(original.cerrada_en).toBeNull();
    });

    it('no puede crear datos a nombre de la otra óptica', async () => {
      await expect(
        baseDatos.enOrganizacion(organizacion, (m) =>
          m.query(`INSERT INTO pacientes (organizacion_id, tipo, nombres, apellidos) VALUES ($1, 'propio', 'Intruso', 'Prueba')`, [ajena]),
        ),
      ).rejects.toMatchObject({ driverError: { code: '42501' } }); // violación de la política RLS
      await expect(
        baseDatos.enOrganizacion(organizacion, (m) =>
          m.query(`INSERT INTO sesiones (organizacion_id, usuario_id, expira_en) VALUES ($1, $2, now() + interval '1 hour')`, [
            ajena,
            usuarioAjeno,
          ]),
        ),
      ).rejects.toMatchObject({ driverError: { code: '42501' } });
    });
  });

  it('sin contexto de organización la base no devuelve filas protegidas', async () => {
    const [r] = await dataSource.query(
      'SELECT (SELECT count(*) FROM pacientes)::int AS pacientes, (SELECT count(*) FROM usuarios)::int AS usuarios, (SELECT count(*) FROM sesiones)::int AS sesiones',
    );
    expect(r).toEqual({ pacientes: 0, usuarios: 0, sesiones: 0 });
  });

  it('el rol de la API no puede leer, escribir ni borrar intentos_ingreso ni sesiones directamente fuera de lo permitido', async () => {
    await expect(dataSource.query('SELECT count(*) FROM intentos_ingreso')).rejects.toMatchObject({ driverError: { code: '42501' } });
    await expect(dataSource.query(`INSERT INTO intentos_ingreso (clave, exitoso) VALUES ('x', true)`)).rejects.toMatchObject({
      driverError: { code: '42501' },
    });
    await expect(
      baseDatos.enOrganizacion(NORTE, (m) => m.query('DELETE FROM sesiones WHERE usuario_id = $1', [VENDEDORA_NORTE])),
    ).rejects.toMatchObject({ driverError: { code: '42501' } });
  });
});
