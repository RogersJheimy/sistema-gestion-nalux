import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { Sesion } from '../auth/sesion';
import { zonaHoraria } from '../auth/sucursales';
import { registrarAuditoria } from '../comun/auditoria';
import { errorDeCampo } from '../comun/errores';
import { BaseDatosService } from '../contexto/base-datos.service';
import { hoyEnZona } from '../pacientes/pacientes.service';
import type { RecetaExternaDto } from './clinica.dto';
import { COLUMNAS_REFRACCION } from './consultas.service';

/**
 * Receta externa (H7, P3: la dueña necesita guardar la medida de los pacientes externos).
 * Decisiones de Roger (06/12/2026): exige clinica.registrar (D2) y se admite para cualquier
 * paciente activo (D3). Se guarda como medida con origen "receta_externa"; la fecha de la medida
 * es la de la receta (a mediodía de La Paz), para que "la última medida" la ordene por esa fecha.
 * Una medida no se borra ni se edita: una receta externa mal cargada se ANULA (activo = false).
 * La auditoría no guarda valores clínicos.
 */
@Injectable()
export class MedidasService {
  constructor(private readonly baseDatos: BaseDatosService) {}

  private get m(): EntityManager {
    return this.baseDatos.manager();
  }

  async registrarRecetaExterna(sesion: Sesion, pacienteId: string, datos: RecetaExternaDto): Promise<{ id: string }> {
    const [paciente]: { id: string; activo: boolean }[] = await this.m.query('SELECT id, activo FROM pacientes WHERE id = $1', [pacienteId]);
    if (!paciente) throw new NotFoundException('Paciente no encontrado');
    if (!paciente.activo) throw new ConflictException('El paciente está desactivado: reactívalo para registrar su receta');

    const fecha = datos.fechaReceta;
    if (Number.isNaN(Date.parse(`${fecha}T00:00:00Z`)) || new Date(`${fecha}T00:00:00Z`).toISOString().slice(0, 10) !== fecha) {
      throw errorDeCampo('fechaReceta', 'La fecha de la receta no es válida');
    }
    if (fecha > hoyEnZona()) throw errorDeCampo('fechaReceta', 'La fecha de la receta no puede ser futura');
    if (fecha < '1900-01-01') throw errorDeCampo('fechaReceta', 'La fecha de la receta no es válida');

    const valores = COLUMNAS_REFRACCION.map(([clave]) => {
      const v = datos[clave];
      return v === undefined || v === null || v === '' ? null : Number(String(v).replace(',', '.'));
    });
    if (valores.every((v) => v === null)) throw errorDeCampo('esferaOd', 'Ingresa al menos un valor de la receta');

    const columnas = COLUMNAS_REFRACCION.map(([, col]) => col);
    const [fila]: { id: string }[] = await this.m.query(
      `INSERT INTO medidas (organizacion_id, paciente_id, origen, fecha, fecha_receta, emitida_por, notas, creado_por, ${columnas.join(', ')})
       VALUES ($1, $2, 'receta_externa', ($3::date + time '12:00') AT TIME ZONE $4, $3::date, $5, $6, $7,
               ${columnas.map((_, i) => `$${i + 8}`).join(', ')})
       RETURNING id`,
      [sesion.organizacionId, pacienteId, fecha, zonaHoraria(), datos.emitidaPor ?? null, datos.notas ?? null, sesion.usuarioId, ...valores],
    );
    await registrarAuditoria(this.m, sesion, 'registrar_receta_externa', 'paciente', pacienteId, { medida_id: fila.id, fecha_receta: fecha });
    return { id: fila.id };
  }

  /** Solo se anulan recetas externas: la medida de una consulta cerrada es parte de ella (y no se toca). */
  async anular(sesion: Sesion, id: string): Promise<{ id: string; activo: boolean }> {
    const [medida]: { id: string; origen: string; activo: boolean; paciente_id: string }[] = await this.m.query(
      'SELECT id, origen, activo, paciente_id FROM medidas WHERE id = $1 FOR UPDATE',
      [id],
    );
    if (!medida) throw new NotFoundException('Medida no encontrada');
    if (medida.origen !== 'receta_externa') throw new ConflictException('Solo se puede anular una receta externa: la medida de una consulta no se modifica');
    if (medida.activo) {
      await this.m.query('UPDATE medidas SET activo = false WHERE id = $1', [id]);
      await registrarAuditoria(this.m, sesion, 'anular_medida', 'medida', id, { paciente_id: medida.paciente_id });
    }
    return { id, activo: false };
  }
}
