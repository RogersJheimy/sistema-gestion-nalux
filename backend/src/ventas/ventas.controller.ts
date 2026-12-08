import { Body, Controller, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { RequierePermiso, RequiereSucursal } from '../auth/decoradores';
import type { PeticionConSesion } from '../auth/sesion';
import { ConsultaConEstadoDto, EstadoDto } from '../comun/estado.dto';
import { MediosPagoService } from './medios-pago.service';
import { AnularVentaDto, ConsultaProductosVentaDto, ConsultaVentasDto, MedioPagoDto, PagoDto, VentaDto } from './ventas.dto';
import { VentasService } from './ventas.service';

/** Un id que no es uuid se trata como "no existe" (404), igual que uno de otra óptica. */
const idDe = (que: string) => new ParseUUIDPipe({ exceptionFactory: () => new NotFoundException(`${que} no encontrado`) });

const VER = 'ventas.ver';
const REGISTRAR = 'ventas.registrar';
const ANULAR = 'ventas.anular';
const ADMINISTRAR = 'ventas.administrar';

/**
 * /api/ventas · Ventas, anticipos, saldos y anulación (H8, parte A).
 * Ver: ventas.ver. Vender y cobrar: ventas.registrar (en la sucursal activa). Anular: ventas.anular.
 */
@Controller('ventas')
export class VentasController {
  constructor(private readonly ventas: VentasService) {}

  @Get()
  @RequierePermiso(VER)
  listar(@Query() consulta: ConsultaVentasDto, @Req() peticion: PeticionConSesion) {
    return this.ventas.listar(peticion.sesion!, consulta);
  }

  /** Medios de pago activos para registrar una venta o un pago. */
  @Get('opciones')
  @RequierePermiso(REGISTRAR)
  opciones() {
    return this.ventas.opciones();
  }

  /** Buscador de productos de la pantalla de venta (precio y stock de la sucursal activa, sin costos). */
  @Get('productos')
  @RequierePermiso(REGISTRAR)
  @RequiereSucursal()
  productos(@Query() consulta: ConsultaProductosVentaDto, @Req() peticion: PeticionConSesion) {
    return this.ventas.productos(peticion.sesion!, consulta.busqueda);
  }

  @Get(':id')
  @RequierePermiso(VER)
  ficha(@Param('id', idDe('Venta')) id: string, @Req() peticion: PeticionConSesion) {
    return this.ventas.ficha(peticion.sesion!, id);
  }

  @Post()
  @RequierePermiso(REGISTRAR)
  @RequiereSucursal()
  crear(@Body() datos: VentaDto, @Req() peticion: PeticionConSesion) {
    return this.ventas.crear(peticion.sesion!, datos);
  }

  @Post(':id/pagos')
  @RequierePermiso(REGISTRAR)
  @RequiereSucursal()
  pagar(@Param('id', idDe('Venta')) id: string, @Body() datos: PagoDto, @Req() peticion: PeticionConSesion) {
    return this.ventas.pagar(peticion.sesion!, id, datos);
  }

  @Post(':id/anular')
  @RequierePermiso(ANULAR)
  anular(@Param('id', idDe('Venta')) id: string, @Body() datos: AnularVentaDto, @Req() peticion: PeticionConSesion) {
    return this.ventas.anular(peticion.sesion!, id, datos);
  }
}

/** /api/medios-pago · Catálogo editable de medios de pago (ventas.administrar). */
@Controller('medios-pago')
export class MediosPagoController {
  constructor(private readonly medios: MediosPagoService) {}

  @Get()
  @RequierePermiso(ADMINISTRAR)
  listar(@Query() consulta: ConsultaConEstadoDto) {
    return this.medios.listar(consulta);
  }

  @Post()
  @RequierePermiso(ADMINISTRAR)
  crear(@Body() datos: MedioPagoDto, @Req() peticion: PeticionConSesion) {
    return this.medios.crear(peticion.sesion!, datos);
  }

  @Patch(':id')
  @RequierePermiso(ADMINISTRAR)
  editar(@Param('id', idDe('Medio de pago')) id: string, @Body() datos: MedioPagoDto, @Req() peticion: PeticionConSesion) {
    return this.medios.editar(peticion.sesion!, id, datos);
  }

  @Patch(':id/estado')
  @RequierePermiso(ADMINISTRAR)
  estado(@Param('id', idDe('Medio de pago')) id: string, @Body() cuerpo: EstadoDto, @Req() peticion: PeticionConSesion) {
    return this.medios.estado(peticion.sesion!, id, cuerpo.activo);
  }
}
