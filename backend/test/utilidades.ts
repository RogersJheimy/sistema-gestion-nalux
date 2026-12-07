/**
 * Utilidades comunes de las pruebas e2e.
 */
import { parse } from 'dotenv';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';

/**
 * Conexión con el usuario DUEÑO (database/.env) a la base de PRUEBAS (la que fijó
 * test/entorno-pruebas.ts en process.env.DB_NAME). Sirve para preparar y limpiar lo que
 * nalux_app no puede tocar (borrar, leer intentos_ingreso…). Hay que cerrarla con end().
 */
export async function conexionDueno(): Promise<Client> {
  const entorno = parse(readFileSync(join(__dirname, '..', '..', 'database', '.env')));
  const cliente = new Client({
    host: entorno.DB_HOST,
    port: Number(entorno.DB_PORT),
    database: process.env.DB_NAME,
    user: entorno.DB_OWNER_USER,
    password: entorno.DB_OWNER_PASSWORD,
  });
  await cliente.connect();
  return cliente;
}
