/**
 * H6 · Consulta clínica: permisos (sin clinica.ver no se ve nada clínico), borrador con
 * precarga, validación de formato (sin rangos), presión intraocular configurable, cierre con
 * medida, consulta cerrada intocable (API y trigger), notas, fotos, receta en PDF, auditoría
 * de lectura (ver_historia) y aislamiento Norte/Sur.
 * Corre en la base de pruebas (nalux_test): pnpm --filter backend test:e2e la rehace antes.
 *
 * Lo que crean estas pruebas se borra al final con el usuario dueño (nalux_app no borra).
 */
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { Client } from 'pg';
import request = require('supertest');
import { AppModule } from '../src/app.module';
import { COOKIE_SESION } from '../src/auth/sesion';
import { carpetaArchivos } from '../src/clinica/adjuntos.service';
import { configurarApp } from '../src/configurar-app';
import { conexionDueno } from './utilidades';

const NORTE = 'a0000000-0000-4000-8000-000000000001';
const CENTRAL = 'a0000000-0000-4000-8000-0000000000b1';
const SUCURSAL_SUR = 'b0000000-0000-4000-8000-0000000000b1';
const ANA = 'a0000000-0000-4000-8000-0000000000d1';
const LUIS = 'a0000000-0000-4000-8000-0000000000d2';
const MARIA = 'a0000000-0000-4000-8000-0000000000d3';
const ROSA_INACTIVA = 'a0000000-0000-4000-8000-0000000000d6';
const PACIENTE_SUR = 'b0000000-0000-4000-8000-0000000000d1';
const CONSULTA_CERRADA = 'a0000000-0000-4000-8000-0000000000e1';
const BORRADOR_CLINICO = 'a0000000-0000-4000-8000-0000000000e2';
const CONSULTA_SUR = 'b0000000-0000-4000-8000-0000000000e1';
const CONTRASENA = 'Demo-2026!';
const IP = '203.0.113.91';

/** Bytes mínimos con la firma de un PNG (la API comprueba la firma, no dibuja la imagen). */
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);

const sufijo = String(Date.now()).slice(-6);

const binario = (res: request.Response, fin: (e: Error | null, b: Buffer) => void) => {
  const partes: Buffer[] = [];
  res.on('data', (p: Buffer) => partes.push(p));
  res.on('end', () => fin(null, Buffer.concat(partes)));
};

describe('H6 · Consulta clínica', () => {
  let app: NestExpressApplication;
  let dueno: Client;
  let inicio: Date;
  const api = () => request(app.getHttpServer());
  const usuariosCreados: string[] = [];

  let adminNorte: string;
  let vendedora: string;
  let clinico: string;
  let adminSur: string;
  /** Otro profesional con clinica.ver + clinica.registrar (para C10). */
  let otroClinico: string;
  /** Solo clinica.ver: lee, no registra. */
  let lector: string;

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

  const nueva = (cookie: string, pacienteId: string, sucursal = CENTRAL) =>
    api().post('/api/consultas').set('Cookie', cookie).set('X-Sucursal-Id', sucursal).send({ pacienteId, motivo: 'Motivo de prueba (ficticio)' });

  const editar = (cookie: string, id: string, cuerpo: Record<string, unknown>) =>
    api().patch(`/api/consultas/${id}`).set('Cookie', cookie).send({ motivo: 'Motivo de prueba (ficticio)', ...cuerpo });

  async function auditorias(accion: string, entidadId: string): Promise<number> {
    const r = await dueno.query('SELECT count(*)::int AS n FROM auditoria WHERE accion = $1 AND entidad_id = $2 AND creado_en >= $3', [
      accion,
      entidadId,
      inicio,
    ]);
    return r.rows[0].n;
  }

  async function presionIntraocular(activa: boolean) {
    const actual = await api().get('/api/organizacion').set('Cookie', adminNorte).expect(200);
    const { nombre, sufijoUsuarios, prefijoCodigos, contacto } = actual.body;
    await api()
      .patch('/api/organizacion')
      .set('Cookie', adminNorte)
      .send({ nombre, sufijoUsuarios, prefijoCodigos, contacto, clinica: { presionIntraocular: activa } })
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
    otroClinico = await crearUsuario('clinico2', ['pacientes.ver', 'clinica.ver', 'clinica.registrar']);
    lector = await crearUsuario('lectorclinico', ['pacientes.ver', 'clinica.ver']);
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
    const consultas = (await dueno.query('SELECT id FROM consultas WHERE creado_en >= $1', [inicio])).rows.map((r) => r.id);
    // El trigger protege las consultas cerradas también del dueño: se desactiva solo para limpiar.
    await dueno.query('BEGIN');
    try {
      await borrarConsultas(consultas);
      await dueno.query('COMMIT');
    } catch (e) {
      await dueno.query('ROLLBACK');
      throw e;
    }
    await limpiarResto();
  }

  async function borrarConsultas(consultas: string[]) {
    await dueno.query('ALTER TABLE consultas DISABLE TRIGGER USER');
    await dueno.query('ALTER TABLE consulta_adjuntos DISABLE TRIGGER USER');
    await dueno.query('DELETE FROM medidas WHERE consulta_id = ANY($1::uuid[]) OR creado_en >= $2', [consultas, inicio]);
    // Notas y fotos también se agregaron a consultas de la semilla.
    for (const tabla of ['consulta_adjuntos', 'consulta_notas']) {
      await dueno.query(`DELETE FROM ${tabla} WHERE consulta_id = ANY($1::uuid[]) OR creado_en >= $2`, [consultas, inicio]);
    }
    for (const tabla of ['consulta_refracciones', 'consulta_valores', 'consulta_antecedentes']) {
      await dueno.query(`DELETE FROM ${tabla} WHERE consulta_id = ANY($1::uuid[])`, [consultas]);
    }
    await dueno.query(`UPDATE consulta_valores SET valor = NULL WHERE consulta_id = $1`, [BORRADOR_CLINICO]);
    await dueno.query('DELETE FROM consultas WHERE id = ANY($1::uuid[])', [consultas]);
    // El borrador de la semilla vuelve a estar vacío.
    await dueno.query(`UPDATE consultas SET motivo = 'Dolor de cabeza al leer (dato ficticio)', diagnostico = NULL, tratamiento = NULL, control = NULL WHERE id = $1`, [
      BORRADOR_CLINICO,
    ]);
    await dueno.query('ALTER TABLE consultas ENABLE TRIGGER USER');
    await dueno.query('ALTER TABLE consulta_adjuntos ENABLE TRIGGER USER');
  }

  async function limpiarResto() {
    await dueno.query(`UPDATE organizaciones SET configuracion = configuracion - 'clinica' WHERE id = $1`, [NORTE]);
    await dueno.query(
      `DELETE FROM auditoria WHERE creado_en >= $1
         AND (entidad IN ('consulta', 'medida') OR accion IN ('ver_historia', 'ver_adjunto', 'imprimir_receta') OR entidad = 'organizacion')`,
      [inicio],
    );
    if (usuariosCreados.length) {
      await dueno.query(`DELETE FROM auditoria WHERE usuario_id = ANY($1::uuid[]) OR (entidad = 'usuario' AND entidad_id = ANY($1::uuid[]))`, [usuariosCreados]);
      await dueno.query(`DELETE FROM sesiones WHERE usuario_id = ANY($1::uuid[])`, [usuariosCreados]);
      await dueno.query(`DELETE FROM intentos_ingreso WHERE clave = ANY($1::text[])`, [usuariosCreados.map((u) => `u:${u}`)]);
      await dueno.query(`DELETE FROM usuarios WHERE id = ANY($1::uuid[])`, [usuariosCreados]);
    }
    await rm(carpetaArchivos(), { recursive: true, force: true });
  }

  // ---------------------------------------------------------------------------
  describe('Permisos', () => {
    it('sin clinica.ver no se ve nada clínico: formulario, listado, consulta, historia, fotos ni receta', async () => {
      await api().get('/api/clinica/formulario').set('Cookie', vendedora).expect(403);
      await api().get('/api/consultas').set('Cookie', vendedora).expect(403);
      await api().get(`/api/consultas/${CONSULTA_CERRADA}`).set('Cookie', vendedora).expect(403);
      await api().get(`/api/pacientes/${ANA}/historia`).set('Cookie', vendedora).expect(403);
      await api().get(`/api/consultas/${CONSULTA_CERRADA}/receta`).set('Cookie', vendedora).expect(403);
      await nueva(vendedora, ANA).expect(403);
      await api().post(`/api/consultas/${CONSULTA_CERRADA}/notas`).set('Cookie', vendedora).send({ texto: 'x' }).expect(403);
      // La ficha del paciente (datos personales) no lleva nada clínico.
      const ficha = await api().get(`/api/pacientes/${ANA}`).set('Cookie', vendedora).expect(200);
      expect(JSON.stringify(ficha.body)).not.toMatch(/refracci|diagnostico|consulta/i);
    });

    it('con solo clinica.ver se lee, pero no se crea, edita, cierra ni anota', async () => {
      await api().get(`/api/consultas/${CONSULTA_CERRADA}`).set('Cookie', lector).expect(200);
      await nueva(lector, ANA).expect(403);
      await editar(lector, BORRADOR_CLINICO, {}).expect(403);
      await api().post(`/api/consultas/${BORRADOR_CLINICO}/cerrar`).set('Cookie', lector).expect(403);
      await api().post(`/api/consultas/${CONSULTA_CERRADA}/notas`).set('Cookie', lector).send({ texto: 'x' }).expect(403);
    });

    it('crear exige la sucursal activa', async () => {
      await api().post('/api/consultas').set('Cookie', clinico).send({ pacienteId: ANA, motivo: 'x' }).expect(400);
    });
  });

  // ---------------------------------------------------------------------------
  describe('Borrador, precarga y validación', () => {
    let id: string;

    it('el clínico abre un borrador: precarga antecedentes y la refracción final anterior como "anterior"', async () => {
      const r = await nueva(clinico, ANA).expect(201);
      id = r.body.id;
      expect(r.body.estado).toBe('borrador');
      expect(r.body.puede_editar).toBe(true);
      expect(r.body.paciente.nombres).toBe('Ana');
      expect(r.body.antecedentes.familiares).toBe('Padre usa lentes (ficticio)');
      expect(r.body.refracciones.anterior).toMatchObject({ esfera_od: -1.25, cilindro_od: -0.5, eje_od: 180, esfera_oi: -1, eje_oi: 5 });
      expect(r.body.refracciones.anterior.dip_total).toBeNull();
      expect(await auditorias('crear', id)).toBe(1);
    });

    it('un paciente desactivado, inexistente o de otra óptica no admite consulta', async () => {
      await nueva(clinico, ROSA_INACTIVA).expect(400);
      await nueva(clinico, PACIENTE_SUR).expect(400);
      await nueva(clinico, '00000000-0000-4000-8000-000000000000').expect(400);
    });

    it('guarda el borrador completo y valida solo el formato (sin rangos)', async () => {
      const r = await editar(clinico, id, {
        antecedentes: { oculares: 'Ninguno (ficticio)' },
        valores: [
          { seccion: 'agudeza_visual', campo: 'av', ojo: 'od', valor: '20/25' },
          { seccion: 'queratometria', campo: 'k1', ojo: 'oi', valor: '44,5' },
          { seccion: 'queratometria', campo: 'eje_k1', ojo: 'oi', valor: '999' },
        ],
        refracciones: {
          final: { esferaOd: '+12.75', cilindroOd: '-0.75', ejeOd: '90', esferaOi: -2, dipOd: '31.5', dipOi: '31', addOd: '+2.00', addOi: '2' },
        },
        diagnostico: 'Diagnóstico ficticio',
      }).expect(200);
      expect(r.body.valores).toEqual(
        expect.arrayContaining([
          { seccion: 'queratometria', campo: 'k1', ojo: 'oi', valor: '44.5' },
          { seccion: 'queratometria', campo: 'eje_k1', ojo: 'oi', valor: '999' },
        ]),
      );
      expect(r.body.refracciones.final).toMatchObject({ esfera_od: 12.75, eje_od: 90, esfera_oi: -2, add_od: 2, dip_od: 31.5, dip_total: null });
      expect(r.body.antecedentes.familiares).toBeNull();
      // La auditoría no guarda valores clínicos.
      const det = await dueno.query(`SELECT detalle FROM auditoria WHERE accion = 'editar' AND entidad_id = $1`, [id]);
      expect(JSON.stringify(det.rows)).not.toMatch(/20\/25|12\.75|ficticio/);
    });

    it('rechaza formatos no válidos, campos inexistentes y ojos que no corresponden', async () => {
      const malo = async (cuerpo: Record<string, unknown>, campo: string) => {
        const r = await editar(clinico, id, cuerpo).expect(400);
        expect(r.body.errores.map((e: { campo: string }) => e.campo)).toContain(campo);
      };
      await malo({ refracciones: { final: { esferaOd: '1.255' } } }, 'refracciones.final.esferaOd');
      await malo({ refracciones: { final: { ejeOd: '9.5' } } }, 'refracciones.final.ejeOd');
      await malo({ refracciones: { final: { dipTotal: '62.55' } } }, 'refracciones.final.dipTotal');
      await malo({ refracciones: { anterior: { addOd: '1' } } }, 'refracciones.anterior.addOd');
      await malo({ valores: [{ seccion: 'queratometria', campo: 'k1', ojo: 'od', valor: 'abc' }] }, 'valores.0.valor');
      await malo({ valores: [{ seccion: 'queratometria', campo: 'nada', ojo: 'od', valor: '1' }] }, 'valores.0.campo');
      await malo({ valores: [{ seccion: 'motilidad', campo: 'motilidad', ojo: null, valor: 'x' }] }, 'valores.0.ojo');
      await malo({ valores: [{ seccion: 'motilidad', campo: 'motilidad', ojo: 'ao', valor: 'x' }] }, 'valores.0.ojo');
      await malo({ motivo: '   ' }, 'motivo');
    });

    it('la presión intraocular se rechaza mientras la óptica no la active (C12)', async () => {
      const pio = { valores: [{ seccion: 'presion_intraocular', campo: 'pio', ojo: 'od', valor: '15' }] };
      const formulario = await api().get('/api/clinica/formulario').set('Cookie', clinico).expect(200);
      expect(formulario.body.secciones.map((s: { clave: string }) => s.clave)).not.toContain('presion_intraocular');
      const r = await editar(clinico, id, pio).expect(400);
      expect(r.body.errores[0].campo).toBe('valores.0.seccion');

      await presionIntraocular(true);
      const activo = await api().get('/api/clinica/formulario').set('Cookie', clinico).expect(200);
      expect(activo.body.secciones.map((s: { clave: string }) => s.clave)).toContain('presion_intraocular');
      await editar(clinico, id, pio).expect(200);
      // Sur no se entera de la configuración de Norte.
      const sur = await api().get('/api/clinica/formulario').set('Cookie', adminSur).expect(200);
      expect(sur.body.configuracion.presionIntraocular).toBe(false);
      await presionIntraocular(false);
    });

    it('solo quien abrió el borrador o la administradora general lo editan y cierran (C10)', async () => {
      const ajeno = await editar(otroClinico, id, {}).expect(403);
      expect(ajeno.body.message).toMatch(/Solo quien abrió/);
      await api().post(`/api/consultas/${id}/cerrar`).set('Cookie', otroClinico).expect(403);
      const ficha = await api().get(`/api/consultas/${id}`).set('Cookie', otroClinico).expect(200);
      expect(ficha.body.puede_editar).toBe(false);
      // El PATCH reemplaza el borrador completo: lo que no viene queda vacío.
      await editar(adminNorte, id, {
        antecedentes: { oculares: 'Ninguno (ficticio)' },
        refracciones: { final: { esferaOd: '-1.00', esferaOi: '-1.25', dipTotal: '62' } },
      }).expect(200);
    });

    it('al cerrar se genera la medida del paciente; después no se edita (API 409 y trigger)', async () => {
      const r = await api().post(`/api/consultas/${id}/cerrar`).set('Cookie', clinico).expect(201);
      expect(r.body.estado).toBe('cerrada');
      expect(r.body.medida_id).toBeTruthy();
      expect(r.body.puede_editar).toBe(false);
      await editar(clinico, id, {}).expect(409);
      await api().post(`/api/consultas/${id}/cerrar`).set('Cookie', clinico).expect(409);
      await editar(adminNorte, id, {}).expect(409);

      const historia = await api().get(`/api/pacientes/${ANA}/historia`).set('Cookie', clinico).expect(200);
      const medida = historia.body.medidas.find((m: { consulta_id: string }) => m.consulta_id === id);
      expect(medida).toMatchObject({ origen: 'consulta', esfera_od: -1, esfera_oi: -1.25, dip_total: 62 });

      // Ni el dueño de la base puede cambiar una consulta cerrada ni sus secciones.
      await expect(dueno.query(`UPDATE consultas SET diagnostico = 'x' WHERE id = $1`, [id])).rejects.toMatchObject({ code: 'NX002' });
      await expect(dueno.query(`UPDATE consulta_refracciones SET esfera_od = 0 WHERE consulta_id = $1`, [id])).rejects.toMatchObject({ code: 'NX002' });
      await expect(
        dueno.query(`INSERT INTO consulta_valores (organizacion_id, consulta_id, seccion, campo, ojo, valor) VALUES ($1, $2, 'motilidad', 'motilidad', 'od', 'x')`, [
          NORTE,
          id,
        ]),
      ).rejects.toMatchObject({ code: 'NX002' });
    });

    it('una consulta cerrada admite notas (auditadas); un borrador no', async () => {
      const r = await api().post(`/api/consultas/${id}/notas`).set('Cookie', otroClinico).send({ texto: '  Nota posterior de prueba  ' }).expect(201);
      expect(r.body.notas).toHaveLength(1);
      expect(r.body.notas[0].texto).toBe('Nota posterior de prueba');
      expect(await auditorias('agregar_nota', id)).toBe(1);
      await api().post(`/api/consultas/${BORRADOR_CLINICO}/notas`).set('Cookie', clinico).send({ texto: 'x' }).expect(400);
      await api().post(`/api/consultas/${id}/notas`).set('Cookie', clinico).send({ texto: '   ' }).expect(400);
    });

    it('la siguiente consulta precarga como "anterior" la refracción final recién cerrada', async () => {
      const r = await nueva(clinico, ANA).expect(201);
      expect(r.body.refracciones.anterior).toMatchObject({ esfera_od: -1, esfera_oi: -1.25 });
      expect(r.body.antecedentes.oculares).toBe('Ninguno (ficticio)');
    });

    it('un paciente sin consultas previas empieza sin precarga', async () => {
      const r = await nueva(clinico, MARIA).expect(201);
      expect(r.body.refracciones.anterior).toBeUndefined();
      expect(r.body.antecedentes).toEqual({ oculares: null, sistemicos: null, farmacologicos: null, familiares: null });
    });
  });

  // ---------------------------------------------------------------------------
  describe('Lectura auditada, listado y receta', () => {
    it('abrir una consulta y el historial del paciente queda como ver_historia', async () => {
      const antes = await auditorias('ver_historia', CONSULTA_CERRADA);
      const r = await api().get(`/api/consultas/${CONSULTA_CERRADA}`).set('Cookie', clinico).expect(200);
      expect(r.headers['cache-control']).toBe('private, no-store');
      expect(r.body.valores).toEqual(expect.arrayContaining([{ seccion: 'agudeza_visual', campo: 'av', ojo: 'od', valor: '20/40' }]));
      expect(await auditorias('ver_historia', CONSULTA_CERRADA)).toBe(antes + 1);
      await api().get(`/api/pacientes/${LUIS}/historia`).set('Cookie', clinico).expect(200);
      expect(await auditorias('ver_historia', LUIS)).toBe(1);
    });

    it('el listado filtra por estado y por búsqueda sin tildes, y no trae datos clínicos', async () => {
      const borradores = await api().get('/api/consultas?estado=borrador').set('Cookie', clinico).expect(200);
      expect(borradores.body.datos.every((c: { estado: string }) => c.estado === 'borrador')).toBe(true);
      const ana = await api().get(`/api/consultas?busqueda=${encodeURIComponent('ANA prueba')}`).set('Cookie', clinico).expect(200);
      expect(ana.body.datos.length).toBeGreaterThan(0);
      expect(ana.body.datos.every((c: { paciente_id: string }) => c.paciente_id === ANA)).toBe(true);
      expect(ana.body.datos[0].motivo).toBeUndefined();
    });

    it('imprime la receta en PDF (auditada) solo de consultas cerradas con refracción final', async () => {
      const r = await api().get(`/api/consultas/${CONSULTA_CERRADA}/receta`).set('Cookie', clinico).buffer(true).parse(binario).expect(200);
      expect(r.headers['content-type']).toBe('application/pdf');
      expect((r.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
      expect(await auditorias('imprimir_receta', CONSULTA_CERRADA)).toBe(1);
      await api().get(`/api/consultas/${BORRADOR_CLINICO}/receta`).set('Cookie', clinico).expect(409);
    });
  });

  // ---------------------------------------------------------------------------
  describe('Fotos', () => {
    let fotoId: string;

    it('sube una foto al borrador, la sirve con permiso (auditado) y la quita', async () => {
      const r = await api()
        .post(`/api/consultas/${BORRADOR_CLINICO}/adjuntos`)
        .set('Cookie', clinico)
        .field('descripcion', 'Esquema de lámpara')
        .attach('archivo', PNG, { filename: '../../esquema.png', contentType: 'image/png' })
        .expect(201);
      expect(r.body.adjuntos).toHaveLength(1);
      fotoId = r.body.adjuntos[0].id;
      expect(r.body.adjuntos[0].nombre_original).not.toMatch(/[\/]/);
      expect(r.body.adjuntos[0]).toMatchObject({ tipo: 'image/png', descripcion: 'Esquema de lámpara' });

      const foto = await api().get(`/api/consultas/${BORRADOR_CLINICO}/adjuntos/${fotoId}`).set('Cookie', lector).buffer(true).parse(binario).expect(200);
      expect(foto.headers['content-type']).toBe('image/png');
      expect(foto.headers['cache-control']).toBe('private, no-store');
      expect((foto.body as Buffer).equals(PNG)).toBe(true);
      expect(await auditorias('ver_adjunto', BORRADOR_CLINICO)).toBe(1);

      await api().get(`/api/consultas/${BORRADOR_CLINICO}/adjuntos/${fotoId}`).set('Cookie', vendedora).expect(403);
      await api().patch(`/api/consultas/${BORRADOR_CLINICO}/adjuntos/${fotoId}/estado`).set('Cookie', otroClinico).expect(403);
      const quitada = await api().patch(`/api/consultas/${BORRADOR_CLINICO}/adjuntos/${fotoId}/estado`).set('Cookie', clinico).expect(200);
      expect(quitada.body.adjuntos).toHaveLength(0);
      await api().get(`/api/consultas/${BORRADOR_CLINICO}/adjuntos/${fotoId}`).set('Cookie', clinico).expect(404);
    });

    it('C10: en un borrador ajeno no se suben fotos (403, sin fila ni archivo); la administradora general sí', async () => {
      const filas = async () =>
        Number((await dueno.query('SELECT count(*) FROM consulta_adjuntos WHERE consulta_id = $1', [BORRADOR_CLINICO])).rows[0].count);
      const archivos = async () => (await readdir(join(carpetaArchivos(), NORTE, BORRADOR_CLINICO)).catch(() => [])).length;
      const [filasAntes, archivosAntes] = [await filas(), await archivos()];
      const r = await api()
        .post(`/api/consultas/${BORRADOR_CLINICO}/adjuntos`)
        .set('Cookie', otroClinico)
        .attach('archivo', PNG, { filename: 'ajena.png', contentType: 'image/png' })
        .expect(403);
      expect(r.body.message).toMatch(/Solo quien abrió esta consulta/);
      expect(await filas()).toBe(filasAntes);
      expect(await archivos()).toBe(archivosAntes);

      const admin = await api()
        .post(`/api/consultas/${BORRADOR_CLINICO}/adjuntos`)
        .set('Cookie', adminNorte)
        .attach('archivo', PNG, { filename: 'admin.png', contentType: 'image/png' })
        .expect(201);
      const nueva = admin.body.adjuntos.at(-1).id;
      await api().patch(`/api/consultas/${BORRADOR_CLINICO}/adjuntos/${nueva}/estado`).set('Cookie', adminNorte).expect(200);
    });

    it('rechaza archivos que no son imagen y fotos de más de 5 MB', async () => {
      const texto = await api()
        .post(`/api/consultas/${BORRADOR_CLINICO}/adjuntos`)
        .set('Cookie', clinico)
        .attach('archivo', Buffer.from('no soy una imagen'), { filename: 'foto.png', contentType: 'image/png' })
        .expect(400);
      expect(texto.body.errores[0].campo).toBe('archivo');
      const grande = await api()
        .post(`/api/consultas/${BORRADOR_CLINICO}/adjuntos`)
        .set('Cookie', clinico)
        .attach('archivo', Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]), { filename: 'grande.png', contentType: 'image/png' })
        .expect(400);
      expect(grande.body.message).toMatch(/5 MB/);
    });

    it('una consulta cerrada admite fotos, pero no se quitan', async () => {
      const r = await api()
        .post(`/api/consultas/${CONSULTA_CERRADA}/adjuntos`)
        .set('Cookie', otroClinico)
        .attach('archivo', PNG, { filename: 'fondo.png', contentType: 'image/png' })
        .expect(201);
      const id = r.body.adjuntos[0].id;
      await api().patch(`/api/consultas/${CONSULTA_CERRADA}/adjuntos/${id}/estado`).set('Cookie', adminNorte).expect(409);
    });
  });

  // ---------------------------------------------------------------------------
  describe('Aislamiento Norte / Sur', () => {
    it('Sur no lee, cuenta, edita, anota ni descarga nada clínico de Norte', async () => {
      await api().get(`/api/consultas/${CONSULTA_CERRADA}`).set('Cookie', adminSur).expect(404);
      await api().get(`/api/pacientes/${ANA}/historia`).set('Cookie', adminSur).expect(404);
      await api().get(`/api/consultas/${CONSULTA_CERRADA}/receta`).set('Cookie', adminSur).expect(404);
      await editar(adminSur, BORRADOR_CLINICO, {}).expect(404);
      await api().post(`/api/consultas/${BORRADOR_CLINICO}/cerrar`).set('Cookie', adminSur).expect(404);
      await api().post(`/api/consultas/${CONSULTA_CERRADA}/notas`).set('Cookie', adminSur).send({ texto: 'x' }).expect(404);
      await api()
        .post(`/api/consultas/${CONSULTA_CERRADA}/adjuntos`)
        .set('Cookie', adminSur)
        .attach('archivo', PNG, { filename: 'x.png', contentType: 'image/png' })
        .expect(404);
      const fotos = await dueno.query('SELECT id FROM consulta_adjuntos WHERE consulta_id = $1 LIMIT 1', [CONSULTA_CERRADA]);
      await api().get(`/api/consultas/${CONSULTA_CERRADA}/adjuntos/${fotos.rows[0].id}`).set('Cookie', adminSur).expect(404);

      const lista = await api().get('/api/consultas?tamano=100').set('Cookie', adminSur).expect(200);
      expect(lista.body.total).toBe(1);
      expect(lista.body.datos.map((c: { id: string }) => c.id)).toEqual([CONSULTA_SUR]);
      // Sur crea en su propia sucursal, nunca con un paciente de Norte.
      await nueva(adminSur, ANA, SUCURSAL_SUR).expect(400);
    });

    it('Norte tampoco ve la consulta de Sur', async () => {
      await api().get(`/api/consultas/${CONSULTA_SUR}`).set('Cookie', adminNorte).expect(404);
      await api().get(`/api/pacientes/${PACIENTE_SUR}/historia`).set('Cookie', adminNorte).expect(404);
      const lista = await api().get('/api/consultas?tamano=100').set('Cookie', adminNorte).expect(200);
      expect(lista.body.datos.map((c: { id: string }) => c.id)).not.toContain(CONSULTA_SUR);
    });

    it('un id que no es uuid es 404', async () => {
      await api().get('/api/consultas/no-es-uuid').set('Cookie', clinico).expect(404);
    });
  });
});
