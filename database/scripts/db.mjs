// =====================================================================
// NALUX · Ejecutor de scripts SQL de la base de datos
//
//   pnpm db:migrar    aplica, en orden, las migraciones pendientes (migraciones/V###__nombre.sql)
//   pnpm db:revertir  deshace la última migración aplicada (V###__nombre.down.sql)
//   pnpm db:estado    muestra qué migraciones están aplicadas
//   pnpm db:semilla   carga los datos de prueba ficticios (semillas/demo.sql)
//
// Cada script se ejecuta dentro de una transacción: si algo falla, no queda nada a medias.
// Lo aplicado se registra en la tabla migraciones_aplicadas.
// Se conecta con el usuario dueño de las tablas (database/.env).
// =====================================================================
import 'dotenv/config';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CARPETA_MIGRACIONES = path.join(RAIZ, 'migraciones');
const ARCHIVO_SEMILLA = path.join(RAIZ, 'semillas', 'demo.sql');
const PATRON = /^V(\d{3})__([a-z0-9_]+)\.sql$/;

function variable(nombre) {
  const valor = process.env[nombre];
  if (!valor || !valor.trim()) {
    console.error(`Falta ${nombre}. Copia database/.env.example como database/.env y complétalo.`);
    process.exit(1);
  }
  return valor;
}

async function conectar() {
  const cliente = new pg.Client({
    host: variable('DB_HOST'),
    port: Number(variable('DB_PORT')),
    database: variable('DB_NAME'),
    user: variable('DB_OWNER_USER'),
    password: variable('DB_OWNER_PASSWORD'),
  });
  await cliente.connect();
  await cliente.query(`
    CREATE TABLE IF NOT EXISTS migraciones_aplicadas (
      version     varchar(3)  PRIMARY KEY,
      nombre      text        NOT NULL,
      aplicada_en timestamptz NOT NULL DEFAULT now()
    )
  `);
  return cliente;
}

async function listarMigraciones() {
  const archivos = await readdir(CARPETA_MIGRACIONES);
  return archivos
    .map((archivo) => {
      const m = PATRON.exec(archivo);
      return m ? { version: m[1], nombre: m[2], archivo } : null;
    })
    .filter(Boolean)
    .sort((a, b) => a.version.localeCompare(b.version));
}

async function aplicadas(cliente) {
  const { rows } = await cliente.query('SELECT version FROM migraciones_aplicadas');
  return new Set(rows.map((r) => r.version));
}

async function enTransaccion(cliente, trabajo) {
  await cliente.query('BEGIN');
  try {
    await trabajo();
    await cliente.query('COMMIT');
  } catch (error) {
    await cliente.query('ROLLBACK');
    throw error;
  }
}

async function migrar(cliente) {
  const hechas = await aplicadas(cliente);
  const pendientes = (await listarMigraciones()).filter((m) => !hechas.has(m.version));
  if (pendientes.length === 0) {
    console.log('No hay migraciones pendientes.');
    return;
  }
  for (const m of pendientes) {
    const sql = await readFile(path.join(CARPETA_MIGRACIONES, m.archivo), 'utf8');
    await enTransaccion(cliente, async () => {
      await cliente.query(sql);
      await cliente.query('INSERT INTO migraciones_aplicadas (version, nombre) VALUES ($1, $2)', [m.version, m.nombre]);
    });
    console.log(`Aplicada V${m.version} ${m.nombre}`);
  }
}

async function revertir(cliente) {
  const { rows } = await cliente.query(
    'SELECT version, nombre FROM migraciones_aplicadas ORDER BY version DESC LIMIT 1',
  );
  if (rows.length === 0) {
    console.log('No hay migraciones aplicadas.');
    return;
  }
  const { version, nombre } = rows[0];
  const archivo = path.join(CARPETA_MIGRACIONES, `V${version}__${nombre}.down.sql`);
  const sql = await readFile(archivo, 'utf8');
  await enTransaccion(cliente, async () => {
    await cliente.query(sql);
    await cliente.query('DELETE FROM migraciones_aplicadas WHERE version = $1', [version]);
  });
  console.log(`Revertida V${version} ${nombre}`);
}

async function estado(cliente) {
  const hechas = await aplicadas(cliente);
  const todas = await listarMigraciones();
  if (todas.length === 0) console.log('No hay archivos de migración.');
  for (const m of todas) {
    console.log(`${hechas.has(m.version) ? '[aplicada]  ' : '[pendiente] '} V${m.version} ${m.nombre}`);
  }
}

async function semilla(cliente) {
  const sql = await readFile(ARCHIVO_SEMILLA, 'utf8');
  await enTransaccion(cliente, () => cliente.query(sql));
  console.log('Datos de prueba cargados (semillas/demo.sql).');
}

const comandos = { migrar, revertir, estado, semilla };
const comando = process.argv[2];

if (!comandos[comando]) {
  console.error(`Uso: node scripts/db.mjs <${Object.keys(comandos).join('|')}>`);
  process.exit(1);
}

let cliente;
try {
  cliente = await conectar();
  await comandos[comando](cliente);
} catch (error) {
  console.error(`Error en "${comando}": ${error.message}`);
  process.exitCode = 1;
} finally {
  await cliente?.end();
}
