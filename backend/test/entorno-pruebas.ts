/**
 * Se ejecuta antes de cada archivo de pruebas (jest.config.js → setupFiles).
 *
 * Las pruebas e2e corren SIEMPRE contra la base de pruebas (nalux_test), nunca contra la de
 * desarrollo: así los datos que se crean a mano en nalux_dev no rompen los conteos de la semilla.
 * Usa los mismos usuarios de backend/.env (nalux_app) y database/.env (nalux); solo cambia el
 * nombre de la base: DB_NAME_PRUEBAS, o nalux_test si no se define.
 *
 * En @nestjs/config, process.env manda sobre backend/.env: AppModule se conecta a esta base.
 * `pnpm --filter backend test:e2e` la deja como recién creada antes de correr
 * (database: reiniciar:pruebas → revierte, migra y carga la semilla).
 */
const base = process.env.DB_NAME_PRUEBAS?.trim() || 'nalux_test';
if (!base.endsWith('_test')) {
  throw new Error(`DB_NAME_PRUEBAS debe terminar en "_test" (es "${base}"): las pruebas no tocan otra base.`);
}
process.env.DB_NAME = base;

// Las fotos de las pruebas van a una carpeta temporal, nunca a la de desarrollo.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { join } = require('node:path') as typeof import('node:path');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { tmpdir } = require('node:os') as typeof import('node:os');
process.env.ARCHIVOS_DIR = join(tmpdir(), 'nalux-archivos-pruebas');
