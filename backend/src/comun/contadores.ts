import type { EntityManager } from 'typeorm';

/**
 * Siguiente número de un contador de la óptica actual (tabla contadores, V004).
 * Empieza en 1 y nunca repite número, aunque dos peticiones lo pidan a la vez:
 * la fila del contador se bloquea hasta que termina la transacción.
 *
 * Debe llamarse con el EntityManager de la petición (contexto de organización):
 * cada óptica tiene su propia numeración.
 *
 * Preparado para el Nº HC (clave 'nro_historia'), cuyo FORMATO está pendiente de NALUX.
 * Todavía no se usa al registrar pacientes.
 */
export async function siguienteContador(m: EntityManager, clave: string): Promise<number> {
  const [fila]: { valor: string }[] = await m.query('SELECT siguiente_contador($1) AS valor', [clave]);
  return Number(fila.valor);
}
