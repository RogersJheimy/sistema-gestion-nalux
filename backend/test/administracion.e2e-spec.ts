/**
 * H4 · Administración: usuarios, permisos, plantillas, sucursales y campañas, configuración
 * de la óptica, auditoría, permisos efectivos y aislamiento Norte/Sur.
 * Corre en la base de pruebas (nalux_test): pnpm --filter backend test:e2e la rehace antes.
 *
 * Lo que crean estas pruebas se borra al final con el usuario dueño (nalux_app no borra
 * usuarios, sucursales ni plantillas), para que las demás pruebas de la misma corrida
 * sigan contando lo de la semilla.
 */
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { Client } from 'pg';
import request = require('supertest');
import { AppModule } from '../src/app.module';
import { COOKIE_SESION } from '../src/auth/sesion';
import { configurarApp } from '../src/configurar-app';
import { BaseDatosService } from '../src/contexto/base-datos.service';
import { conexionDueno } from './utilidades';

const NORTE = 'a0000000-0000-4000-8000-000000000001';
const SUR = 'b0000000-0000-4000-8000-000000000001';
const ADMIN_NORTE = 'a0000000-0000-4000-8000-0000000000a1';
const VENDEDORA_NORTE = 'a0000000-0000-4000-8000-0000000000a2';
const ADMIN_SUR = 'b0000000-0000-4000-8000-0000000000a1';
const SUCURSAL_CENTRAL = 'a0000000-0000-4000-8000-0000000000b1';
const CAMPANA_ENERO = 'a0000000-0000-4000-8000-0000000000b2';
const SUCURSAL_SUR = 'b0000000-0000-4000-8000-0000000000b1';
const PLANTILLA_VENDEDOR = 'a0000000-0000-4000-8000-0000000000c2';
const PLANTILLA_CLINICO = 'a0000000-0000-4000-8000-0000000000c3';
const PLANTILLA_SUR = 'b0000000-0000-4000-8000-0000000000c1';
const CONTRASENA = 'Demo-2026!';
const IP = '203.0.113.80';
/** PNG de 1×1 píxel. */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

/** Texto único por corrida, para poder repetir las pruebas. */
const sufijo = String(Date.now()).slice(-6);

describe('H4 · Administración', () => {
  let app: NestExpressApplication;
  let baseDatos: BaseDatosService;
  let dueno: Client;
  const api = () => request(app.getHttpServer());
  const usuariosCreados: string[] = [];
  const sucursalesCreadas: string[] = [];
  const plantillasCreadas: string[] = [];
  let organizacionOriginal: { nombre: string; configuracion: unknown };

  async function intentarIngreso(identificador: string, contrasena = CONTRASENA) {
    return api().post('/api/auth/ingresar').set('X-Forwarded-For', IP).send({ identificador, contrasena });
  }

  async function ingresar(identificador: string, contrasena = CONTRASENA): Promise<string> {
    const r = await intentarIngreso(identificador, contrasena);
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

  /** Datos completos de un usuario nuevo de Norte (vendedor en la Sucursal Central). */
  const usuarioBase = (n: string, extra: Record<string, unknown> = {}) => ({
    nombreCompleto: `Usuario Prueba ${n}`,
    correo: `prueba${n}.${sufijo}@demo-norte.test`,
    nombreUsuario: `prueba${n}${sufijo}.norte`,
    contrasena: 'Clave-inicial-1',
    esAdministradorGeneral: false,
    rolPlantillaId: PLANTILLA_VENDEDOR,
    permisos: ['pacientes.ver', 'pacientes.crear'],
    sucursales: [SUCURSAL_CENTRAL],
    ...extra,
  });

  async function crearUsuario(cookie: string, cuerpo: Record<string, unknown>) {
    const r = await api().post('/api/usuarios').set('Cookie', cookie).send(cuerpo);
    if (r.status === 201) usuariosCreados.push(r.body.id);
    return r;
  }

  /** Cuerpo de edición a partir de la ficha (sin la contraseña). */
  const cuerpoEdicion = (ficha: Record<string, any>, cambios: Record<string, unknown> = {}) => ({
    nombreCompleto: ficha.nombre_completo,
    correo: ficha.correo,
    nombreUsuario: ficha.nombre_usuario,
    esAdministradorGeneral: ficha.es_administrador_general,
    rolPlantillaId: ficha.rol_plantilla_id,
    permisos: ficha.permisos,
    sucursales: ficha.sucursales.map((s: { id: string }) => s.id),
    ...cambios,
  });

  async function ultimaAuditoria(organizacion: string, entidad: string, entidadId: string | null, accion: string) {
    const filas: { usuario_id: string; detalle: Record<string, any> }[] = await baseDatos.enOrganizacion(organizacion, (m) =>
      m.query(
        `SELECT usuario_id, detalle FROM auditoria
          WHERE entidad = $1 AND accion = $3 AND ($2::uuid IS NULL OR entidad_id = $2)
          ORDER BY id DESC LIMIT 1`,
        [entidad, entidadId, accion],
      ),
    );
    return filas[0];
  }

  beforeAll(async () => {
    dueno = await conexionDueno();
    await dueno.query(`DELETE FROM intentos_ingreso WHERE ip <<= '203.0.113.0/24'::inet`);
    const [org] = (await dueno.query(`SELECT nombre, configuracion FROM organizaciones WHERE id = $1`, [NORTE])).rows;
    organizacionOriginal = org;

    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarApp(app);
    await app.init();
    baseDatos = app.get(BaseDatosService);
    [adminNorte, vendedora, clinico, adminSur] = await Promise.all([
      ingresar('admin.norte'),
      ingresar('vendedora.norte'),
      ingresar('clinico.norte'),
      ingresar('admin.sur'),
    ]);
  });

  afterAll(async () => {
    const usuarios = usuariosCreados;
    if (usuarios.length) {
      await dueno.query(`DELETE FROM auditoria WHERE usuario_id = ANY($1::uuid[]) OR (entidad = 'usuario' AND entidad_id = ANY($1::uuid[]))`, [usuarios]);
      await dueno.query(`DELETE FROM sesiones WHERE usuario_id = ANY($1::uuid[])`, [usuarios]);
      await dueno.query(`DELETE FROM intentos_ingreso WHERE clave = ANY($1::text[])`, [usuarios.map((u) => `u:${u}`)]);
      await dueno.query(`DELETE FROM usuarios WHERE id = ANY($1::uuid[])`, [usuarios]);
    }
    if (sucursalesCreadas.length) {
      await dueno.query(`DELETE FROM auditoria WHERE entidad = 'sucursal' AND entidad_id = ANY($1::uuid[])`, [sucursalesCreadas]);
      await dueno.query(`DELETE FROM usuario_sucursales WHERE sucursal_id = ANY($1::uuid[])`, [sucursalesCreadas]);
      await dueno.query(`DELETE FROM sucursales WHERE id = ANY($1::uuid[])`, [sucursalesCreadas]);
    }
    if (plantillasCreadas.length) {
      await dueno.query(`DELETE FROM auditoria WHERE entidad = 'rol_plantilla' AND entidad_id = ANY($1::uuid[])`, [plantillasCreadas]);
      await dueno.query(`DELETE FROM roles_plantilla WHERE id = ANY($1::uuid[])`, [plantillasCreadas]);
    }
    // La plantilla Vendedor de la semilla y la óptica Norte quedan como estaban.
    await dueno.query(
      `DELETE FROM rol_plantilla_permisos WHERE rol_plantilla_id = $1 AND permiso_codigo NOT IN
         ('pacientes.ver','pacientes.crear','pacientes.editar','cotizador.usar','inventario.ver','ventas.ver','ventas.registrar','caja.ver_propia')`,
      [PLANTILLA_VENDEDOR],
    );
    await dueno.query(`UPDATE roles_plantilla SET activo = true WHERE id = ANY($1::uuid[])`, [[PLANTILLA_VENDEDOR, PLANTILLA_CLINICO]]);
    await dueno.query(`UPDATE organizaciones SET nombre = $2, configuracion = $3, logo = NULL, logo_tipo = NULL, logo_actualizado_en = NULL WHERE id = $1`, [
      NORTE,
      organizacionOriginal.nombre,
      organizacionOriginal.configuracion,
    ]);
    await dueno.query(`DELETE FROM auditoria WHERE entidad = 'organizacion'`);
    await dueno.end();
    await app.close();
  });

  // ---------------------------------------------------------------------------
  describe('Permisos efectivos', () => {
    const rutas: [string, string][] = [
      ['get', '/api/usuarios'],
      ['get', `/api/usuarios/${ADMIN_NORTE}`],
      ['post', '/api/usuarios'],
      ['get', '/api/permisos'],
      ['get', '/api/plantillas'],
      ['post', '/api/plantillas'],
      ['get', '/api/sucursales'],
      ['post', '/api/sucursales'],
      ['get', '/api/organizacion'],
      ['patch', '/api/organizacion'],
      ['put', '/api/organizacion/logo'],
      ['get', '/api/auditoria'],
      ['get', '/api/auditoria/filtros'],
    ];

    it.each(rutas)('vendedora.norte y clinico.norte reciben 403 en %s %s', async (metodo, ruta) => {
      for (const cookie of [vendedora, clinico]) {
        const r = await (api() as any)[metodo](ruta).set('Cookie', cookie).send({});
        expect(r.status).toBe(403);
        expect(r.body.message).toBe('No tienes permiso para realizar esta acción');
      }
    });

    it('sin sesión → 401', async () => {
      await api().get('/api/usuarios').expect(401);
      await api().get('/api/organizacion/logo').expect(401);
    });

    it('la sesión de la vendedora no trae administración, auditoría ni costos; la del administrador general sí trae auditoria.ver', async () => {
      const v = await api().get('/api/sesion').set('Cookie', vendedora).expect(200);
      for (const p of ['usuarios.administrar', 'sucursales.administrar', 'configuracion.administrar', 'auditoria.ver', 'inventario.ver_costos']) {
        expect(v.body.permisos).not.toContain(p);
      }
      const a = await api().get('/api/sesion').set('Cookie', adminNorte).expect(200);
      expect(a.body.permisos).toEqual(expect.arrayContaining(['auditoria.ver', 'usuarios.administrar', 'inventario.ver_costos']));
    });

    it('el catálogo de permisos viene agrupado por módulo e incluye auditoria.ver', async () => {
      const r = await api().get('/api/permisos').set('Cookie', adminNorte).expect(200);
      expect(r.body[0].modulo).toBe('Pacientes');
      const administracion = r.body.find((g: { modulo: string }) => g.modulo === 'Administración');
      expect(administracion.permisos.map((p: { codigo: string }) => p.codigo)).toEqual(
        expect.arrayContaining(['usuarios.administrar', 'sucursales.administrar', 'configuracion.administrar', 'auditoria.ver']),
      );
    });
  });

  // ---------------------------------------------------------------------------
  describe('Usuarios', () => {
    it('crea con plantilla: se guardan las casillas marcadas (no las de la plantilla), y el usuario nuevo ingresa con ellas', async () => {
      const r = await crearUsuario(adminNorte, usuarioBase('1', { permisos: ['pacientes.ver', 'cotizador.usar', 'pacientes.ver'] }));
      expect(r.status).toBe(201);
      expect(r.body).toMatchObject({
        nombre_usuario: `prueba1${sufijo}.norte`,
        rol_plantilla_id: PLANTILLA_VENDEDOR,
        plantilla: 'Vendedor',
        permisos: ['cotizador.usar', 'pacientes.ver'],
        sucursales: [{ id: SUCURSAL_CENTRAL, nombre: 'Sucursal Central' }],
        activo: true,
      });
      expect(r.body.hash_contrasena).toBeUndefined();
      expect(JSON.stringify(r.body)).not.toContain('argon2');

      const cookie = await ingresar(`prueba1${sufijo}.norte`, 'Clave-inicial-1');
      const sesion = await api().get('/api/sesion').set('Cookie', cookie).expect(200);
      expect(sesion.body.permisos).toEqual(['cotizador.usar', 'pacientes.ver']);
      expect(sesion.body.sucursales.map((s: { id: string }) => s.id)).toEqual([SUCURSAL_CENTRAL]);

      const auditoria = await ultimaAuditoria(NORTE, 'usuario', r.body.id, 'crear');
      expect(auditoria.usuario_id).toBe(ADMIN_NORTE);
      expect(auditoria.detalle.permisos).toEqual(['pacientes.ver', 'cotizador.usar']);
      expect(JSON.stringify(auditoria.detalle)).not.toMatch(/Clave-inicial|argon2|contrasena/);
    });

    it('cambiar la plantilla después NO cambia a los usuarios ya creados', async () => {
      const u = await crearUsuario(adminNorte, usuarioBase('2', { permisos: ['pacientes.ver'] }));
      const plantilla = (await api().get(`/api/plantillas/${PLANTILLA_VENDEDOR}`).set('Cookie', adminNorte).expect(200)).body;
      await api()
        .patch(`/api/plantillas/${PLANTILLA_VENDEDOR}`)
        .set('Cookie', adminNorte)
        .send({ nombre: plantilla.nombre, descripcion: plantilla.descripcion, permisos: [...plantilla.permisos, 'reportes.ver'] })
        .expect(200);
      const ficha = await api().get(`/api/usuarios/${u.body.id}`).set('Cookie', adminNorte).expect(200);
      expect(ficha.body.permisos).toEqual(['pacientes.ver']);
    });

    it('rechaza permisos que no existen, una sucursal de otra óptica y un usuario sin sucursal', async () => {
      const inexistente = await crearUsuario(adminNorte, usuarioBase('3', { permisos: ['pacientes.ver', 'pacientes.borrar', 'todo'] }));
      expect(inexistente.status).toBe(400);
      expect(inexistente.body.message).toBe('Estos permisos no existen: pacientes.borrar, todo');
      expect(inexistente.body.errores[0].campo).toBe('permisos');

      const deSur = await crearUsuario(adminNorte, usuarioBase('3', { sucursales: [SUCURSAL_SUR] }));
      expect(deSur.status).toBe(400);
      expect(deSur.body.message).toBe('Una de las sucursales no existe');

      const sinSucursal = await crearUsuario(adminNorte, usuarioBase('3', { sucursales: [] }));
      expect(sinSucursal.status).toBe(400);
      expect(sinSucursal.body.errores[0].campo).toBe('sucursales');

      const plantillaSur = await crearUsuario(adminNorte, usuarioBase('3', { rolPlantillaId: PLANTILLA_SUR }));
      expect(plantillaSur.status).toBe(400);
      expect(plantillaSur.body.message).toBe('La plantilla no existe');
    });

    it('valida datos con mensajes en español y no acepta campos extra (como el hash)', async () => {
      const r = await crearUsuario(adminNorte, usuarioBase('4', { contrasena: 'corta', correo: 'no-es-correo' }));
      expect(r.status).toBe(400);
      expect(r.body.message).toMatch(/correo no es válido|al menos 8 caracteres/);
      const extra = await crearUsuario(adminNorte, { ...usuarioBase('4'), hashContrasena: 'x' });
      expect(extra.status).toBe(400);
      expect(extra.body.message).toBe('El campo "hashContrasena" no está permitido');
    });

    it('aplica la convención nombre.optica y la unicidad global de correo y nombre de usuario', async () => {
      const sinSufijo = await crearUsuario(adminNorte, usuarioBase('5', { nombreUsuario: `maria${sufijo}.sur` }));
      expect(sinSufijo.status).toBe(400);
      expect(sinSufijo.body.message).toBe('Usa la forma nombre.norte (por ejemplo, maria.norte)');

      const correoDeSur = await crearUsuario(adminNorte, usuarioBase('5', { correo: 'admin@demo-sur.test' }));
      expect(correoDeSur.status).toBe(409);
      expect(correoDeSur.body.errores[0]).toEqual({ campo: 'correo', mensajes: ['Ese correo ya está registrado en el sistema'] });

      const usuarioRepetido = await crearUsuario(adminNorte, usuarioBase('5', { nombreUsuario: 'vendedora.norte' }));
      expect(usuarioRepetido.status).toBe(409);
      expect(usuarioRepetido.body.errores[0].campo).toBe('nombreUsuario');

      const sinNombreUsuario = await crearUsuario(adminNorte, usuarioBase('5', { nombreUsuario: null }));
      expect(sinNombreUsuario.status).toBe(201);
    });

    it('editar reemplaza permisos y sucursales y audita qué cambió', async () => {
      const u = (await crearUsuario(adminNorte, usuarioBase('6'))).body;
      const r = await api()
        .patch(`/api/usuarios/${u.id}`)
        .set('Cookie', adminNorte)
        .send(cuerpoEdicion(u, { nombreCompleto: 'Usuario Editado', permisos: ['pacientes.ver', 'ventas.ver'], sucursales: [SUCURSAL_CENTRAL, CAMPANA_ENERO] }))
        .expect(200);
      expect(r.body.nombre_completo).toBe('Usuario Editado');
      expect(r.body.permisos).toEqual(['pacientes.ver', 'ventas.ver']);
      expect(r.body.sucursales.map((s: { id: string }) => s.id).sort()).toEqual([SUCURSAL_CENTRAL, CAMPANA_ENERO].sort());
      const auditoria = await ultimaAuditoria(NORTE, 'usuario', u.id, 'editar');
      expect(auditoria.detalle).toEqual({
        cambios: { nombre_completo: { antes: u.nombre_completo, despues: 'Usuario Editado' } },
        permisos: { agregados: ['ventas.ver'], quitados: ['pacientes.crear'] },
        sucursales: { agregadas: [CAMPANA_ENERO], quitadas: [] },
      });
    });

    it('nadie se quita a sí mismo la administración ni se desactiva', async () => {
      const yo = (await api().get(`/api/usuarios/${ADMIN_NORTE}`).set('Cookie', adminNorte).expect(200)).body;
      const quitarse = await api().patch(`/api/usuarios/${ADMIN_NORTE}`).set('Cookie', adminNorte).send(cuerpoEdicion(yo, { esAdministradorGeneral: false }));
      expect(quitarse.status).toBe(400);
      expect(quitarse.body.message).toBe('No puedes quitarte a ti mismo la administración general');
      const desactivarse = await api().patch(`/api/usuarios/${ADMIN_NORTE}/estado`).set('Cookie', adminNorte).send({ activo: false });
      expect(desactivarse.status).toBe(400);
      expect(desactivarse.body.message).toBe('No puedes desactivar tu propio usuario');
    });

    describe('sin escalada: un administrador de usuarios que no es administrador general', () => {
      let subadmin: string;
      let subadminId: string;

      beforeAll(async () => {
        const r = await crearUsuario(
          adminNorte,
          usuarioBase('7', { permisos: ['usuarios.administrar', 'pacientes.ver', 'pacientes.crear'], rolPlantillaId: null }),
        );
        expect(r.status).toBe(201);
        subadminId = r.body.id;
        subadmin = await ingresar(`prueba7${sufijo}.norte`, 'Clave-inicial-1');
      });

      it('puede crear usuarios con permisos que él tiene', async () => {
        const r = await crearUsuario(subadmin, usuarioBase('8', { permisos: ['pacientes.ver'] }));
        expect(r.status).toBe(201);
      });

      it('solo restablece la contraseña de quien no tiene permisos que él no tiene', async () => {
        const menor = (await crearUsuario(adminNorte, usuarioBase('20', { permisos: ['pacientes.ver'] }))).body;
        await api().post(`/api/usuarios/${menor.id}/contrasena`).set('Cookie', subadmin).send({ contrasena: 'Otra-clave-123' }).expect(201);
        // La vendedora tiene cotizador, ventas, caja…: con su contraseña el subadministrador ganaría esos permisos.
        const r = await api().post(`/api/usuarios/${VENDEDORA_NORTE}/contrasena`).set('Cookie', subadmin).send({ contrasena: 'Otra-clave-123' });
        expect(r.status).toBe(403);
        expect(r.body.message).toBe('No puedes restablecer la contraseña de alguien que tiene permisos que tú no tienes');
        expect((await intentarIngreso('vendedora.norte')).status).toBe(200);
      });

      it('no puede otorgar permisos que no tiene ni crear administradores generales', async () => {
        const costos = await crearUsuario(subadmin, usuarioBase('9', { permisos: ['pacientes.ver', 'inventario.ver_costos'] }));
        expect(costos.status).toBe(403);
        expect(costos.body.message).toBe('No puedes otorgar permisos que tú no tienes: inventario.ver_costos');
        const general = await crearUsuario(subadmin, usuarioBase('9', { esAdministradorGeneral: true }));
        expect(general.status).toBe(403);
      });

      it('no puede darse a sí mismo permisos nuevos ni quitarse usuarios.administrar', async () => {
        const yo = (await api().get(`/api/usuarios/${subadminId}`).set('Cookie', subadmin).expect(200)).body;
        const darse = await api().patch(`/api/usuarios/${subadminId}`).set('Cookie', subadmin).send(cuerpoEdicion(yo, { permisos: [...yo.permisos, 'reportes.ver'] }));
        expect(darse.status).toBe(403);
        const quitarse = await api().patch(`/api/usuarios/${subadminId}`).set('Cookie', subadmin).send(cuerpoEdicion(yo, { permisos: ['pacientes.ver'] }));
        expect(quitarse.status).toBe(400);
        expect(quitarse.body.message).toBe('No puedes quitarte a ti mismo el permiso de administrar usuarios');
      });

      it('no puede editar, desactivar ni cambiar la contraseña de un administrador general', async () => {
        const admin = (await api().get(`/api/usuarios/${ADMIN_NORTE}`).set('Cookie', subadmin).expect(200)).body;
        await api().patch(`/api/usuarios/${ADMIN_NORTE}`).set('Cookie', subadmin).send(cuerpoEdicion(admin, { nombreCompleto: 'X' })).expect(403);
        await api().patch(`/api/usuarios/${ADMIN_NORTE}/estado`).set('Cookie', subadmin).send({ activo: false }).expect(403);
        await api().post(`/api/usuarios/${ADMIN_NORTE}/contrasena`).set('Cookie', subadmin).send({ contrasena: 'Otra-clave-123' }).expect(403);
      });

      it('puede leer sucursales (para asignarlas) pero no crearlas', async () => {
        await api().get('/api/sucursales').set('Cookie', subadmin).expect(200);
        await api().post('/api/sucursales').set('Cookie', subadmin).send({ nombre: 'X', tipo: 'sucursal' }).expect(403);
      });
    });

    it('restablecer la contraseña: la anterior deja de servir y se cierran sus sesiones; no se audita la contraseña', async () => {
      const u = (await crearUsuario(adminNorte, usuarioBase('10'))).body;
      const cookie = await ingresar(u.nombre_usuario, 'Clave-inicial-1');
      await api().get('/api/sesion').set('Cookie', cookie).expect(200);

      const corta = await api().post(`/api/usuarios/${u.id}/contrasena`).set('Cookie', adminNorte).send({ contrasena: '123' });
      expect(corta.status).toBe(400);
      const r = await api().post(`/api/usuarios/${u.id}/contrasena`).set('Cookie', adminNorte).send({ contrasena: 'Nueva-clave-2026' }).expect(201);
      expect(r.body).toEqual({ ok: true, sesionesCerradas: 1 });

      await api().get('/api/sesion').set('Cookie', cookie).expect(401);
      expect((await intentarIngreso(u.nombre_usuario, 'Clave-inicial-1')).status).toBe(401);
      await ingresar(u.nombre_usuario, 'Nueva-clave-2026');
      const auditoria = await ultimaAuditoria(NORTE, 'usuario', u.id, 'restablecer_contrasena');
      expect(auditoria.detalle).toEqual({ sesiones_cerradas: 1 });
    });

    it('desactivar cierra sus sesiones y le impide ingresar; reactivar lo devuelve', async () => {
      const u = (await crearUsuario(adminNorte, usuarioBase('11'))).body;
      const cookie = await ingresar(u.nombre_usuario, 'Clave-inicial-1');
      const r = await api().patch(`/api/usuarios/${u.id}/estado`).set('Cookie', adminNorte).send({ activo: false }).expect(200);
      expect(r.body.activo).toBe(false);
      await api().get('/api/sesion').set('Cookie', cookie).expect(401);
      expect((await intentarIngreso(u.nombre_usuario, 'Clave-inicial-1')).status).toBe(401);
      expect((await ultimaAuditoria(NORTE, 'usuario', u.id, 'desactivar')).detalle).toEqual({ sesiones_cerradas: 1 });

      const inactivos = await api().get('/api/usuarios?estado=inactivos&tamano=100').set('Cookie', adminNorte).expect(200);
      expect(inactivos.body.datos.map((x: { id: string }) => x.id)).toContain(u.id);

      await api().patch(`/api/usuarios/${u.id}/estado`).set('Cookie', adminNorte).send({ activo: true }).expect(200);
      await ingresar(u.nombre_usuario, 'Clave-inicial-1');
    });

    it('lista con búsqueda sin tildes, filtros y paginación', async () => {
      const r = await api().get('/api/usuarios?busqueda=clinico').set('Cookie', adminNorte).expect(200);
      expect(r.body.datos.map((u: { nombre_completo: string }) => u.nombre_completo)).toEqual(['Clínico Demo']);
      const porPlantilla = await api().get(`/api/usuarios?plantillaId=${PLANTILLA_CLINICO}`).set('Cookie', adminNorte).expect(200);
      expect(porPlantilla.body.datos.map((u: { nombre_completo: string }) => u.nombre_completo)).toEqual(['Clínico Demo']);
      const pagina = await api().get('/api/usuarios?tamano=2&pagina=1').set('Cookie', adminNorte).expect(200);
      expect(pagina.body).toMatchObject({ pagina: 1, tamano: 2 });
      expect(pagina.body.datos).toHaveLength(2);
    });
  });

  // ---------------------------------------------------------------------------
  describe('Plantillas de rol', () => {
    it('crea, valida nombre repetido y permisos inexistentes, edita y desactiva', async () => {
      const nombre = `Óptico ${sufijo}`;
      const r = await api().post('/api/plantillas').set('Cookie', adminNorte).send({ nombre, permisos: ['clinica.ver', 'pacientes.ver'] }).expect(201);
      plantillasCreadas.push(r.body.id);
      expect(r.body).toMatchObject({ nombre, descripcion: null, activo: true, permisos: ['clinica.ver', 'pacientes.ver'] });

      const repetida = await api().post('/api/plantillas').set('Cookie', adminNorte).send({ nombre, permisos: [] });
      expect(repetida.status).toBe(409);
      expect(repetida.body.message).toBe('Ya existe una plantilla con ese nombre');
      const invalida = await api().post('/api/plantillas').set('Cookie', adminNorte).send({ nombre: `${nombre} 2`, permisos: ['no.existe'] });
      expect(invalida.status).toBe(400);

      const editada = await api()
        .patch(`/api/plantillas/${r.body.id}`)
        .set('Cookie', adminNorte)
        .send({ nombre, descripcion: 'Atiende consultas', permisos: ['clinica.ver', 'clinica.registrar'] })
        .expect(200);
      expect(editada.body.permisos).toEqual(['clinica.registrar', 'clinica.ver']);
      expect((await ultimaAuditoria(NORTE, 'rol_plantilla', r.body.id, 'editar')).detalle.permisos).toEqual({
        agregados: ['clinica.registrar'],
        quitados: ['pacientes.ver'],
      });

      await api().patch(`/api/plantillas/${r.body.id}/estado`).set('Cookie', adminNorte).send({ activo: false }).expect(200);
      const activas = await api().get('/api/plantillas').set('Cookie', adminNorte).expect(200);
      expect(activas.body.datos.map((p: { id: string }) => p.id)).not.toContain(r.body.id);
      const conDesactivada = await crearUsuario(adminNorte, usuarioBase('12', { rolPlantillaId: r.body.id }));
      expect(conDesactivada.status).toBe(400);
      expect(conDesactivada.body.message).toBe('La plantilla está desactivada');
    });
  });

  // ---------------------------------------------------------------------------
  describe('Sucursales y campañas', () => {
    it('crea una campaña con fechas; vigente, aparece en el selector; desactivada, desaparece', async () => {
      const nombre = `Campaña Prueba ${sufijo}`;
      const r = await api()
        .post('/api/sucursales')
        .set('Cookie', adminNorte)
        .send({ nombre, tipo: 'campana', direccion: 'Plaza Ficticia', telefono: '2-2000099', fechaInicio: '2026-01-01', fechaFin: '2099-12-31' })
        .expect(201);
      sucursalesCreadas.push(r.body.id);
      expect(r.body).toMatchObject({ nombre, tipo: 'campana', fecha_inicio: '2026-01-01', fecha_fin: '2099-12-31', activo: true, vigente: true });

      let sesion = await api().get('/api/sesion').set('Cookie', adminNorte).expect(200);
      expect(sesion.body.sucursales.map((s: { id: string }) => s.id)).toContain(r.body.id);

      await api().patch(`/api/sucursales/${r.body.id}/estado`).set('Cookie', adminNorte).send({ activo: false }).expect(200);
      sesion = await api().get('/api/sesion').set('Cookie', adminNorte).expect(200);
      expect(sesion.body.sucursales.map((s: { id: string }) => s.id)).not.toContain(r.body.id);
      await api().get('/api/sesion').set('Cookie', adminNorte).set('X-Sucursal-Id', r.body.id).expect(403);
      expect(await ultimaAuditoria(NORTE, 'sucursal', r.body.id, 'desactivar')).toBeDefined();

      const conInactiva = await crearUsuario(adminNorte, usuarioBase('13', { sucursales: [r.body.id] }));
      expect(conInactiva.status).toBe(400);
      expect(conInactiva.body.message).toBe('No se puede asignar una sucursal desactivada');
    });

    it('valida fechas, guarda una sucursal sin fechas y rechaza nombres repetidos', async () => {
      const alReves = await api().post('/api/sucursales').set('Cookie', adminNorte).send({ nombre: `C ${sufijo}`, tipo: 'campana', fechaInicio: '2027-02-10', fechaFin: '2027-02-01' });
      expect(alReves.status).toBe(400);
      expect(alReves.body.message).toBe('La fecha de fin no puede ser anterior a la de inicio');
      const inexistente = await api().post('/api/sucursales').set('Cookie', adminNorte).send({ nombre: `C ${sufijo}`, tipo: 'campana', fechaInicio: '2027-02-30' });
      expect(inexistente.status).toBe(400);
      expect(inexistente.body.message).toBe('La fecha de inicio no es una fecha válida');

      const s = await api()
        .post('/api/sucursales')
        .set('Cookie', adminNorte)
        .send({ nombre: `Sucursal Prueba ${sufijo}`, tipo: 'sucursal', fechaInicio: '2027-01-01', fechaFin: '2027-01-02' })
        .expect(201);
      sucursalesCreadas.push(s.body.id);
      expect(s.body).toMatchObject({ fecha_inicio: null, fecha_fin: null });

      const repetida = await api().post('/api/sucursales').set('Cookie', adminNorte).send({ nombre: 'Sucursal Central', tipo: 'sucursal' });
      expect(repetida.status).toBe(409);

      const editada = await api()
        .patch(`/api/sucursales/${s.body.id}`)
        .set('Cookie', adminNorte)
        .send({ nombre: `Sucursal Prueba ${sufijo}`, tipo: 'sucursal', direccion: 'Calle Nueva 1' })
        .expect(200);
      expect(editada.body.direccion).toBe('Calle Nueva 1');
      expect((await ultimaAuditoria(NORTE, 'sucursal', s.body.id, 'editar')).detalle).toEqual({
        cambios: { direccion: { antes: null, despues: 'Calle Nueva 1' } },
      });
    });
  });

  // ---------------------------------------------------------------------------
  describe('Configuración de la óptica', () => {
    it('edita nombre, contacto y sufijo de su óptica (no la de Sur) y lo audita', async () => {
      const r = await api()
        .patch('/api/organizacion')
        .set('Cookie', adminNorte)
        .send({ nombre: 'Óptica Demo Norte Editada', sufijoUsuarios: 'norte', contacto: { telefono: '2-2111111', correo: 'NUEVO@demo-norte.test', sitioWeb: null } })
        .expect(200);
      expect(r.body).toMatchObject({
        nombre: 'Óptica Demo Norte Editada',
        slug: 'demo-norte',
        sufijoUsuarios: 'norte',
        contacto: { telefono: '2-2111111', whatsapp: null, correo: 'nuevo@demo-norte.test', direccion: null, sitioWeb: null },
      });
      const sur = await api().get('/api/organizacion').set('Cookie', adminSur).expect(200);
      expect(sur.body.nombre).toBe('Óptica Demo Sur');
      const auditoria = await ultimaAuditoria(NORTE, 'organizacion', NORTE, 'editar');
      expect(auditoria.detalle.cambios.nombre).toEqual({ antes: 'Óptica Demo Norte', despues: 'Óptica Demo Norte Editada' });

      const invalida = await api().patch('/api/organizacion').set('Cookie', adminNorte).send({ nombre: '', contacto: { sitioWeb: 'ftp://x' } });
      expect(invalida.status).toBe(400);
    });

    it('nalux_app no puede escribir organizaciones directamente ni leer la fila de otra óptica', async () => {
      await expect(baseDatos.enOrganizacion(NORTE, (m) => m.query(`UPDATE organizaciones SET nombre = 'X' WHERE id = $1`, [NORTE]))).rejects.toThrow(
        /permission denied|permiso denegado/,
      );
      const filas = await baseDatos.enOrganizacion(SUR, (m) => m.query(`SELECT id FROM organizaciones`));
      expect(filas).toEqual([{ id: SUR }]);
      // La función solo cambia la óptica del contexto, aunque se llame "desde" Sur.
      await baseDatos.enOrganizacion(SUR, (m) => m.query(`SELECT actualizar_organizacion_actual('Óptica Demo Sur', '{}'::jsonb)`));
      const [norte] = (await dueno.query(`SELECT nombre FROM organizaciones WHERE id = $1`, [NORTE])).rows;
      expect(norte.nombre).toBe('Óptica Demo Norte Editada');
    });

    it('logo: solo PNG/JPG/WebP de hasta 512 KB; cualquier usuario con sesión lo ve; Sur no ve el de Norte', async () => {
      const texto = await api().put('/api/organizacion/logo').set('Cookie', adminNorte).attach('logo', Buffer.from('<svg onload="alert(1)"/>'), 'logo.png');
      expect(texto.status).toBe(400);
      expect(texto.body.message).toBe('El logo debe ser una imagen PNG, JPG o WebP');
      const grande = await api()
        .put('/api/organizacion/logo')
        .set('Cookie', adminNorte)
        .attach('logo', Buffer.concat([PNG, Buffer.alloc(600 * 1024)]), 'grande.png');
      expect(grande.status).toBe(400);
      expect(grande.body.message).toBe('El logo no puede pasar de 512 KB');
      const sinArchivo = await api().put('/api/organizacion/logo').set('Cookie', adminNorte);
      expect(sinArchivo.status).toBe(400);

      const r = await api().put('/api/organizacion/logo').set('Cookie', adminNorte).attach('logo', PNG, 'logo.png').expect(200);
      expect(r.body.logo.tipo).toBe('image/png');
      const imagen = await api().get('/api/organizacion/logo').set('Cookie', vendedora).buffer(true).expect(200);
      expect(imagen.headers['content-type']).toBe('image/png');
      expect(Buffer.compare(imagen.body as Buffer, PNG)).toBe(0);
      await api().get('/api/organizacion/logo').set('Cookie', adminSur).expect(404);

      await api().delete('/api/organizacion/logo').set('Cookie', adminNorte).expect(200);
      await api().get('/api/organizacion/logo').set('Cookie', vendedora).expect(404);
      expect(await ultimaAuditoria(NORTE, 'organizacion', NORTE, 'quitar_logo')).toBeDefined();
    });
  });

  // ---------------------------------------------------------------------------
  describe('Auditoría', () => {
    it('filtra por usuario, entidad, acción y fechas, con el nombre del registro afectado', async () => {
      const r = await api()
        .get(`/api/auditoria?entidad=usuario&accion=crear&usuarioId=${ADMIN_NORTE}&tamano=100`)
        .set('Cookie', adminNorte)
        .expect(200);
      expect(r.body.total).toBeGreaterThan(0);
      for (const fila of r.body.datos) expect(fila).toMatchObject({ entidad: 'usuario', accion: 'crear', usuario_id: ADMIN_NORTE, usuario: 'Administradora Demo Norte' });
      expect(r.body.datos[0].entidad_nombre).toMatch(/^Usuario Prueba/);

      const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/La_Paz' }).format(new Date());
      const deHoy = await api().get(`/api/auditoria?desde=${hoy}&hasta=${hoy}&tamano=1`).set('Cookie', adminNorte).expect(200);
      expect(deHoy.body.total).toBeGreaterThan(0);
      const futuro = await api().get('/api/auditoria?desde=2099-01-01').set('Cookie', adminNorte).expect(200);
      expect(futuro.body.total).toBe(0);
      const alReves = await api().get('/api/auditoria?desde=2026-12-10&hasta=2026-12-01').set('Cookie', adminNorte);
      expect(alReves.status).toBe(400);

      const filtros = await api().get('/api/auditoria/filtros').set('Cookie', adminNorte).expect(200);
      expect(filtros.body.entidades).toEqual(expect.arrayContaining(['usuario', 'sucursal', 'rol_plantilla']));
      expect(filtros.body.usuarios.map((u: { id: string }) => u.id)).not.toContain(ADMIN_SUR);
    });

    it('Sur no ve ni cuenta registros de Norte', async () => {
      const r = await api().get(`/api/auditoria?usuarioId=${ADMIN_NORTE}`).set('Cookie', adminSur).expect(200);
      expect(r.body.total).toBe(0);
      const todo = await api().get('/api/auditoria?tamano=100').set('Cookie', adminSur).expect(200);
      expect(todo.body.datos.every((f: { usuario_id: string | null }) => f.usuario_id === ADMIN_SUR || f.usuario_id === null)).toBe(true);
    });
  });

  // ---------------------------------------------------------------------------
  describe('Aislamiento Norte/Sur', () => {
    it('Sur no puede leer, editar, desactivar ni cambiar la contraseña de un usuario de Norte (404)', async () => {
      await api().get(`/api/usuarios/${VENDEDORA_NORTE}`).set('Cookie', adminSur).expect(404);
      const cuerpo = { nombreCompleto: 'X', correo: 'x@x.test', esAdministradorGeneral: false, permisos: [], sucursales: [SUCURSAL_SUR] };
      await api().patch(`/api/usuarios/${VENDEDORA_NORTE}`).set('Cookie', adminSur).send(cuerpo).expect(404);
      await api().patch(`/api/usuarios/${VENDEDORA_NORTE}/estado`).set('Cookie', adminSur).send({ activo: false }).expect(404);
      await api().post(`/api/usuarios/${VENDEDORA_NORTE}/contrasena`).set('Cookie', adminSur).send({ contrasena: 'Otra-clave-123' }).expect(404);
      await ingresar('vendedora.norte');
    });

    it('Sur solo lista y cuenta sus usuarios, plantillas y sucursales', async () => {
      const usuarios = await api().get('/api/usuarios?estado=todos').set('Cookie', adminSur).expect(200);
      expect(usuarios.body.total).toBe(1);
      expect(usuarios.body.datos[0].id).toBe(ADMIN_SUR);
      const plantillas = await api().get('/api/plantillas?estado=todos').set('Cookie', adminSur).expect(200);
      expect(plantillas.body.datos.map((p: { id: string }) => p.id)).toEqual([PLANTILLA_SUR]);
      const sucursales = await api().get('/api/sucursales?estado=todos').set('Cookie', adminSur).expect(200);
      expect(sucursales.body.datos.map((s: { id: string }) => s.id)).toEqual([SUCURSAL_SUR]);
    });

    it('Sur no puede leer ni editar plantillas o sucursales de Norte (404)', async () => {
      await api().get(`/api/plantillas/${PLANTILLA_VENDEDOR}`).set('Cookie', adminSur).expect(404);
      await api().patch(`/api/plantillas/${PLANTILLA_VENDEDOR}`).set('Cookie', adminSur).send({ nombre: 'X', permisos: [] }).expect(404);
      await api().patch(`/api/plantillas/${PLANTILLA_VENDEDOR}/estado`).set('Cookie', adminSur).send({ activo: false }).expect(404);
      await api().get(`/api/sucursales/${SUCURSAL_CENTRAL}`).set('Cookie', adminSur).expect(404);
      await api().patch(`/api/sucursales/${SUCURSAL_CENTRAL}`).set('Cookie', adminSur).send({ nombre: 'X', tipo: 'sucursal' }).expect(404);
      await api().patch(`/api/sucursales/${SUCURSAL_CENTRAL}/estado`).set('Cookie', adminSur).send({ activo: false }).expect(404);
      const [central] = (await dueno.query(`SELECT nombre, activo FROM sucursales WHERE id = $1`, [SUCURSAL_CENTRAL])).rows;
      expect(central).toEqual({ nombre: 'Sucursal Central', activo: true });
    });

    it('Sur no puede crear un usuario con una plantilla o una sucursal de Norte', async () => {
      const base = {
        nombreCompleto: 'Usuario Sur',
        correo: `sur.${sufijo}@demo-sur.test`,
        nombreUsuario: `usuario${sufijo}.sur`,
        contrasena: 'Clave-inicial-1',
        esAdministradorGeneral: false,
        permisos: ['pacientes.ver'],
      };
      const conPlantilla = await crearUsuario(adminSur, { ...base, rolPlantillaId: PLANTILLA_VENDEDOR, sucursales: [SUCURSAL_SUR] });
      expect(conPlantilla.status).toBe(400);
      const conSucursal = await crearUsuario(adminSur, { ...base, rolPlantillaId: null, sucursales: [SUCURSAL_CENTRAL] });
      expect(conSucursal.status).toBe(400);
      const valido = await crearUsuario(adminSur, { ...base, rolPlantillaId: PLANTILLA_SUR, sucursales: [SUCURSAL_SUR] });
      expect(valido.status).toBe(201);
      const [fila] = (await dueno.query(`SELECT organizacion_id FROM usuarios WHERE id = $1`, [valido.body.id])).rows;
      expect(fila.organizacion_id).toBe(SUR);
      // La organización enviada por el cliente se ignora: el cuerpo no la acepta.
      const conOrganizacion = await crearUsuario(adminSur, { ...base, correo: `otro.${sufijo}@demo-sur.test`, nombreUsuario: null, organizacionId: NORTE, sucursales: [SUCURSAL_SUR] });
      expect(conOrganizacion.status).toBe(400);
    });
  });
});
