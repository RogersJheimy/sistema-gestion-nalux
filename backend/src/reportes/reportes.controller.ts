import { Controller, Get, NotFoundException, Param, ParseEnumPipe, Query, Req, StreamableFile } from '@nestjs/common';
import { RequierePermiso } from '../auth/decoradores';
import type { PeticionConSesion } from '../auth/sesion';
import { ConsultaReporteDto, ExportarReporteDto, REPORTES, type NombreReporte } from './reportes.dto';
import { ReportesService } from './reportes.service';

const VER = 'reportes.ver';

/** /api/inicio · Tarjetas del inicio (R5): sucursal activa; cada tarjeta exige su propio permiso. */
@Controller('inicio')
export class InicioController {
  constructor(private readonly reportes: ReportesService) {}

  @Get()
  inicio(@Req() peticion: PeticionConSesion) {
    return this.reportes.inicio(peticion.sesion!);
  }
}

/** /api/reportes · Reportes (H10) con filtros combinables (R1). Sin comisiones (regla pendiente). */
@Controller('reportes')
@RequierePermiso(VER)
export class ReportesController {
  constructor(private readonly reportes: ReportesService) {}

  @Get('opciones')
  opciones(@Req() peticion: PeticionConSesion) {
    return this.reportes.opciones(peticion.sesion!);
  }

  @Get('ventas')
  ventas(@Query() consulta: ConsultaReporteDto, @Req() peticion: PeticionConSesion) {
    return this.reportes.ventas(peticion.sesion!, consulta);
  }

  @Get('usuarios')
  usuarios(@Query() consulta: ConsultaReporteDto, @Req() peticion: PeticionConSesion) {
    return this.reportes.usuarios(peticion.sesion!, consulta);
  }

  @Get('productos')
  productos(@Query() consulta: ConsultaReporteDto, @Req() peticion: PeticionConSesion) {
    return this.reportes.productos(peticion.sesion!, consulta);
  }

  @Get('pacientes')
  pacientes(@Query() consulta: ConsultaReporteDto, @Req() peticion: PeticionConSesion) {
    return this.reportes.pacientes(peticion.sesion!, consulta);
  }

  /** Además de reportes.ver, exige inventario.ver_costos (lo comprueba el servicio). */
  @Get('stock-valorizado')
  stockValorizado(@Query() consulta: ConsultaReporteDto, @Req() peticion: PeticionConSesion) {
    return this.reportes.stockValorizado(peticion.sesion!, consulta);
  }

  /** GET /api/reportes/:reporte/exportar?formato=xlsx|pdf&…filtros → archivo (auditado). */
  @Get(':reporte/exportar')
  async exportar(
    @Param('reporte', new ParseEnumPipe(Object.fromEntries(REPORTES.map((r) => [r, r])), { exceptionFactory: () => new NotFoundException('Reporte no encontrado') }))
    reporte: NombreReporte,
    @Query() consulta: ExportarReporteDto,
    @Req() peticion: PeticionConSesion,
  ) {
    const archivo = await this.reportes.exportar(peticion.sesion!, reporte, consulta);
    return new StreamableFile(archivo.contenido, {
      type: archivo.tipo,
      disposition: `attachment; filename="${archivo.nombre}"`,
      length: archivo.contenido.length,
    });
  }
}
