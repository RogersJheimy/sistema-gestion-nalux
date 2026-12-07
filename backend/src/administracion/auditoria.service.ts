import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { zonaHoraria } from '../auth/sucursales';
import { errorDeCampo } from '../comun/errores';
import { Pagina, paginar } from '../comun/paginacion';
import { BaseDatosService } from '../contexto/base-datos.service';
import { ConsultaAuditoriaDto } from './administracion.dto';
import { fechaReal } from './sucursales.service';

export interface RegistroAuditoria {
  id: string;
  creado_en: string;
  usuario_id: string | null;
  usuario: string | null;
  accion: string;
  entidad: string;
  entidad_id: string | null;
  /** Nombre legible del registro afectado (paciente, usuario, sucursal, plantilla u óptica), si existe. */
  entidad_nombre: string | null;
  detalle: Record<string, unknown>;
}

const DESDE = `auditoria a
  LEFT JOIN usuarios u  ON u.organizacion_id = a.organizacion_id AND u.id = a.usuario_id
  LEFT JOIN usuarios eu ON a.entidad = 'usuario' AND eu.organizacion_id = a.organizacion_id AND eu.id = a.entidad_id
  LEFT JOIN pacientes ep ON a.entidad = 'paciente' AND ep.organizacion_id = a.organizacion_id AND ep.id = a.entidad_id
  LEFT JOIN sucursales es ON a.entidad = 'sucursal' AND es.organizacion_id = a.organizacion_id AND es.id = a.entidad_id
  LEFT JOIN roles_plantilla er ON a.entidad = 'rol_plantilla' AND er.organizacion_id = a.organizacion_id AND er.id = a.entidad_id
  LEFT JOIN organizaciones eo ON a.entidad = 'organizacion' AND eo.id = a.entidad_id`;

const SELECT = `a.id::text AS id, a.creado_en, a.usuario_id, u.nombre_completo AS usuario, a.accion, a.entidad, a.entidad_id,
  coalesce(eu.nombre_completo, ep.apellidos || ', ' || ep.nombres, es.nombre, er.nombre, eo.nombre) AS entidad_nombre,
  a.detalle`;

/**
 * Visor de auditoría (permiso auditoria.ver, decisión D2): quién hizo qué y cuándo.
 * Solo lectura: nalux_app solo tiene SELECT e INSERT sobre auditoria. RLS deja solo la óptica de la sesión.
 * Las fechas desde/hasta son días en la zona horaria de la óptica (hasta incluido).
 */
@Injectable()
export class AuditoriaService {
  constructor(private readonly baseDatos: BaseDatosService) {}

  private get m(): EntityManager {
    return this.baseDatos.manager();
  }

  listar(consulta: ConsultaAuditoriaDto): Promise<Pagina<RegistroAuditoria>> {
    if (consulta.desde && !fechaReal(consulta.desde)) throw errorDeCampo('desde', 'La fecha "desde" no es válida');
    if (consulta.hasta && !fechaReal(consulta.hasta)) throw errorDeCampo('hasta', 'La fecha "hasta" no es válida');
    if (consulta.desde && consulta.hasta && consulta.hasta < consulta.desde) {
      throw errorDeCampo('hasta', 'La fecha "hasta" no puede ser anterior a "desde"');
    }
    const parametros: unknown[] = [];
    const condiciones: string[] = [];
    const agregar = (condicion: (n: number) => string, valor: unknown) => {
      parametros.push(valor);
      condiciones.push(condicion(parametros.length));
    };
    if (consulta.usuarioId) agregar((n) => `a.usuario_id = $${n}`, consulta.usuarioId);
    if (consulta.entidad) agregar((n) => `a.entidad = $${n}`, consulta.entidad);
    if (consulta.accion) agregar((n) => `a.accion = $${n}`, consulta.accion);
    if (consulta.entidadId) agregar((n) => `a.entidad_id = $${n}`, consulta.entidadId);
    if (consulta.desde || consulta.hasta) {
      parametros.push(zonaHoraria());
      const zona = parametros.length;
      if (consulta.desde) agregar((n) => `a.creado_en >= ($${n}::date)::timestamp AT TIME ZONE $${zona}`, consulta.desde);
      if (consulta.hasta) agregar((n) => `a.creado_en < ($${n}::date + 1)::timestamp AT TIME ZONE $${zona}`, consulta.hasta);
    }
    return paginar<RegistroAuditoria>(this.m, consulta, {
      select: SELECT,
      desde: DESDE,
      condiciones,
      parametros,
      columnasOrden: { creado_en: 'a.creado_en' },
      ordenPorDefecto: { columna: 'creado_en', direccion: 'desc' },
      desempate: 'a.id DESC',
    });
  }

  /** Opciones de los filtros: usuarios de la óptica (también inactivos), entidades y acciones registradas. */
  async filtros() {
    // En serie: comparten la transacción (y la conexión) de la petición.
    const usuarios = await this.m.query(`SELECT id, nombre_completo, activo FROM usuarios ORDER BY nombre_completo`);
    const entidades = await this.m.query(`SELECT DISTINCT entidad FROM auditoria ORDER BY 1`);
    const acciones = await this.m.query(`SELECT DISTINCT accion FROM auditoria ORDER BY 1`);
    return {
      usuarios: usuarios as { id: string; nombre_completo: string; activo: boolean }[],
      entidades: (entidades as { entidad: string }[]).map((e) => e.entidad),
      acciones: (acciones as { accion: string }[]).map((a) => a.accion),
    };
  }
}
