/**
 * Pruebas e2e contra la base de PRUEBAS (nalux_test; ver test/entorno-pruebas.ts), nunca contra nalux_dev.
 * `pnpm --filter backend test:e2e` la rehace (revierte, migra y carga la semilla) y corre las pruebas;
 * `test:e2e:solo` corre las pruebas sin rehacerla.
 */
module.exports = {
  rootDir: '.',
  testRegex: 'test/.*\\.e2e-spec\\.ts$',
  moduleFileExtensions: ['ts', 'js', 'json'],
  transform: { '^.+\\.ts$': ['ts-jest', { tsconfig: 'tsconfig.spec.json' }] },
  testEnvironment: 'node',
  setupFiles: ['<rootDir>/test/entorno-pruebas.ts'],
  testTimeout: 30000,
};
