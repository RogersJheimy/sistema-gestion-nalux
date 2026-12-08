import { Injectable, NotFoundException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { configuracionCotizador, type ConfiguracionCotizador, type ReglaTotal } from '../administracion/organizacion.service';
import type { Sesion } from '../auth/sesion';
import { registrarAuditoria } from '../comun/auditoria';
import { errorDeCampo } from '../comun/errores';
import { BaseDatosService } from '../contexto/base-datos.service';
import type { CotizarDto, OjoCotizacionDto } from './cotizador.dto';
import { numero, rango, VIGENTE_HOY } from './materiales.service';

export interface OjoCotizado {
  esfera: number;
  cilindro: number;
  eje: number | null;
  /** null = no hay tarifa vigente para esta medida. */
  precio: number | null;
  tarifa: { id: string; esfera: string; cilindro: string } | null;
  mensaje: string | null;
}

export interface Cotizacion {
  material: { id: string; codigo: string; nombre: string; tipo_lente: string | null; tratamiento: string | null };
  od: OjoCotizado | null;
  oi: OjoCotizado | null;
  /** Solo con una regla del total activada en la óptica y todos los ojos cotizados con tarifa. */
  total: number | null;
  reglaTotal: ReglaTotal | null;
  avisoTotal: string | null;
}

/** Última medida del paciente: SOLO números, fecha y origen (D1: sin motivo, diagnóstico ni consulta). */
export interface MedidaParaCotizar {
  id: string;
  origen: 'consulta' | 'receta_externa';
  fecha: string;
  esfera_od: number | null;
  cilindro_od: number | null;
  eje_od: number | null;
  esfera_oi: number | null;
  cilindro_oi: number | null;
  eje_oi: number | null;
  add_od: number | null;
  add_oi: number | null;
  dip_od: number | null;
  dip_oi: number | null;
  dip_total: number | null;
}

export const AVISO_SIN_REGLA =
  'El total está pendiente de configurar: la regla para combinar los dos ojos aún no está definida. Se muestra el precio de cada ojo.';

/**
 * Cotización rápida (H7). Solo calcula: no guarda la cotización (Q10) ni toca el inventario (Q9).
 *
 * Reglas aprobadas por Roger (06/12/2026), pendientes de validar con la dueña:
 * - Esfera o cilindro vacíos se buscan como 0.00 (esférico puro; "solo cilindro y eje", Q4).
 * - El eje no cambia el precio (se recibe y se devuelve, sin usarlo).
 * - Rangos cerrados: el valor puede ser igual a "desde" o a "hasta".
 * - El TOTAL solo existe si la óptica activó una regla (hoy, "suma de ambos ojos"). Sin regla,
 *   solo precios por ojo y el aviso.
 */
@Injectable()
export class CotizadorService {
  constructor(private readonly baseDatos: BaseDatosService) {}

  private get m(): EntityManager {
    return this.baseDatos.manager();
  }

  async configuracion(): Promise<ConfiguracionCotizador & { avisoTotal: string | null }> {
    const [fila]: { configuracion: Record<string, unknown> }[] = await this.m.query(
      'SELECT configuracion FROM organizaciones WHERE id = app_organizacion_actual()',
    );
    const c = configuracionCotizador(fila?.configuracion);
    return { ...c, avisoTotal: c.reglaTotal ? null : AVISO_SIN_REGLA };
  }

  async cotizar(datos: CotizarDto): Promise<Cotizacion> {
    const [material] = await this.m.query(
      `SELECT mc.id, mc.codigo, mc.nombre, tl.nombre AS tipo_lente, tr.nombre AS tratamiento, mc.activo
         FROM materiales_cristal mc
         LEFT JOIN clasificaciones_cristal tl ON tl.id = mc.tipo_lente_id
         LEFT JOIN clasificaciones_cristal tr ON tr.id = mc.tratamiento_id
        WHERE mc.id = $1`,
      [datos.materialId],
    );
    if (!material) throw errorDeCampo('materialId', 'El material no existe');
    if (!material.activo) throw errorDeCampo('materialId', `El material ${material.codigo} está desactivado`);
    const od = await this.ojo(material.id, datos.od);
    const oi = await this.ojo(material.id, datos.oi);
    if (!od && !oi) throw errorDeCampo('od', 'Ingresa la medida de al menos un ojo');

    const { reglaTotal } = await this.configuracion();
    let total: number | null = null;
    let avisoTotal: string | null = null;
    if (!reglaTotal) avisoTotal = AVISO_SIN_REGLA;
    else if (reglaTotal === 'suma_ojos') {
      const ojos = [od, oi].filter((o): o is OjoCotizado => o !== null);
      if (ojos.every((o) => o.precio !== null)) total = Math.round(ojos.reduce((s, o) => s + o.precio!, 0) * 100) / 100;
      else avisoTotal = 'No se calcula el total: falta la tarifa de algún ojo.';
    }
    const { activo: _, ...datosMaterial } = material;
    return { material: datosMaterial, od, oi, total, reglaTotal, avisoTotal };
  }

  private async ojo(materialId: string, ojo: OjoCotizacionDto | undefined): Promise<OjoCotizado | null> {
    if (!ojo || (!ojo.esfera && !ojo.cilindro && !ojo.eje)) return null;
    const esfera = ojo.esfera ? numero(ojo.esfera) : 0;
    const cilindro = ojo.cilindro ? numero(ojo.cilindro) : 0;
    const eje = ojo.eje ? Number(ojo.eje) : null;
    const [t]: { id: string; precio: number; esfera_desde: number; esfera_hasta: number; cilindro_desde: number; cilindro_hasta: number }[] =
      await this.m.query(
        `SELECT t.id, t.precio::float8 AS precio, t.esfera_desde::float8 AS esfera_desde, t.esfera_hasta::float8 AS esfera_hasta,
                t.cilindro_desde::float8 AS cilindro_desde, t.cilindro_hasta::float8 AS cilindro_hasta
           FROM tarifas_cristal t
          WHERE t.material_id = $1 AND ${VIGENTE_HOY('t')}
            AND $2::numeric BETWEEN t.esfera_desde AND t.esfera_hasta
            AND $3::numeric BETWEEN t.cilindro_desde AND t.cilindro_hasta
          LIMIT 1`,
        [materialId, esfera, cilindro],
      );
    if (!t) {
      return {
        esfera,
        cilindro,
        eje,
        precio: null,
        tarifa: null,
        mensaje: 'No hay tarifa vigente de este material para esta medida. Revisa la medida o completa la tabla de precios.',
      };
    }
    return {
      esfera,
      cilindro,
      eje,
      precio: t.precio,
      tarifa: { id: t.id, esfera: rango(t.esfera_desde, t.esfera_hasta), cilindro: rango(t.cilindro_desde, t.cilindro_hasta) },
      mensaje: null,
    };
  }

  /**
   * "Usar medida del paciente" (D1): la última medida ACTIVA, sea de consulta o de receta externa.
   * Exige cotizador.usar + pacientes.ver (no clinica.ver): solo los números, y queda auditado.
   */
  async medidaPaciente(sesion: Sesion, pacienteId: string): Promise<{ medida: MedidaParaCotizar | null }> {
    const [paciente] = await this.m.query('SELECT id FROM pacientes WHERE id = $1', [pacienteId]);
    if (!paciente) throw new NotFoundException('Paciente no encontrado');
    const [medida]: MedidaParaCotizar[] = await this.m.query(
      `SELECT id, origen, fecha,
              esfera_od::float8 AS esfera_od, cilindro_od::float8 AS cilindro_od, eje_od,
              esfera_oi::float8 AS esfera_oi, cilindro_oi::float8 AS cilindro_oi, eje_oi,
              add_od::float8 AS add_od, add_oi::float8 AS add_oi,
              dip_od::float8 AS dip_od, dip_oi::float8 AS dip_oi, dip_total::float8 AS dip_total
         FROM medidas WHERE paciente_id = $1 AND activo
        ORDER BY fecha DESC, creado_en DESC, id LIMIT 1`,
      [pacienteId],
    );
    await registrarAuditoria(this.m, sesion, 'usar_medida', 'paciente', pacienteId, { medida_id: medida?.id ?? null });
    return { medida: medida ?? null };
  }
}
