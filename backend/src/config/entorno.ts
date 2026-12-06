/**
 * Lectura de variables de entorno con error claro si falta alguna.
 * Se usa tanto en la API (ConfigService) como en el CLI de migraciones (process.env).
 */
export function variableRequerida(
  nombre: string,
  leer: (n: string) => string | undefined = (n) => process.env[n],
): string {
  const valor = leer(nombre);
  if (valor === undefined || valor.trim() === '') {
    throw new Error(
      `Falta la variable de entorno ${nombre}. Copia backend/.env.example como backend/.env y complétala.`,
    );
  }
  return valor;
}
