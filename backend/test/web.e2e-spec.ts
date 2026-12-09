/**
 * H12 · Web institucional y catálogo: la web pública lee SOLO lo publicado de la óptica que fija
 * el servidor (WEB_ORGANIZACION), sin costos, stock ni datos internos; un producto no publicado no
 * aparece; los datos de otra óptica no aparecen; la administración exige web.administrar y está
 * aislada entre ópticas (Norte/Sur).
 * Corre en la base de pruebas (nalux_test). Lo que crea se borra o restaura al final con el dueño.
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
const CLASICA = 'a0000000-0000-4000-8000-000000000f01'; // publicada, con precio
const LIVIANA = 'a0000000-0000-4000-8000-000000000f02'; // publicada, sin precio
const ESTUCHE = 'a0000000-0000-4000-8000-000000000f03'; // NO publicado
const MONTURA_SUR = 'b0000000-0000-4000-8000-000000000f01';
const MONTURAS_NORTE = 'a0000000-0000-4000-8000-000000000c01';
const ACCESORIOS_NORTE = 'a0000000-0000-4000-8000-000000000c03';
const PROMO_VIGENTE = 'a0000000-0000-4000-8000-000000000461';
const PROMO_TERMINADA = 'a0000000-0000-4000-8000-000000000462';
const PROMO_SUR = 'b0000000-0000-4000-8000-000000000461';
const CONTRASENA = 'Demo-2026!';
const IP = '203.0.113.112';
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);
/** Lo único que la web puede decir de un producto. */
const CLAVES_PRODUCTO = ['categoria', 'colores', 'id', 'imagenId', 'marca', 'material', 'nombre', 'precioDesde', 'precioHasta', 'tipo'];

describe('H12 · Web institucional y catálogo', () => {
  let app: NestExpressApplication;
  let dueno: Client;
  let inicio: Date;
  let hoy: string;
  let contenidoOriginal: { organizacion_id: string; contenido: unknown }[];
  const api = () => request(app.getHttpServer());

  let adminNorte: string;
  let vendedora: string;
  let adminSur: string;

  async function ingresar(identificador: string): Promise<string> {
    const r = await api().post('/api/auth/ingresar').set('X-Forwarded-For', IP).send({ identificador, contrasena: CONTRASENA });
    expect(r.status).toBe(200);
    return ([] as string[])
      .concat(r.headers['set-cookie'] ?? [])
      .find((c) => c.startsWith(`${COOKIE_SESION}=`))!
      .split(';')[0];
  }

  const web = (slug: string | null) => {
    if (slug === null) delete process.env.WEB_ORGANIZACION;
    else process.env.WEB_ORGANIZACION = slug;
  };
  const sitio = () => api().get('/api/web/publico/sitio');
  const catalogo = (q: Record<string, string> = {}) => api().get('/api/web/publico/productos').query(q);
  const idsCatalogo = async (q: Record<string, string> = {}) => {
    const r = await catalogo(q);
    expect(r.status).toBe(200);
    return (r.body.datos as { id: string }[]).map((p) => p.id).sort();
  };
  const subirFoto = (cookie: string, productoId: string) =>
    api().post(`/api/web/productos/${productoId}/imagenes`).set('Cookie', cookie).attach('archivo', PNG, { filename: 'foto.png', contentType: 'image/png' });
  const subirImagen = (cookie: string) =>
    api().post('/api/web/imagenes').set('Cookie', cookie).field('textoAlternativo', 'Imagen de prueba').attach('archivo', PNG, { filename: 'portada.png', contentType: 'image/png' });

  beforeAll(async () => {
    dueno = await conexionDueno();
    await dueno.query(`DELETE FROM intentos_ingreso WHERE ip <<= '203.0.113.0/24'::inet`);
    const ahora = await dueno.query(`SELECT now() AS ahora, (now() AT TIME ZONE 'America/La_Paz')::date::text AS hoy`);
    inicio = ahora.rows[0].ahora;
    hoy = ahora.rows[0].hoy;
    contenidoOriginal = (await dueno.query('SELECT organizacion_id, contenido FROM web_contenido')).rows;

    web('demo-norte');
    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarApp(app);
    await app.init();
    [adminNorte, vendedora, adminSur] = await Promise.all([ingresar('admin.norte'), ingresar('vendedora.norte'), ingresar('admin.sur')]);
  });

  afterEach(() => web('demo-norte'));

  afterAll(async () => {
    try {
      await dueno.query('BEGIN');
      await dueno.query('UPDATE promociones SET imagen_id = NULL WHERE imagen_id IN (SELECT id FROM web_imagenes WHERE creado_en >= $1)', [inicio]);
      await dueno.query('DELETE FROM promociones WHERE creado_en >= $1', [inicio]);
      await dueno.query('UPDATE promociones SET activo = true WHERE id = $1', [PROMO_VIGENTE]);
      for (const c of contenidoOriginal) {
        await dueno.query('UPDATE web_contenido SET contenido = $2, actualizado_por = NULL WHERE organizacion_id = $1', [c.organizacion_id, c.contenido]);
      }
      await dueno.query('DELETE FROM web_contenido WHERE organizacion_id <> ALL($1::uuid[])', [contenidoOriginal.map((c) => c.organizacion_id)]);
      await dueno.query('DELETE FROM web_imagenes WHERE creado_en >= $1', [inicio]);
      await dueno.query(
        `UPDATE productos SET publicado_web = (id IN ($1, $2, $3)), mostrar_precio_web = (id = $1),
                nombre_web = CASE id WHEN $1 THEN 'Clásica Norte (ejemplo)' WHEN $3 THEN 'Montura Sur (ejemplo)' END,
                descripcion_web = CASE WHEN id = $1 THEN 'Montura de ejemplo para las pruebas de la web.' END
          WHERE organizacion_id IN ($4, $5)`,
        [CLASICA, LIVIANA, MONTURA_SUR, NORTE, SUR],
      );
      await dueno.query(`DELETE FROM auditoria WHERE creado_en >= $1 AND entidad IN ('web', 'web_imagen', 'promocion', 'producto')`, [inicio]);
      await dueno.query('COMMIT');
    } catch (e) {
      await dueno.query('ROLLBACK');
      throw e;
    } finally {
      await dueno.end();
      await app.close();
    }
  });

  // ---------- Web pública ----------

  it('la web lee solo la óptica configurada en el servidor; sin configurar o con un slug desconocido no muestra nada', async () => {
    const r = await sitio();
    expect(r.status).toBe(200);
    expect(r.body.nombre).toBe('Óptica Demo Norte');
    expect(r.body.contenido.heroe.titulo).toBe('Web de ejemplo Norte');
    expect(r.body.contenido.contacto.whatsapp).toBe('59170000100');

    web(null);
    expect((await sitio()).status).toBe(404);
    expect((await catalogo()).status).toBe(404);
    web('no-existe');
    expect((await sitio()).status).toBe(404);
  });

  it('el visitante no puede elegir otra óptica (parámetros y encabezados se ignoran)', async () => {
    const r = await api().get('/api/web/publico/productos').query({ organizacion: SUR, slug: 'demo-sur' }).set('X-Organizacion-Id', SUR);
    // Los parámetros no declarados se rechazan; la óptica sigue siendo la del servidor.
    expect([200, 400]).toContain(r.status);
    expect(await idsCatalogo()).toEqual([CLASICA, LIVIANA].sort());
  });

  it('un producto no publicado no aparece ni en el listado, ni en el detalle, ni sus fotos', async () => {
    expect(await idsCatalogo()).toEqual([CLASICA, LIVIANA].sort());
    expect((await api().get(`/api/web/publico/productos/${ESTUCHE}`)).status).toBe(404);

    const foto = await subirFoto(adminNorte, ESTUCHE);
    expect(foto.status).toBe(201);
    const fotoId = foto.body.fotos[0].id;
    expect((await api().get(`/api/web/publico/imagenes/${fotoId}`)).status).toBe(404);
    // En el sistema sí se ve (vista previa)
    expect((await api().get(`/api/web/imagenes/${fotoId}/archivo`).set('Cookie', adminNorte)).status).toBe(200);
  });

  it('la web nunca envía costos, stock ni datos internos; el precio solo si la óptica lo marca', async () => {
    const r = await catalogo();
    for (const p of r.body.datos) expect(Object.keys(p).sort()).toEqual(CLAVES_PRODUCTO);
    const texto = JSON.stringify(r.body);
    for (const prohibido of ['precio_compra', 'precioCompra', 'costo', 'stock', 'codigo', 'proveedor', 'creado_por']) expect(texto).not.toContain(prohibido);

    const clasica = r.body.datos.find((p: { id: string }) => p.id === CLASICA);
    const liviana = r.body.datos.find((p: { id: string }) => p.id === LIVIANA);
    expect(typeof clasica.precioDesde).toBe('number');
    expect(liviana.precioDesde).toBeNull();
    expect(clasica.nombre).toBe('Clásica Norte (ejemplo)');

    const detalle = await api().get(`/api/web/publico/productos/${CLASICA}`);
    expect(detalle.status).toBe(200);
    expect(Object.keys(detalle.body).sort()).toEqual([...CLAVES_PRODUCTO, 'descripcion', 'fotos'].sort());
  });

  it('los datos de otra óptica no aparecen (Norte ↔ Sur)', async () => {
    expect((await api().get(`/api/web/publico/productos/${MONTURA_SUR}`)).status).toBe(404);
    const promosNorte = ((await sitio()).body.promociones as { id: string }[]).map((p) => p.id);
    expect(promosNorte).toEqual([PROMO_VIGENTE]); // ni la terminada ni la de Sur

    web('demo-sur');
    expect(await idsCatalogo()).toEqual([MONTURA_SUR]);
    expect((await api().get(`/api/web/publico/productos/${CLASICA}`)).status).toBe(404);
    const s = await sitio();
    expect(s.body.nombre).toBe('Óptica Demo Sur');
    expect((s.body.promociones as { id: string }[]).map((p) => p.id)).toEqual([PROMO_SUR]);
    expect(JSON.stringify(s.body)).not.toContain('Norte');
  });

  it('filtra por categoría y color con solo las opciones publicadas', async () => {
    const s = await sitio();
    expect((s.body.filtros.categorias as { id: string }[]).map((c) => c.id)).toEqual([MONTURAS_NORTE]);
    expect(await idsCatalogo({ categoria: ACCESORIOS_NORTE })).toEqual([]);
    expect(await idsCatalogo({ categoria: MONTURAS_NORTE })).toEqual([CLASICA, LIVIANA].sort());
    expect((await catalogo({ categoria: 'no-es-uuid' })).status).toBe(400);
  });

  // ---------- Administración ----------

  it('administrar la web exige sesión y web.administrar', async () => {
    expect((await api().get('/api/web/contenido')).status).toBe(401);
    expect((await api().get('/api/web/contenido').set('Cookie', vendedora)).status).toBe(403);
    expect((await api().patch(`/api/web/productos/${ESTUCHE}`).set('Cookie', vendedora).send({ publicado: true, mostrarPrecio: true })).status).toBe(403);
    expect((await subirImagen(vendedora)).status).toBe(403);
    expect((await api().get('/api/web/promociones').set('Cookie', vendedora)).status).toBe(403);
  });

  it('publicar y despublicar desde Inventario cambia la web en el momento (auditado)', async () => {
    const r = await api().patch(`/api/web/productos/${ESTUCHE}`).set('Cookie', adminNorte).send({ publicado: true, nombreWeb: '  Estuche web  ', descripcionWeb: '', mostrarPrecio: false });
    expect(r.status).toBe(200);
    expect(r.body.nombreWeb).toBe('Estuche web');
    expect(r.body.descripcionWeb).toBeNull();
    expect(await idsCatalogo()).toContain(ESTUCHE);

    expect((await api().patch(`/api/web/productos/${ESTUCHE}`).set('Cookie', adminNorte).send({ publicado: false, mostrarPrecio: false })).status).toBe(200);
    expect(await idsCatalogo()).not.toContain(ESTUCHE);
    const auditoria = await dueno.query(`SELECT accion FROM auditoria WHERE entidad = 'producto' AND entidad_id = $1 AND creado_en >= $2 ORDER BY creado_en`, [ESTUCHE, inicio]);
    expect(auditoria.rows.map((a) => a.accion)).toEqual(expect.arrayContaining(['publicar', 'despublicar']));
  });

  it('las fotos de un producto publicado se ven en la web, en orden, y al quitarlas dejan de verse', async () => {
    const a = await subirFoto(adminNorte, CLASICA);
    const b = await subirFoto(adminNorte, CLASICA);
    expect(b.status).toBe(201);
    const [primera, segunda] = b.body.fotos.map((f: { id: string }) => f.id);
    expect(a.body.fotos[0].id).toBe(primera);

    const imagen = await api().get(`/api/web/publico/imagenes/${primera}`);
    expect(imagen.status).toBe(200);
    expect(imagen.headers['content-type']).toContain('image/png');

    const movida = await api().patch(`/api/web/productos/${CLASICA}/imagenes/${segunda}/posicion`).set('Cookie', adminNorte).send({ direccion: 'arriba' });
    expect(movida.body.fotos.map((f: { id: string }) => f.id)).toEqual([segunda, primera]);
    const listado = await catalogo();
    expect(listado.body.datos.find((p: { id: string }) => p.id === CLASICA).imagenId).toBe(segunda);

    expect((await api().post(`/api/web/productos/${CLASICA}/imagenes/${segunda}/quitar`).set('Cookie', adminNorte)).status).toBe(201);
    expect((await api().get(`/api/web/publico/imagenes/${segunda}`)).status).toBe(404);

    const falso = await api().post(`/api/web/productos/${CLASICA}/imagenes`).set('Cookie', adminNorte).attach('archivo', Buffer.from('no soy imagen'), { filename: 'x.png', contentType: 'image/png' });
    expect(falso.status).toBe(400);
  });

  it('contenido: se guarda entero, valida WhatsApp y enlaces, y solo acepta imágenes de la propia óptica', async () => {
    const actual = (await api().get('/api/web/contenido').set('Cookie', adminNorte)).body.contenido;
    const imagen = await subirImagen(adminNorte);
    expect(imagen.status).toBe(201);

    const nuevo = { ...actual, heroe: { ...actual.heroe, titulo: 'Titular de prueba', imagenId: imagen.body.id }, contacto: { ...actual.contacto, whatsapp: '+591 7000-0100' } };
    const r = await api().put('/api/web/contenido').set('Cookie', adminNorte).send(nuevo);
    expect(r.status).toBe(200);
    expect(r.body.contenido.contacto.whatsapp).toBe('5917000010' + '0');
    const publico = await sitio();
    expect(publico.body.contenido.heroe.titulo).toBe('Titular de prueba');
    expect(publico.body.contenido.heroe.imagenId).toBe(imagen.body.id);
    expect((await api().get(`/api/web/publico/imagenes/${imagen.body.id}`)).status).toBe(200);

    const malo = await api()
      .put('/api/web/contenido')
      .set('Cookie', adminNorte)
      .send({ ...nuevo, contacto: { ...nuevo.contacto, whatsapp: 'abc' }, mapa: { enlace: 'http://inseguro.test', incrustado: 'https://otro.test/mapa' } });
    expect(malo.status).toBe(400);
    expect(malo.body.errores.map((e: { campo: string }) => e.campo).sort()).toEqual(['contacto.whatsapp', 'mapa.enlace', 'mapa.incrustado']);

    // Una imagen de Sur no se puede usar en Norte, ni Sur puede ver la de Norte
    const deSur = await subirImagen(adminSur);
    const ajena = await api().put('/api/web/contenido').set('Cookie', adminNorte).send({ ...nuevo, heroe: { ...nuevo.heroe, imagenId: deSur.body.id } });
    expect(ajena.status).toBe(400);
    expect((await api().get(`/api/web/imagenes/${imagen.body.id}/archivo`).set('Cookie', adminSur)).status).toBe(404);
    web('demo-sur');
    expect((await api().get(`/api/web/publico/imagenes/${imagen.body.id}`)).status).toBe(404);
    web('demo-norte');

    // Quitar la imagen la saca de la portada
    expect((await api().post(`/api/web/imagenes/${imagen.body.id}/quitar`).set('Cookie', adminNorte)).status).toBe(201);
    expect((await sitio()).body.contenido.heroe.imagenId).toBeNull();
  });

  it('promociones: vigencia por fecha de La Paz, desactivar las saca de la web, y cada óptica ve solo las suyas', async () => {
    const manana = new Date(`${hoy}T12:00:00Z`);
    manana.setUTCDate(manana.getUTCDate() + 1);
    const futura = manana.toISOString().slice(0, 10);

    expect((await api().post('/api/web/promociones').set('Cookie', adminNorte).send({ titulo: 'Mal', vigenteDesde: futura, vigenteHasta: hoy })).status).toBe(400);
    expect((await api().post('/api/web/promociones').set('Cookie', adminNorte).send({ titulo: 'Mal', vigenteDesde: '2026-02-30', vigenteHasta: futura })).status).toBe(400);

    const hoyMismo = await api().post('/api/web/promociones').set('Cookie', adminNorte).send({ titulo: 'Solo hoy (prueba)', vigenteDesde: hoy, vigenteHasta: hoy });
    expect(hoyMismo.status).toBe(201);
    expect(hoyMismo.body.estadoVigencia).toBe('vigente');
    const programada = await api().post('/api/web/promociones').set('Cookie', adminNorte).send({ titulo: 'Programada (prueba)', vigenteDesde: futura, vigenteHasta: futura });
    expect(programada.body.estadoVigencia).toBe('programada');

    let ids = ((await sitio()).body.promociones as { id: string }[]).map((p) => p.id);
    expect(ids).toEqual(expect.arrayContaining([PROMO_VIGENTE, hoyMismo.body.id]));
    expect(ids).not.toContain(programada.body.id);
    expect(ids).not.toContain(PROMO_TERMINADA);

    expect((await api().patch(`/api/web/promociones/${PROMO_VIGENTE}/estado`).set('Cookie', adminNorte).send({ activo: false })).status).toBe(200);
    ids = ((await sitio()).body.promociones as { id: string }[]).map((p) => p.id);
    expect(ids).not.toContain(PROMO_VIGENTE);

    // Aislamiento en la administración
    const deSur = (await api().get('/api/web/promociones').set('Cookie', adminSur)).body as { id: string }[];
    expect(deSur.map((p) => p.id)).toEqual([PROMO_SUR]);
    expect((await api().patch(`/api/web/promociones/${hoyMismo.body.id}`).set('Cookie', adminSur).send({ titulo: 'Robada', vigenteDesde: hoy, vigenteHasta: hoy })).status).toBe(404);
    expect((await api().patch(`/api/web/productos/${CLASICA}`).set('Cookie', adminSur).send({ publicado: false, mostrarPrecio: false })).status).toBe(404);
    expect((await api().get(`/api/web/productos/${CLASICA}`).set('Cookie', adminSur)).status).toBe(404);
    expect((await subirFoto(adminSur, CLASICA)).status).toBe(404);
    const productosSur = (await api().get('/api/web/productos').query({ publicacion: 'todos' }).set('Cookie', adminSur)).body;
    expect(productosSur.datos.map((p: { id: string }) => p.id)).toEqual([MONTURA_SUR]);
  });
});
