import { Body, Controller, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query, Req, StreamableFile } from '@nestjs/common';
import { RequiereAlgunPermiso, RequierePermiso, RequiereSucursal } from '../auth/decoradores';
import type { PeticionConSesion } from '../auth/sesion';
import {
  ConsultaPacientesDto,
  EstadoPacienteDto,
  ExportarPacientesDto,
  PacienteDto,
  PosiblesDuplicadosDto,
} from './pacientes.dto';
import { PacientesService } from './pacientes.service';

/** Un id que no es uuid se trata como "no existe" (404), igual que uno de otra óptica. */
const IdPaciente = new ParseUUIDPipe({ exceptionFactory: () => new NotFoundException('Paciente no encontrado') });

/**
 * /api/pacientes · Datos personales de los pacientes (sin datos clínicos).
 * La organización sale de la sesión; la sucursal de registro, de la sucursal activa validada.
 */
@Controller('pacientes')
export class PacientesController {
  constructor(private readonly pacientes: PacientesService) {}

  /** GET /api/pacientes?pagina&tamano&busqueda&orden&direccion&tipo&sucursalId&estado */
  @Get()
  @RequierePermiso('pacientes.ver')
  listar(@Query() consulta: ConsultaPacientesDto) {
    return this.pacientes.listar(consulta);
  }

  /** GET /api/pacientes/filtros → opciones del filtro "Registrado en". */
  @Get('filtros')
  @RequierePermiso('pacientes.ver')
  filtros() {
    return this.pacientes.opcionesFiltro();
  }

  /** GET /api/pacientes/posibles-duplicados?ci&nombres&apellidos&fechaNacimiento&excluirId */
  @Get('posibles-duplicados')
  @RequiereAlgunPermiso('pacientes.crear', 'pacientes.editar')
  posiblesDuplicados(@Query() consulta: PosiblesDuplicadosDto) {
    return this.pacientes.posiblesDuplicados(consulta);
  }

  /** GET /api/pacientes/exportar?formato=xlsx|pdf&…filtros del listado → archivo. Queda en auditoría. */
  @Get('exportar')
  @RequierePermiso('pacientes.ver')
  async exportar(@Query() consulta: ExportarPacientesDto, @Req() peticion: PeticionConSesion) {
    const archivo = await this.pacientes.exportar(peticion.sesion!, consulta);
    return new StreamableFile(archivo.contenido, {
      type: archivo.tipo,
      disposition: `attachment; filename="${archivo.nombre}"`,
      length: archivo.contenido.length,
    });
  }

  /** GET /api/pacientes/:id → ficha con edad, sucursal de registro y quién lo registró. */
  @Get(':id')
  @RequierePermiso('pacientes.ver')
  ficha(@Param('id', IdPaciente) id: string) {
    return this.pacientes.ficha(id);
  }

  /** POST /api/pacientes → 201 con la ficha. Exige sucursal activa (será la sucursal de registro). */
  @Post()
  @RequierePermiso('pacientes.crear')
  @RequiereSucursal()
  crear(@Body() datos: PacienteDto, @Req() peticion: PeticionConSesion) {
    return this.pacientes.crear(peticion.sesion!, datos);
  }

  /** PATCH /api/pacientes/:id → se envían todos los datos editables; se audita solo lo que cambió. */
  @Patch(':id')
  @RequierePermiso('pacientes.editar')
  editar(@Param('id', IdPaciente) id: string, @Body() datos: PacienteDto, @Req() peticion: PeticionConSesion) {
    return this.pacientes.editar(peticion.sesion!, id, datos);
  }

  /** PATCH /api/pacientes/:id/estado { activo } → desactivar o reactivar (nunca se borra). */
  @Patch(':id/estado')
  @RequierePermiso('pacientes.editar')
  estado(@Param('id', IdPaciente) id: string, @Body() cuerpo: EstadoPacienteDto, @Req() peticion: PeticionConSesion) {
    return this.pacientes.cambiarEstado(peticion.sesion!, id, cuerpo.activo);
  }
}
