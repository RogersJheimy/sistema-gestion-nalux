import { isAbsolute } from 'node:path';

/**
 * Revisión de la configuración al arrancar en producción (NODE_ENV=production).
 * Si algo falta o conserva un valor de desarrollo, la API NO arranca y dice qué corregir:
 * es preferible un servicio detenido a uno publicado con secretos de ejemplo.
 *
 * Valores de desarrollo conocidos (backend/.env.example y database/sql/00_crear_base_y_roles.sql).
 */
const SECRETOS_DE_EJEMPLO = ['cambia-este-secreto-de-desarrollo-por-uno-propio-0001'];
const CONTRASENAS_DE_DESARROLLO = ['nalux_app_dev', 'nalux_dev_local'];

export function problemasDeProduccion(entorno: NodeJS.ProcessEnv): string[] {
  const problemas: string[] = [];
  const valor = (clave: string) => entorno[clave]?.trim() ?? '';

  const secreto = valor('JWT_SECRETO');
  if (secreto.length < 32) problemas.push('JWT_SECRETO debe tener al menos 32 caracteres.');
  if (SECRETOS_DE_EJEMPLO.includes(secreto)) problemas.push('JWT_SECRETO es el de ejemplo: genera uno propio.');

  const origen = valor('WEB_ORIGIN');
  let url: URL | null = null;
  try {
    url = new URL(origen);
  } catch {
    problemas.push('WEB_ORIGIN debe ser la dirección pública del sistema, por ejemplo https://sistema.ejemplo.bo.');
  }
  if (url) {
    if (url.protocol !== 'https:') problemas.push('WEB_ORIGIN debe usar https://.');
    if (['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) problemas.push('WEB_ORIGIN no puede ser localhost en producción.');
    if (url.pathname !== '/' || url.search || url.hash) problemas.push('WEB_ORIGIN es solo el origen, sin ruta (https://dominio).');
  }

  const clave = valor('DB_APP_PASSWORD');
  if (clave.length < 16) problemas.push('DB_APP_PASSWORD debe tener al menos 16 caracteres.');
  if (CONTRASENAS_DE_DESARROLLO.includes(clave)) problemas.push('DB_APP_PASSWORD es la de desarrollo.');
  if (/_(dev|test)$/.test(valor('DB_NAME'))) problemas.push(`DB_NAME (${valor('DB_NAME')}) es una base de desarrollo o de pruebas.`);

  if (!valor('TRUST_PROXY')) {
    problemas.push('TRUST_PROXY debe definirse explícitamente (con Nginx en la misma máquina: loopback).');
  }

  const archivos = valor('ARCHIVOS_DIR');
  if (!archivos || !isAbsolute(archivos)) {
    problemas.push('ARCHIVOS_DIR debe ser una ruta absoluta (por ejemplo /var/lib/nalux/archivos), incluida en los respaldos.');
  }
  return problemas;
}

/** Lanza un error con la lista de problemas si se arranca en producción mal configurado. */
export function validarEntornoProduccion(entorno: NodeJS.ProcessEnv = process.env): void {
  if (entorno.NODE_ENV !== 'production') return;
  const problemas = problemasDeProduccion(entorno);
  if (problemas.length > 0) {
    throw new Error(`Configuración de producción incompleta (backend/.env):\n- ${problemas.join('\n- ')}`);
  }
}
