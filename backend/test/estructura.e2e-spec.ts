/**
 * H2 · Estructura del sistema: permisos por endpoint, sucursal activa, preferencias
 * del usuario y listado paginado de pacientes (con aislamiento entre ópticas).
 * Corre en la base de pruebas (nalux_test): pnpm --filter backend test:e2e la rehace antes.
 */
import { Controller, Get, Req } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request = require('supertest');
import { AppModule } from '../src/app.module';
import { RequiereAlgunPermiso, RequierePermiso, RequiereSucursal } from '../src/auth/decoradores';
import { COOKIE_SESION, PeticionConSesion } from '../src/auth/sesion';
import { configurarApp } from '../src/configurar-app';

const SUCURSAL_CENTRAL = 'a0000000-0000-4000-8000-0000000000b1';
const CAMPANA_ENERO = 'a0000000-0000-4000-8000-0000000000b2';
const CAMPANA_PASADA = 'a0000000-0000-4000-8000-0000000000b3';
const SUCURSAL_SUR = 'b0000000-0000-4000-8000-0000000000b1';
const PACIENTE_SUR = 'b0000000-0000-4000-8000-0000000000d1';
const CONTRASENA = 'Demo-2026!';
const IP = '203.0.113.60';

/** Endpoints solo para estas pruebas. */
@Controller('prueba-h2')
class PruebaH2Controller {
  @Get('sucursal')
  @RequiereSucursal()
  sucursal(@Req() peticion: PeticionConSesion) {
    return { sucursalId: peticion.sesion!.sucursalId };
  }

  @Get('sucursal-opcional')
  sucursalOpcional(@Req() peticion: PeticionConSesion) {
    return { sucursalId: peticion.sesion!.sucursalId ?? null };
  }

  @Get('caja')
  @RequiereAlgunPermiso('caja.ver_propia', 'caja.ver_sucursal')
  caja() {
    return { ok: true };
  }

  @Get('reportes')
  @RequiereAlgunPermiso('reportes.ver', 'caja.ver_sucursal')
  reportes() {
    return { ok: true };
  }

  @Get('administracion')
  @RequierePermiso('usuarios.administrar')
  administracion() {
    return { ok: true };
  }
}

describe('H2 · Estructura del sistema', () => {
  let app: NestExpressApplication;
  const api = () => request(app.getHttpServer());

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
  let adminSur: string;

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({ imports: [AppModule], controllers: [PruebaH2Controller] }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarApp(app);
    await app.init();
    [adminNorte, vendedora, adminSur] = await Promise.all([ingresar('admin.norte'), ingresar('vendedora.norte'), ingresar('admin.sur')]);
  });

  afterAll(async () => {
    // Deja las preferencias de la vendedora como en la semilla.
    await api().patch('/api/sesion/preferencias').set('Cookie', vendedora).send({ tema: 'claro', menuReducido: false });
    await app.close();
  });

  describe('Permisos por endpoint', () => {
    it('un usuario sin el permiso recibe 403 con mensaje en español', async () => {
      const r = await api().get('/api/prueba-h2/administracion').set('Cookie', vendedora);
      expect(r.status).toBe(403);
      expect(r.body.message).toBe('No tienes permiso para realizar esta acción');
    });

    it('@RequiereAlgunPermiso: basta con uno de la lista', async () => {
      await api().get('/api/prueba-h2/caja').set('Cookie', vendedora).expect(200); // tiene caja.ver_propia
      await api().get('/api/prueba-h2/reportes').set('Cookie', vendedora).expect(403); // no tiene ninguno
      await api().get('/api/prueba-h2/reportes').set('Cookie', adminNorte).expect(200); // administrador general
    });

    it('GET /api/pacientes exige pacientes.ver y sesión', async () => {
      await api().get('/api/pacientes').expect(401);
      await api().get('/api/pacientes').set('Cookie', vendedora).expect(200);
    });
  });

  describe('Sucursal activa (X-Sucursal-Id)', () => {
    it('acepta una sucursal asignada al usuario', async () => {
      const r = await api().get('/api/prueba-h2/sucursal').set('Cookie', vendedora).set('X-Sucursal-Id', SUCURSAL_CENTRAL).expect(200);
      expect(r.body.sucursalId).toBe(SUCURSAL_CENTRAL);
    });

    it('rechaza una sucursal de su óptica que no tiene asignada', async () => {
      const r = await api().get('/api/prueba-h2/sucursal').set('Cookie', vendedora).set('X-Sucursal-Id', CAMPANA_ENERO);
      expect(r.status).toBe(403);
      expect(r.body.message).toBe('No tienes acceso a esa sucursal');
    });

    it('rechaza una sucursal de otra óptica, también para el administrador general', async () => {
      await api().get('/api/prueba-h2/sucursal').set('Cookie', vendedora).set('X-Sucursal-Id', SUCURSAL_SUR).expect(403);
      await api().get('/api/prueba-h2/sucursal').set('Cookie', adminNorte).set('X-Sucursal-Id', SUCURSAL_SUR).expect(403);
      await api().get('/api/pacientes').set('Cookie', adminSur).set('X-Sucursal-Id', SUCURSAL_CENTRAL).expect(403);
    });

    it('el administrador general puede usar cualquier sucursal vigente de su óptica', async () => {
      await api().get('/api/prueba-h2/sucursal').set('Cookie', adminNorte).set('X-Sucursal-Id', CAMPANA_ENERO).expect(200);
    });

    it('una campaña terminada no se puede elegir, ni siquiera el administrador general', async () => {
      await api().get('/api/prueba-h2/sucursal').set('Cookie', adminNorte).set('X-Sucursal-Id', CAMPANA_PASADA).expect(403);
    });

    it('un valor que no es uuid → 400; sin encabezado → 400 solo donde se exige', async () => {
      const r = await api().get('/api/prueba-h2/sucursal').set('Cookie', vendedora).set('X-Sucursal-Id', "x' OR 1=1 --");
      expect(r.status).toBe(400);
      expect(r.body.message).toBe('La sucursal indicada no es válida');
      const sin = await api().get('/api/prueba-h2/sucursal').set('Cookie', vendedora);
      expect(sin.status).toBe(400);
      expect(sin.body.message).toBe('Elige una sucursal para continuar');
      const opcional = await api().get('/api/prueba-h2/sucursal-opcional').set('Cookie', vendedora).expect(200);
      expect(opcional.body.sucursalId).toBeNull();
    });
  });

  describe('GET /api/sesion: sucursales vigentes', () => {
    it('el administrador general ve las vigentes de su óptica, sin la campaña pasada', async () => {
      const r = await api().get('/api/sesion').set('Cookie', adminNorte).expect(200);
      const ids = r.body.sucursales.map((s: { id: string }) => s.id);
      expect(ids).toEqual(expect.arrayContaining([SUCURSAL_CENTRAL, CAMPANA_ENERO]));
      expect(ids).not.toContain(CAMPANA_PASADA);
      expect(ids).not.toContain(SUCURSAL_SUR);
    });

    it('la vendedora ve solo su sucursal', async () => {
      const r = await api().get('/api/sesion').set('Cookie', vendedora).expect(200);
      expect(r.body.sucursales.map((s: { id: string }) => s.id)).toEqual([SUCURSAL_CENTRAL]);
    });
  });

  describe('PATCH /api/sesion/preferencias', () => {
    it('guarda tema y menú reducido del propio usuario y se reflejan en /api/sesion', async () => {
      const r = await api().patch('/api/sesion/preferencias').set('Cookie', vendedora).send({ tema: 'oscuro' }).expect(200);
      expect(r.body).toEqual({ tema: 'oscuro', menuReducido: false });
      await api().patch('/api/sesion/preferencias').set('Cookie', vendedora).send({ menuReducido: true }).expect(200);
      const sesion = await api().get('/api/sesion').set('Cookie', vendedora).expect(200);
      expect(sesion.body.usuario.preferencias).toEqual({ tema: 'oscuro', menuReducido: true });
      // No toca a otros usuarios.
      const otro = await api().get('/api/sesion').set('Cookie', adminNorte).expect(200);
      expect(otro.body.usuario.preferencias.tema).toBe('claro');
    });

    it('rechaza valores inválidos y campos no permitidos', async () => {
      const tema = await api().patch('/api/sesion/preferencias').set('Cookie', vendedora).send({ tema: 'azul' });
      expect(tema.status).toBe(400);
      expect(tema.body.message).toBe('El tema debe ser "claro" u "oscuro"');
      await api().patch('/api/sesion/preferencias').set('Cookie', vendedora).send({ menuReducido: 'si' }).expect(400);
      const extra = await api().patch('/api/sesion/preferencias').set('Cookie', vendedora).send({ usuarioId: 'otro', tema: 'claro' });
      expect(extra.status).toBe(400);
      expect(extra.body.message).toBe('El campo "usuarioId" no está permitido');
    });

    it('sin sesión → 401', async () => {
      await api().patch('/api/sesion/preferencias').send({ tema: 'oscuro' }).expect(401);
    });
  });

  describe('GET /api/pacientes: paginación estándar y aislamiento', () => {
    it('devuelve { datos, total, pagina, tamano, paginas }', async () => {
      const r = await api().get('/api/pacientes?pagina=1&tamano=2').set('Cookie', adminNorte).expect(200);
      // 5 activos en Norte (el inactivo no aparece por defecto)
      expect(r.body).toMatchObject({ total: 5, pagina: 1, tamano: 2, paginas: 3 });
      expect(r.body.datos).toHaveLength(2);
      const p2 = await api().get('/api/pacientes?pagina=2&tamano=2').set('Cookie', adminNorte).expect(200);
      const p3 = await api().get('/api/pacientes?pagina=3&tamano=2').set('Cookie', adminNorte).expect(200);
      const todos = [...r.body.datos, ...p2.body.datos, ...p3.body.datos].map((p: { id: string }) => p.id);
      expect(new Set(todos).size).toBe(5); // sin repetidos entre páginas
    });

    it('ordena por columnas permitidas e ignora las que no lo son', async () => {
      const asc = await api().get('/api/pacientes?orden=apellidos&direccion=asc').set('Cookie', adminNorte).expect(200);
      expect(asc.body.datos.map((p: { apellidos: string }) => p.apellidos)).toEqual(['Demo', 'Ejemplo', 'Ficticio', 'Prueba', 'Vargas Tórrez']);
      const desc = await api().get('/api/pacientes?orden=apellidos&direccion=desc').set('Cookie', adminNorte).expect(200);
      expect(desc.body.datos[0].apellidos).toBe('Vargas Tórrez');
      const raro = await api().get('/api/pacientes?orden=' + encodeURIComponent('id; DROP TABLE pacientes')).set('Cookie', adminNorte).expect(200);
      expect(raro.body.total).toBe(5);
    });

    it('busca por nombre, apellido, C.I. o celular en el servidor', async () => {
      const nombre = await api().get('/api/pacientes?busqueda=ana%20prueba').set('Cookie', adminNorte).expect(200);
      expect(nombre.body.datos.map((p: { nombres: string }) => p.nombres)).toEqual(['Ana']);
      const ci = await api().get('/api/pacientes?busqueda=9000002').set('Cookie', adminNorte).expect(200);
      expect(ci.body.datos.map((p: { apellidos: string }) => p.apellidos)).toEqual(['Ejemplo']);
      const comodin = await api().get('/api/pacientes?busqueda=%25').set('Cookie', adminNorte).expect(200);
      expect(comodin.body.total).toBe(0); // "%" se busca literal, no como comodín
    });

    it('valida los parámetros con mensajes en español', async () => {
      const r = await api().get('/api/pacientes?tamano=500').set('Cookie', adminNorte);
      expect(r.status).toBe(400);
      expect(r.body.message).toBe('El tamaño de página máximo es 100');
      await api().get('/api/pacientes?pagina=0').set('Cookie', adminNorte).expect(400);
      await api().get('/api/pacientes?direccion=arriba').set('Cookie', adminNorte).expect(400);
      await api().get('/api/pacientes?organizacion_id=x').set('Cookie', adminNorte).expect(400);
    });

    it('Sur solo lista, cuenta y busca sus propios pacientes', async () => {
      const sur = await api().get('/api/pacientes').set('Cookie', adminSur).expect(200);
      expect(sur.body.total).toBe(1);
      expect(sur.body.datos.map((p: { id: string }) => p.id)).toEqual([PACIENTE_SUR]);
      // El C.I. 9000001 existe en ambas ópticas: Sur solo encuentra el suyo.
      const ci = await api().get('/api/pacientes?busqueda=9000001').set('Cookie', adminSur).expect(200);
      expect(ci.body.datos.map((p: { id: string }) => p.id)).toEqual([PACIENTE_SUR]);
      const ajeno = await api().get('/api/pacientes?busqueda=Prueba').set('Cookie', adminSur).expect(200);
      expect(ajeno.body.total).toBe(0);
    });
  });
});
