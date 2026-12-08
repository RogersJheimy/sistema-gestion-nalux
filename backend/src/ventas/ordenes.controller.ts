import { Body, Controller, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { RequierePermiso } from '../auth/decoradores';
import type { PeticionConSesion } from '../auth/sesion';
import { EstadoDto } from '../comun/estado.dto';
import { EtapasOrdenService } from './etapas.service';
import { OrdenesService } from './ordenes.service';
import { CambiarEtapaDto, ConsultaOrdenesDto, DatosLaboratorioDto, EtapaDto, MoverEtapaDto } from './ventas.dto';

const idDe = (que: string) => new ParseUUIDPipe({ exceptionFactory: () => new NotFoundException(`${que} no encontrada`) });

const VER = 'ventas.ver';
const REGISTRAR = 'ventas.registrar';
const ADMINISTRAR = 'ventas.administrar';

/**
 * /api/ordenes · Órdenes de trabajo (H8, parte B). Se crean con la venta (POST /api/ventas).
 * Ver: ventas.ver. Datos del laboratorio y etapa: ventas.registrar.
 */
@Controller()
export class OrdenesController {
  constructor(private readonly ordenes: OrdenesService) {}

  @Get('ordenes')
  @RequierePermiso(VER)
  listar(@Query() consulta: ConsultaOrdenesDto, @Req() peticion: PeticionConSesion) {
    return this.ordenes.listar(peticion.sesion!, consulta);
  }

  /** Etapas (todas, con "activo") para el filtro y para "Cambiar etapa". */
  @Get('ordenes/opciones')
  @RequierePermiso(VER)
  opciones() {
    return this.ordenes.opciones();
  }

  @Get('ordenes/:id')
  @RequierePermiso(VER)
  ficha(@Param('id', idDe('Orden')) id: string, @Req() peticion: PeticionConSesion) {
    return this.ordenes.ficha(peticion.sesion!, id);
  }

  /** Datos del laboratorio (la graduación no se edita). Se envían todos: lo que no viene queda vacío. */
  @Patch('ordenes/:id')
  @RequierePermiso(REGISTRAR)
  editar(@Param('id', idDe('Orden')) id: string, @Body() datos: DatosLaboratorioDto, @Req() peticion: PeticionConSesion) {
    return this.ordenes.editar(peticion.sesion!, id, datos);
  }

  @Post('ordenes/:id/etapas')
  @RequierePermiso(REGISTRAR)
  cambiarEtapa(@Param('id', idDe('Orden')) id: string, @Body() datos: CambiarEtapaDto, @Req() peticion: PeticionConSesion) {
    return this.ordenes.cambiarEtapa(peticion.sesion!, id, datos);
  }

  /** GET /api/pacientes/:id/ordenes-pagos: pestaña "Órdenes y pagos" de la ficha del paciente (P3). */
  @Get('pacientes/:id/ordenes-pagos')
  @RequierePermiso(VER, 'pacientes.ver')
  delPaciente(
    @Param('id', new ParseUUIDPipe({ exceptionFactory: () => new NotFoundException('Paciente no encontrado') })) id: string,
    @Req() peticion: PeticionConSesion,
  ) {
    return this.ordenes.delPaciente(peticion.sesion!, id);
  }
}

/** /api/etapas-orden · Catálogo editable de etapas (ventas.administrar). */
@Controller('etapas-orden')
export class EtapasOrdenController {
  constructor(private readonly etapas: EtapasOrdenService) {}

  @Get()
  @RequierePermiso(ADMINISTRAR)
  listar() {
    return this.etapas.listar();
  }

  @Post()
  @RequierePermiso(ADMINISTRAR)
  crear(@Body() datos: EtapaDto, @Req() peticion: PeticionConSesion) {
    return this.etapas.crear(peticion.sesion!, datos);
  }

  @Patch(':id')
  @RequierePermiso(ADMINISTRAR)
  editar(@Param('id', idDe('Etapa')) id: string, @Body() datos: EtapaDto, @Req() peticion: PeticionConSesion) {
    return this.etapas.editar(peticion.sesion!, id, datos);
  }

  @Patch(':id/estado')
  @RequierePermiso(ADMINISTRAR)
  estado(@Param('id', idDe('Etapa')) id: string, @Body() cuerpo: EstadoDto, @Req() peticion: PeticionConSesion) {
    return this.etapas.estado(peticion.sesion!, id, cuerpo.activo);
  }

  @Patch(':id/posicion')
  @RequierePermiso(ADMINISTRAR)
  mover(@Param('id', idDe('Etapa')) id: string, @Body() cuerpo: MoverEtapaDto, @Req() peticion: PeticionConSesion) {
    return this.etapas.mover(peticion.sesion!, id, cuerpo.direccion);
  }
}
