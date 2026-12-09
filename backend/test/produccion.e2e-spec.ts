/**
 * H11 · Preparación de la publicación:
 * - la API no arranca en producción con valores de desarrollo (entorno-produccion.ts);
 * - encabezados de seguridad, CORS solo al origen del sistema y límite del cuerpo JSON;
 * - el script crear-organizacion.mjs crea una óptica real vacía, con su administradora,
 *   que ingresa, ve solo su óptica y no ve ningún dato de las ópticas de demostración.
 * Corre en la base de pruebas (nalux_test).
 */
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { promisify } from 'node:util';
import request = require('supertest');
import { AppModule } from '../src/app.module';
import { COOKIE_SESION } from '../src/auth/sesion';
import { configurarApp } from '../src/configurar-app';
import { problemasDeProduccion, validarEntornoProduccion } from '../src/entorno-produccion';
import { conexionDueno } from './utilidades';

const ejecutar = promisify(execFile);

const ENTORNO_BUENO = {
  NODE_ENV: 'production',
  JWT_SECRETO: 'x'.repeat(48),
  WEB_ORIGIN: 'https://sistema.optica-ejemplo.test',
  DB_NAME: 'nalux',
  DB_APP_PASSWORD: 'una-clave-larga-de-produccion',
  TRUST_PROXY: 'loopback',
  ARCHIVOS_DIR: '/var/lib/nalux/archivos',
};

describe('H11 · Configuración de producción', () => {
  it('acepta una configuración completa', () => {
    expect(problemasDeProduccion(ENTORNO_BUENO)).toEqual([]);
    expect(() => validarEntornoProduccion(ENTORNO_BUENO)).not.toThrow();
  });

  it('rechaza los valores de desarrollo y dice qué corregir', () => {
    const desarrollo = {
      NODE_ENV: 'production',
      JWT_SECRETO: 'cambia-este-secreto-de-desarrollo-por-uno-propio-0001',
      WEB_ORIGIN: 'http://localhost:3000',
      DB_NAME: 'nalux_dev',
      DB_APP_PASSWORD: 'nalux_app_dev',
      ARCHIVOS_DIR: '../almacen',
    };
    const problemas = problemasDeProduccion(desarrollo).join(' | ');
    expect(problemas).toContain('JWT_SECRETO es el de ejemplo');
    expect(problemas).toContain('https://');
    expect(problemas).toContain('localhost');
    expect(problemas).toContain('DB_APP_PASSWORD es la de desarrollo');
    expect(problemas).toContain('nalux_dev');
    expect(problemas).toContain('TRUST_PROXY');
    expect(problemas).toContain('ARCHIVOS_DIR');
    expect(() => validarEntornoProduccion(desarrollo)).toThrow('Configuración de producción incompleta');
  });

  it('fuera de producción no exige nada', () => {
    expect(() => validarEntornoProduccion({ NODE_ENV: 'development' })).not.toThrow();
  });
});

describe('H11 · Seguridad de la API y organización real', () => {
  let app: NestExpressApplication;
  const api = () => request(app.getHttpServer());
  const IP = '203.0.113.110';

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('envía los encabezados de seguridad y no delata la tecnología', async () => {
    const r = await api().get('/api/salud').expect(200);
    expect(r.headers['x-content-type-options']).toBe('nosniff');
    expect(r.headers['x-frame-options']).toBe('DENY');
    expect(r.headers['content-security-policy']).toBe("frame-ancestors 'none'");
    expect(r.headers['referrer-policy']).toBe('no-referrer');
    expect(r.headers['x-powered-by']).toBeUndefined();
    // HSTS solo en producción.
    expect(r.headers['strict-transport-security']).toBeUndefined();
  });

  it('CORS: solo el origen del sistema recibe permiso, con credenciales', async () => {
    const origen = process.env.WEB_ORIGIN ?? 'http://localhost:3000';
    const propio = await api().options('/api/sesion').set('Origin', origen).set('Access-Control-Request-Method', 'GET');
    expect(propio.headers['access-control-allow-origin']).toBe(origen);
    expect(propio.headers['access-control-allow-credentials']).toBe('true');
    const ajeno = await api().options('/api/sesion').set('Origin', 'https://otro-sitio.test').set('Access-Control-Request-Method', 'GET');
    expect(ajeno.headers['access-control-allow-origin']).not.toBe('https://otro-sitio.test');
  });

  it('rechaza un cuerpo JSON de más de 1 MB', async () => {
    const enorme = { identificador: 'x'.repeat(1_100_000), contrasena: 'y' };
    const r = await api().post('/api/auth/ingresar').set('X-Forwarded-For', IP).send(enorme);
    expect(r.status).toBe(413);
  });

  it('crear-organizacion.mjs crea una óptica vacía con su administradora, aislada de las demás', async () => {
    const marca = randomBytes(4).toString('hex');
    const contrasena = `Prueba-${randomBytes(8).toString('hex')}`;
    const usuario = `admin.real${marca}`;
    const script = join(__dirname, '..', '..', 'database', 'scripts', 'crear-organizacion.mjs');
    const { stdout } = await ejecutar(process.execPath, [script, '--pruebas', '--sin-preguntas'], {
      env: {
        ...process.env,
        DB_NAME_PRUEBAS: process.env.DB_NAME,
        NALUX_ORG_NOMBRE: `Óptica Prueba Real ${marca}`,
        NALUX_ORG_SLUG: `prueba-real-${marca}`,
        NALUX_ORG_SUFIJO: `real${marca}`,
        NALUX_ORG_PREFIJO: 'PR-',
        NALUX_SUCURSAL_NOMBRE: 'Sucursal Principal de Prueba',
        NALUX_ADMIN_NOMBRE: 'Administradora de Prueba',
        NALUX_ADMIN_CORREO: `admin-${marca}@optica-prueba.test`,
        NALUX_ADMIN_USUARIO: usuario,
        NALUX_ADMIN_CONTRASENA: contrasena,
      },
    });
    const creado = JSON.parse(stdout.trim().split('\n').pop()!) as { organizacionId: string; usuarioId: string; sucursalId: string };

    // Ingresa con la contraseña escrita al crearla; es administradora general de SU óptica.
    const ingreso = await api().post('/api/auth/ingresar').set('X-Forwarded-For', IP).send({ identificador: usuario, contrasena });
    expect(ingreso.status).toBe(200);
    const cookie = ([] as string[])
      .concat(ingreso.headers['set-cookie'] ?? [])
      .find((c) => c.startsWith(`${COOKIE_SESION}=`))!
      .split(';')[0];
    const sesion = await api().get('/api/sesion').set('Cookie', cookie).expect(200);
    expect(sesion.body.organizacion.id).toBe(creado.organizacionId);
    expect(sesion.body.usuario.esAdministradorGeneral).toBe(true);
    expect(sesion.body.sucursales.map((s: { id: string }) => s.id)).toEqual([creado.sucursalId]);

    // Sin datos ficticios mezclados: ni pacientes, ni productos, ni ventas, ni medios de pago.
    for (const ruta of ['/api/pacientes', '/api/inventario', '/api/ventas', '/api/medios-pago', '/api/plantillas']) {
      const r = await api().get(ruta).set('Cookie', cookie).expect(200);
      expect({ ruta, total: r.body.total }).toEqual({ ruta, total: 0 });
    }
    // Un paciente de la demostración no existe para ella.
    await api().get('/api/pacientes/a0000000-0000-4000-8000-000000000101').set('Cookie', cookie).expect(404);

    // La contraseña solo quedó como hash argon2id, y la creación quedó auditada.
    const dueno = await conexionDueno();
    try {
      const u = await dueno.query('SELECT hash_contrasena FROM usuarios WHERE id = $1', [creado.usuarioId]);
      expect(u.rows[0].hash_contrasena).toMatch(/^\$argon2id\$/);
      expect(u.rows[0].hash_contrasena).not.toContain(contrasena);
      const a = await dueno.query(
        "SELECT count(*)::int AS n FROM auditoria WHERE organizacion_id = $1 AND accion = 'crear_organizacion'",
        [creado.organizacionId],
      );
      expect(a.rows[0].n).toBe(1);
    } finally {
      await dueno.end();
    }
  });

  it('crear-organizacion.mjs no crea nada si el correo ya existe', async () => {
    const script = join(__dirname, '..', '..', 'database', 'scripts', 'crear-organizacion.mjs');
    const marca = randomBytes(4).toString('hex');
    await expect(
      ejecutar(process.execPath, [script, '--pruebas', '--sin-preguntas'], {
        env: {
          ...process.env,
          DB_NAME_PRUEBAS: process.env.DB_NAME,
          NALUX_ORG_NOMBRE: 'Óptica Repetida',
          NALUX_ORG_SLUG: `repetida-${marca}`,
          NALUX_ORG_SUFIJO: `rep${marca}`,
          NALUX_SUCURSAL_NOMBRE: 'Sucursal',
          NALUX_ADMIN_NOMBRE: 'Administradora',
          NALUX_ADMIN_CORREO: 'admin@demo-norte.test',
          NALUX_ADMIN_CONTRASENA: 'una-contrasena-larga',
        },
      }),
    ).rejects.toMatchObject({ stderr: expect.stringContaining('ya está registrado') });
    const dueno = await conexionDueno();
    try {
      const r = await dueno.query('SELECT count(*)::int AS n FROM organizaciones WHERE slug = $1', [`repetida-${marca}`]);
      expect(r.rows[0].n).toBe(0);
    } finally {
      await dueno.end();
    }
  });
});
