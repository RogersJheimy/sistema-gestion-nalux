import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  StreamableFile,
  UploadedFile,
  UseFilters,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { RequiereAlgunPermiso, RequierePermiso, RequiereSucursal } from '../auth/decoradores';
import type { PeticionConSesion } from '../auth/sesion';
import { filtroArchivoGrande } from '../comun/archivos';
import { ConsultaConEstadoDto, EstadoDto } from '../comun/estado.dto';
import { AnularEgresoDto, ConsultaCajaDto, EgresoDto, ExportarCajaDto, TipoEgresoDto } from './caja.dto';
import { CajaService, COMPROBANTE_MAX_BYTES } from './caja.service';
import { TiposEgresoService } from './tipos-egreso.service';

const idDe = (que: string) => new ParseUUIDPipe({ exceptionFactory: () => new NotFoundException(`${que} no encontrado`) });

const VER_PROPIA = 'caja.ver_propia';
const VER_SUCURSAL = 'caja.ver_sucursal';
const REGISTRAR_EGRESO = 'caja.registrar_egreso';

/**
 * /api/caja · Movimientos de caja (H9). "Mi caja" (alcance=propia, caja.ver_propia) y "Caja de la
 * sucursal" (alcance=sucursal, caja.ver_sucursal). Los ingresos de los pagos los crea la base.
 */
@Controller('caja')
export class CajaController {
  constructor(private readonly caja: CajaService) {}

  @Get('movimientos')
  @RequiereAlgunPermiso(VER_PROPIA, VER_SUCURSAL)
  listar(@Query() consulta: ConsultaCajaDto, @Req() peticion: PeticionConSesion) {
    return this.caja.listar(peticion.sesion!, consulta);
  }

  /** Totales con los mismos filtros: general, por medio, por usuario y por sucursal (K4). */
  @Get('resumen')
  @RequiereAlgunPermiso(VER_PROPIA, VER_SUCURSAL)
  resumen(@Query() consulta: ConsultaCajaDto, @Req() peticion: PeticionConSesion) {
    return this.caja.resumen(peticion.sesion!, consulta);
  }

  @Get('opciones')
  @RequiereAlgunPermiso(VER_PROPIA, VER_SUCURSAL, REGISTRAR_EGRESO)
  opciones(@Req() peticion: PeticionConSesion) {
    return this.caja.opciones(peticion.sesion!);
  }

  /** GET /api/caja/exportar?formato=xlsx|pdf&…filtros → archivo (auditado). */
  @Get('exportar')
  @RequiereAlgunPermiso(VER_PROPIA, VER_SUCURSAL)
  async exportar(@Query() consulta: ExportarCajaDto, @Req() peticion: PeticionConSesion) {
    const archivo = await this.caja.exportar(peticion.sesion!, consulta);
    return new StreamableFile(archivo.contenido, {
      type: archivo.tipo,
      disposition: `attachment; filename="${archivo.nombre}"`,
      length: archivo.contenido.length,
    });
  }

  /** Egreso manual en la sucursal activa (multipart; archivo opcional "comprobante"). */
  @Post('egresos')
  @RequierePermiso(REGISTRAR_EGRESO)
  @RequiereSucursal()
  @UseFilters(filtroArchivoGrande(`El comprobante no puede pasar de ${COMPROBANTE_MAX_BYTES / 1024 / 1024} MB`, 'comprobante'))
  @UseInterceptors(FileInterceptor('comprobante', { limits: { fileSize: COMPROBANTE_MAX_BYTES, files: 1, fields: 6 } }))
  registrarEgreso(
    @Body() datos: EgresoDto,
    @UploadedFile() archivo: { buffer: Buffer; originalname?: string } | undefined,
    @Req() peticion: PeticionConSesion,
  ) {
    return this.caja.registrarEgreso(peticion.sesion!, datos, archivo);
  }

  @Post('movimientos/:id/anular')
  @RequierePermiso(REGISTRAR_EGRESO)
  anular(@Param('id', idDe('Movimiento de caja')) id: string, @Body() datos: AnularEgresoDto, @Req() peticion: PeticionConSesion) {
    return this.caja.anularEgreso(peticion.sesion!, id, datos);
  }

  @Get('movimientos/:id/comprobante')
  @RequiereAlgunPermiso(VER_PROPIA, VER_SUCURSAL, REGISTRAR_EGRESO)
  async comprobante(@Param('id', idDe('Movimiento de caja')) id: string, @Req() peticion: PeticionConSesion) {
    const { contenido, tipo, nombre } = await this.caja.comprobante(peticion.sesion!, id);
    return new StreamableFile(contenido, { type: tipo, disposition: `inline; filename="${nombre}"`, length: contenido.length });
  }
}

/** /api/tipos-egreso · Catálogo editable de tipos de egreso (caja.administrar). */
@Controller('tipos-egreso')
export class TiposEgresoController {
  constructor(private readonly tipos: TiposEgresoService) {}

  @Get()
  @RequierePermiso('caja.administrar')
  listar(@Query() consulta: ConsultaConEstadoDto) {
    return this.tipos.listar(consulta);
  }

  @Post()
  @RequierePermiso('caja.administrar')
  crear(@Body() datos: TipoEgresoDto, @Req() peticion: PeticionConSesion) {
    return this.tipos.crear(peticion.sesion!, datos);
  }

  @Patch(':id')
  @RequierePermiso('caja.administrar')
  editar(@Param('id', idDe('Tipo de egreso')) id: string, @Body() datos: TipoEgresoDto, @Req() peticion: PeticionConSesion) {
    return this.tipos.editar(peticion.sesion!, id, datos);
  }

  @Patch(':id/estado')
  @RequierePermiso('caja.administrar')
  estado(@Param('id', idDe('Tipo de egreso')) id: string, @Body() cuerpo: EstadoDto, @Req() peticion: PeticionConSesion) {
    return this.tipos.estado(peticion.sesion!, id, cuerpo.activo);
  }
}
