import { Controller, Get, Injectable, Module, Query } from '@nestjs/common';
import { RequierePermiso } from '../auth/decoradores';
import { ConsultaPaginadaDto, Pagina, paginar, patronContiene } from '../comun/paginacion';
import { BaseDatosService } from '../contexto/base-datos.service';

/** Fila del listado de pacientes (sin datos clínicos). */
export interface PacienteListado {
  id: string;
  tipo: 'propio' | 'externo';
  nro_historia: string | null;
  nombres: string;
  apellidos: string;
  ci: string | null;
  celular: string | null;
  fecha_nacimiento: string | null;
  sucursal_registro: string | null;
  activo: boolean;
  creado_en: string;
}

/**
 * Listado de pacientes. H2: solo lectura, primer uso de la paginación estándar.
 * Registrar, editar, ficha y filtros llegan en H3.
 */
@Injectable()
export class PacientesService {
  constructor(private readonly baseDatos: BaseDatosService) {}

  listar(consulta: ConsultaPaginadaDto): Promise<Pagina<PacienteListado>> {
    const condiciones: string[] = [];
    const parametros: unknown[] = [];
    if (consulta.busqueda) {
      parametros.push(patronContiene(consulta.busqueda));
      condiciones.push(
        `(p.nombres ILIKE $1 OR p.apellidos ILIKE $1 OR (p.nombres || ' ' || p.apellidos) ILIKE $1
          OR (p.apellidos || ' ' || p.nombres) ILIKE $1 OR p.ci ILIKE $1 OR p.celular ILIKE $1)`,
      );
    }
    return paginar<PacienteListado>(this.baseDatos.manager(), consulta, {
      select: `p.id, p.tipo, p.nro_historia, p.nombres, p.apellidos, p.ci, p.celular,
               to_char(p.fecha_nacimiento, 'YYYY-MM-DD') AS fecha_nacimiento,
               s.nombre AS sucursal_registro, p.activo, p.creado_en`,
      desde: `pacientes p LEFT JOIN sucursales s ON s.organizacion_id = p.organizacion_id AND s.id = p.sucursal_registro_id`,
      condiciones,
      parametros,
      columnasOrden: {
        apellidos: 'p.apellidos',
        nombres: 'p.nombres',
        ci: 'p.ci',
        tipo: 'p.tipo',
        creado_en: 'p.creado_en',
      },
      ordenPorDefecto: { columna: 'apellidos', direccion: 'asc' },
      desempate: 'p.nombres, p.id',
    });
  }
}

@Controller('pacientes')
export class PacientesController {
  constructor(private readonly pacientes: PacientesService) {}

  /** GET /api/pacientes?pagina&tamano&busqueda&orden&direccion */
  @Get()
  @RequierePermiso('pacientes.ver')
  listar(@Query() consulta: ConsultaPaginadaDto) {
    return this.pacientes.listar(consulta);
  }
}

@Module({ controllers: [PacientesController], providers: [PacientesService] })
export class PacientesModule {}
