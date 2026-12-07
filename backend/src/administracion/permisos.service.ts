import { Injectable } from '@nestjs/common';
import { errorDeCampo } from '../comun/errores';
import { BaseDatosService } from '../contexto/base-datos.service';

/** Orden de los módulos en las casillas (el mismo del menú). Un módulo nuevo sin orden va al final. */
const ORDEN_MODULOS = [
  'Pacientes',
  'Consulta clínica',
  'Cotizador',
  'Inventario',
  'Ventas y órdenes',
  'Caja',
  'Reportes',
  'Web y catálogo',
  'Administración',
];

export interface GrupoPermisos {
  modulo: string;
  permisos: { codigo: string; descripcion: string }[];
}

/** Catálogo fijo de permisos (tabla permisos, cargada por migración; igual para todas las ópticas). */
@Injectable()
export class PermisosService {
  constructor(private readonly baseDatos: BaseDatosService) {}

  async catalogo(): Promise<GrupoPermisos[]> {
    const filas: { codigo: string; modulo: string; descripcion: string }[] = await this.baseDatos
      .manager()
      .query('SELECT codigo, modulo, descripcion FROM permisos ORDER BY codigo');
    const grupos = new Map<string, GrupoPermisos>();
    for (const f of filas) {
      if (!grupos.has(f.modulo)) grupos.set(f.modulo, { modulo: f.modulo, permisos: [] });
      grupos.get(f.modulo)!.permisos.push({ codigo: f.codigo, descripcion: f.descripcion });
    }
    const posicion = (m: string) => (ORDEN_MODULOS.includes(m) ? ORDEN_MODULOS.indexOf(m) : ORDEN_MODULOS.length);
    return [...grupos.values()].sort((a, b) => posicion(a.modulo) - posicion(b.modulo) || a.modulo.localeCompare(b.modulo));
  }

  /**
   * Todos los códigos deben existir en el catálogo. Si alguno no existe → 400 con la lista.
   * (La FK a permisos también lo impide, pero así el mensaje es claro y la transacción no se aborta.)
   */
  async validarCodigos(codigos: string[]): Promise<void> {
    if (codigos.length === 0) return;
    const existentes: { codigo: string }[] = await this.baseDatos
      .manager()
      .query('SELECT codigo FROM permisos WHERE codigo = ANY($1::text[])', [codigos]);
    const validos = new Set(existentes.map((e) => e.codigo));
    const invalidos = codigos.filter((c) => !validos.has(c));
    if (invalidos.length) {
      throw errorDeCampo('permisos', `Estos permisos no existen: ${invalidos.slice(0, 10).join(', ')}`);
    }
  }
}
