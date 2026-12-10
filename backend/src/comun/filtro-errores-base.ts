import { type ArgumentsHost, Catch, type ExceptionFilter, Logger } from '@nestjs/common';
import type { Response } from 'express';
import { QueryFailedError } from 'typeorm';
import { errorPostgres } from './errores';

/**
 * Red de seguridad para los errores de la base que un servicio no tradujo (revisión general M3).
 * Los servicios siguen dando su mensaje específico (con el campo) donde ya lo hacen; aquí solo
 * llega lo que se escapó, que antes salía como 500 "Internal server error".
 *
 * - Concurrencia (40P01 interbloqueo, 40001 serialización, 55P03 bloqueo no disponible) → 409
 *   "vuelve a intentar": la transacción completa se revirtió, no quedó nada a medias.
 * - Reglas de los triggers (NX001–NX008) y unicidad (23505) → 409 o 400 con un mensaje general.
 * Lo demás sigue siendo 500 y se registra.
 */
const CASOS: Record<string, { estado: number; error: string; mensaje: string }> = {
  '40P01': { estado: 409, error: 'Conflicto', mensaje: 'Otra operación estaba usando los mismos datos. Vuelve a intentarlo.' },
  '40001': { estado: 409, error: 'Conflicto', mensaje: 'Otra operación estaba usando los mismos datos. Vuelve a intentarlo.' },
  '55P03': { estado: 409, error: 'Conflicto', mensaje: 'Otra operación estaba usando los mismos datos. Vuelve a intentarlo.' },
  NX001: { estado: 400, error: 'Datos no válidos', mensaje: 'Este producto es por pedido: no lleva stock' },
  NX002: { estado: 409, error: 'Conflicto', mensaje: 'La consulta está cerrada: ya no se puede modificar' },
  NX003: { estado: 409, error: 'Conflicto', mensaje: 'La venta está anulada: ya no se puede modificar' },
  NX004: { estado: 400, error: 'Datos no válidos', mensaje: 'El pago supera el saldo de la venta' },
  NX005: { estado: 400, error: 'Datos no válidos', mensaje: 'El total de la venta no coincide con sus líneas' },
  NX006: { estado: 400, error: 'Datos no válidos', mensaje: 'La etapa no está activa' },
  NX007: { estado: 400, error: 'Datos no válidos', mensaje: 'Los movimientos de caja de un pago los registra la venta' },
  NX008: { estado: 409, error: 'Conflicto', mensaje: 'Este movimiento de caja ya no se puede modificar' },
  '23505': { estado: 409, error: 'Conflicto', mensaje: 'Ya existe un registro con esos datos' },
};

@Catch(QueryFailedError)
export class FiltroErroresBase implements ExceptionFilter {
  private readonly registro = new Logger('BaseDatos');

  catch(excepcion: QueryFailedError, host: ArgumentsHost): void {
    const respuesta = host.switchToHttp().getResponse<Response>();
    const { codigo } = errorPostgres(excepcion);
    const caso = codigo ? CASOS[codigo] : undefined;
    if (caso) {
      if (caso.estado === 409 && codigo?.startsWith('40')) this.registro.warn(`Conflicto de concurrencia (${codigo}): ${excepcion.message}`);
      respuesta.status(caso.estado).json({ statusCode: caso.estado, error: caso.error, message: caso.mensaje });
      return;
    }
    this.registro.error(excepcion.message, excepcion.stack);
    respuesta.status(500).json({ statusCode: 500, message: 'Internal server error' });
  }
}
