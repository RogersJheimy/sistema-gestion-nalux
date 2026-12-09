// =====================================================================
// NALUX · Crear una óptica real con su administradora general (H11)
//
//   pnpm --filter database crear-organizacion
//
// Pide los datos en la consola (la contraseña no se muestra) y, en UNA transacción, crea:
//   - la organización (nombre, slug, sufijo de usuarios y prefijo de códigos),
//   - la administradora general (contraseña guardada solo como hash argon2id),
//   - la sucursal principal, asignada a la administradora,
//   - el registro en auditoria (crear_organizacion).
// NO crea plantillas, catálogos, precios ni datos de ejemplo: los carga la administradora
// desde el sistema. Ningún dato real queda en el repositorio.
//
// Sin preguntas (para automatizar o probar): --sin-preguntas y las variables
//   NALUX_ORG_NOMBRE, NALUX_ORG_SLUG, NALUX_ORG_SUFIJO, NALUX_ORG_PREFIJO (opcional),
//   NALUX_SUCURSAL_NOMBRE, NALUX_ADMIN_NOMBRE, NALUX_ADMIN_CORREO,
//   NALUX_ADMIN_USUARIO (opcional, por defecto admin.<sufijo>), NALUX_ADMIN_CONTRASENA.
// --pruebas: usa la base de pruebas (DB_NAME_PRUEBAS, por defecto nalux_test).
// Se conecta con el usuario dueño (database/.env), igual que las migraciones.
// =====================================================================
import { hash } from '@node-rs/argon2';
import dotenv from 'dotenv';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: path.join(RAIZ, '.env') });

const argumentos = process.argv.slice(2);
const SIN_PREGUNTAS = argumentos.includes('--sin-preguntas');
if (argumentos.includes('--pruebas')) {
  process.env.DB_NAME = process.env.DB_NAME_PRUEBAS?.trim() || 'nalux_test';
  if (!process.env.DB_NAME.endsWith('_test')) {
    console.error(`Con --pruebas la base debe terminar en "_test" (es "${process.env.DB_NAME}").`);
    process.exit(1);
  }
}

// Mismas reglas que la API (backend/src/administracion/administracion.dto.ts).
const REGLAS = {
  nombre: { patron: /^.{2,150}$/u, mensaje: 'de 2 a 150 caracteres' },
  slug: { patron: /^[a-z0-9-]{2,60}$/, mensaje: 'de 2 a 60 letras minúsculas, números o guiones' },
  sufijo: { patron: /^[a-z0-9-]{2,20}$/, mensaje: 'de 2 a 20 letras minúsculas, números o guiones (sin punto)' },
  prefijo: { patron: /^[A-Z0-9-]{1,10}$/, mensaje: 'de 1 a 10 letras mayúsculas, números o guiones' },
  correo: { patron: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, mensaje: 'un correo válido' },
  usuario: { patron: /^[A-Za-z0-9._-]{3,40}$/, mensaje: 'de 3 a 40 letras, números, ".", "_" o "-"' },
  contrasena: { patron: /^.{12,200}$/su, mensaje: 'al menos 12 caracteres' },
};

const sinTildes = (texto) => texto.normalize('NFD').replace(/[̀-ͯ]/g, '');
const aSlug = (texto) => sinTildes(texto).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);

function validar(regla, valor, etiqueta) {
  if (!REGLAS[regla].patron.test(valor)) throw new Error(`${etiqueta}: debe tener ${REGLAS[regla].mensaje}.`);
  return valor;
}

/** Lee una línea; con oculto, no repite lo que se escribe (contraseñas). */
function preguntar(texto, { oculto = false, porDefecto = '' } = {}) {
  return new Promise((resolver) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (oculto) {
      rl._writeToOutput = (cadena) => {
        if (cadena.includes(texto)) rl.output.write(cadena);
      };
    }
    const sufijo = porDefecto ? ` [${porDefecto}]` : '';
    rl.question(`${texto}${sufijo}: `, (respuesta) => {
      rl.close();
      if (oculto) process.stdout.write('\n');
      resolver(respuesta.trim() || porDefecto);
    });
  });
}

async function datosInteractivos() {
  console.log('\nNueva óptica en NALUX. Escribe los datos REALES (no quedan en el repositorio).\n');
  const nombre = validar('nombre', await preguntar('Nombre de la óptica (como se mostrará)'), 'Nombre');
  const slug = validar('slug', await preguntar('Identificador corto (slug)', { porDefecto: aSlug(nombre) }), 'Slug');
  const sufijo = validar('sufijo', await preguntar('Sufijo de los nombres de usuario (nombre.sufijo)', { porDefecto: slug.split('-')[0].slice(0, 20) }), 'Sufijo');
  const prefijo = (await preguntar('Prefijo de los códigos de inventario (vacío = ninguno)')).toUpperCase();
  if (prefijo) validar('prefijo', prefijo, 'Prefijo');
  const sucursal = validar('nombre', await preguntar('Nombre de la sucursal principal'), 'Sucursal');
  const adminNombre = validar('nombre', await preguntar('Nombre completo de la administradora'), 'Nombre de la administradora');
  const adminCorreo = validar('correo', (await preguntar('Correo de la administradora')).toLowerCase(), 'Correo');
  const adminUsuario = validar('usuario', await preguntar('Nombre de usuario', { porDefecto: `admin.${sufijo}` }), 'Usuario');
  const contrasena = validar('contrasena', await preguntar('Contraseña inicial (no se muestra)', { oculto: true }), 'Contraseña');
  const repetida = await preguntar('Repite la contraseña', { oculto: true });
  if (repetida !== contrasena) throw new Error('Las contraseñas no coinciden.');
  return { nombre, slug, sufijo, prefijo, sucursal, adminNombre, adminCorreo, adminUsuario, contrasena };
}

function datosDeEntorno() {
  const v = (clave) => process.env[clave]?.trim() ?? '';
  const nombre = validar('nombre', v('NALUX_ORG_NOMBRE'), 'NALUX_ORG_NOMBRE');
  const slug = validar('slug', v('NALUX_ORG_SLUG') || aSlug(nombre), 'NALUX_ORG_SLUG');
  const sufijo = validar('sufijo', v('NALUX_ORG_SUFIJO'), 'NALUX_ORG_SUFIJO');
  const prefijo = v('NALUX_ORG_PREFIJO').toUpperCase();
  if (prefijo) validar('prefijo', prefijo, 'NALUX_ORG_PREFIJO');
  return {
    nombre,
    slug,
    sufijo,
    prefijo,
    sucursal: validar('nombre', v('NALUX_SUCURSAL_NOMBRE'), 'NALUX_SUCURSAL_NOMBRE'),
    adminNombre: validar('nombre', v('NALUX_ADMIN_NOMBRE'), 'NALUX_ADMIN_NOMBRE'),
    adminCorreo: validar('correo', v('NALUX_ADMIN_CORREO').toLowerCase(), 'NALUX_ADMIN_CORREO'),
    adminUsuario: validar('usuario', v('NALUX_ADMIN_USUARIO') || `admin.${sufijo}`, 'NALUX_ADMIN_USUARIO'),
    contrasena: validar('contrasena', process.env.NALUX_ADMIN_CONTRASENA ?? '', 'NALUX_ADMIN_CONTRASENA'),
  };
}

async function crear(datos) {
  const cliente = new pg.Client({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    database: process.env.DB_NAME,
    user: process.env.DB_OWNER_USER,
    password: process.env.DB_OWNER_PASSWORD,
  });
  await cliente.connect();
  try {
    await cliente.query('BEGIN');
    const repetidos = await cliente.query(
      `SELECT (SELECT count(*) FROM organizaciones WHERE slug = $1)::int AS slug,
              (SELECT count(*) FROM usuarios WHERE correo = $2)::int AS correo,
              (SELECT count(*) FROM usuarios WHERE nombre_usuario = $3)::int AS usuario`,
      [datos.slug, datos.adminCorreo, datos.adminUsuario],
    );
    const r = repetidos.rows[0];
    if (r.slug) throw new Error(`Ya existe una óptica con el slug "${datos.slug}".`);
    if (r.correo) throw new Error(`El correo ${datos.adminCorreo} ya está registrado.`);
    if (r.usuario) throw new Error(`El nombre de usuario ${datos.adminUsuario} ya está en uso.`);

    const configuracion = { sufijo_usuarios: datos.sufijo, ...(datos.prefijo ? { prefijo_codigos: datos.prefijo } : {}) };
    const org = await cliente.query(
      'INSERT INTO organizaciones (nombre, slug, configuracion) VALUES ($1, $2, $3) RETURNING id',
      [datos.nombre, datos.slug, configuracion],
    );
    const organizacionId = org.rows[0].id;
    const usuario = await cliente.query(
      `INSERT INTO usuarios (organizacion_id, nombre_completo, correo, nombre_usuario, hash_contrasena, es_administrador_general)
       VALUES ($1, $2, $3, $4, $5, true) RETURNING id`,
      [organizacionId, datos.adminNombre, datos.adminCorreo, datos.adminUsuario, await hash(datos.contrasena)],
    );
    const usuarioId = usuario.rows[0].id;
    const sucursal = await cliente.query(
      `INSERT INTO sucursales (organizacion_id, nombre, tipo, creado_por) VALUES ($1, $2, 'sucursal', $3) RETURNING id`,
      [organizacionId, datos.sucursal, usuarioId],
    );
    await cliente.query('INSERT INTO usuario_sucursales (organizacion_id, usuario_id, sucursal_id) VALUES ($1, $2, $3)', [
      organizacionId,
      usuarioId,
      sucursal.rows[0].id,
    ]);
    await cliente.query(
      `INSERT INTO auditoria (organizacion_id, usuario_id, accion, entidad, entidad_id, detalle)
       VALUES ($1, $2, 'crear_organizacion', 'organizacion', $1, $3)`,
      [organizacionId, usuarioId, { origen: 'scripts/crear-organizacion.mjs', slug: datos.slug }],
    );
    await cliente.query('COMMIT');
    return { organizacionId, usuarioId, sucursalId: sucursal.rows[0].id };
  } catch (error) {
    await cliente.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    await cliente.end();
  }
}

try {
  const datos = SIN_PREGUNTAS ? datosDeEntorno() : await datosInteractivos();
  const creado = await crear(datos);
  console.log(`\nÓptica "${datos.nombre}" creada en la base ${process.env.DB_NAME}.`);
  console.log(`  organizacion_id: ${creado.organizacionId}`);
  console.log(`  administradora:  ${datos.adminUsuario} (${datos.adminCorreo})`);
  console.log(`  sucursal:        ${datos.sucursal}`);
  console.log('Siguiente: ingresar con ese usuario, cambiar la contraseña si se compartió, y configurar la óptica desde Administración.');
  if (SIN_PREGUNTAS) console.log(JSON.stringify(creado));
} catch (error) {
  console.error(`No se creó nada: ${error.message}`);
  process.exit(1);
}
