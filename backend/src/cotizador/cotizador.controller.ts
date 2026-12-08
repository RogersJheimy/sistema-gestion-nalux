import {
  ArgumentsHost,
  Body,
  Catch,
  Controller,
  ExceptionFilter,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  PayloadTooLargeException,
  Post,
  Query,
  Req,
  StreamableFile,
  UploadedFile,
  UseFilters,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { RequiereAlgunPermiso, RequierePermiso } from '../auth/decoradores';
import type { PeticionConSesion } from '../auth/sesion';
import { EstadoDto } from '../comun/estado.dto';
import { tienePermiso } from '../comun/permisos';
import { CARGA_COTIZADOR_MAX_BYTES, CargaCotizadorService } from './carga.service';
import {
  CargaCotizadorDto,
  ClasificacionDto,
  ConsultaClasificacionesDto,
  ConsultaMaterialesDto,
  CotizarDto,
  MaterialDto,
  NombreClasificacionDto,
  TarifaDto,
} from './cotizador.dto';
import { CotizadorService } from './cotizador.service';
import { MaterialesService } from './materiales.service';

/** Un id que no es uuid se trata como "no existe" (404), igual que uno de otra óptica. */
const idDe = (que: string) => new ParseUUIDPipe({ exceptionFactory: () => new NotFoundException(`${que} no encontrado`) });

const USAR = 'cotizador.usar';
const ADMINISTRAR = 'cotizador.administrar_tarifas';

/** Multer rechaza un archivo demasiado grande con un 413 en inglés: se responde en español. */
@Catch(PayloadTooLargeException)
class ArchivoDemasiadoGrandeFilter implements ExceptionFilter {
  catch(_: PayloadTooLargeException, host: ArgumentsHost) {
    const mensaje = `El archivo no puede pasar de ${CARGA_COTIZADOR_MAX_BYTES / 1024 / 1024} MB`;
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(400)
      .json({ statusCode: 400, error: 'Datos no válidos', message: mensaje, errores: [{ campo: 'archivo', mensajes: [mensaje] }] });
  }
}

const ArchivoCarga = () => FileInterceptor('archivo', { limits: { fileSize: CARGA_COTIZADOR_MAX_BYTES, files: 1, fields: 1 } });

/**
 * /api/cotizador · Cotización rápida, materiales, tarifas por rangos, clasificaciones y carga masiva (H7).
 * Permisos: cotizar (cotizador.usar) y administrar materiales y precios (cotizador.administrar_tarifas).
 * El cotizador no toca el inventario (Q9) ni guarda cotizaciones (Q10).
 */
@Controller('cotizador')
export class CotizadorController {
  constructor(
    private readonly cotizador: CotizadorService,
    private readonly materiales: MaterialesService,
    private readonly carga: CargaCotizadorService,
  ) {}

  // -------------------------------------------------------------- cotizar

  /** Regla del total de la óptica (null = sin regla) y el aviso que se muestra sin ella. */
  @Get('configuracion')
  @RequiereAlgunPermiso(USAR, ADMINISTRAR)
  configuracion() {
    return this.cotizador.configuracion();
  }

  /** POST /api/cotizador/cotizar → precio de cada ojo y, solo con regla activada, el total. No guarda nada. */
  @Post('cotizar')
  @RequierePermiso(USAR)
  cotizar(@Body() datos: CotizarDto) {
    return this.cotizador.cotizar(datos);
  }

  /** "Usar medida del paciente" (D1): solo números de la última medida activa; queda auditado. */
  @Get('medida-paciente/:id')
  @RequierePermiso(USAR, 'pacientes.ver')
  medidaPaciente(@Param('id', idDe('Paciente')) id: string, @Req() peticion: PeticionConSesion) {
    return this.cotizador.medidaPaciente(peticion.sesion!, id);
  }

  // ----------------------------------------------------------- materiales

  /** Búsqueda en el servidor. Quien solo cotiza ve únicamente los activos. */
  @Get('materiales')
  @RequiereAlgunPermiso(USAR, ADMINISTRAR)
  listar(@Query() consulta: ConsultaMaterialesDto, @Req() peticion: PeticionConSesion) {
    return this.materiales.listar(consulta, !tienePermiso(peticion.sesion!, ADMINISTRAR));
  }

  @Get('materiales/:id')
  @RequiereAlgunPermiso(USAR, ADMINISTRAR)
  async ficha(@Param('id', idDe('Material')) id: string, @Req() peticion: PeticionConSesion) {
    const ficha = await this.materiales.ficha(id);
    if (!ficha.activo && !tienePermiso(peticion.sesion!, ADMINISTRAR)) throw new NotFoundException('Material no encontrado');
    return ficha;
  }

  @Post('materiales')
  @RequierePermiso(ADMINISTRAR)
  crear(@Body() datos: MaterialDto, @Req() peticion: PeticionConSesion) {
    return this.materiales.crear(peticion.sesion!, datos);
  }

  @Patch('materiales/:id')
  @RequierePermiso(ADMINISTRAR)
  editar(@Param('id', idDe('Material')) id: string, @Body() datos: MaterialDto, @Req() peticion: PeticionConSesion) {
    return this.materiales.editar(peticion.sesion!, id, datos);
  }

  @Patch('materiales/:id/estado')
  @RequierePermiso(ADMINISTRAR)
  estado(@Param('id', idDe('Material')) id: string, @Body() cuerpo: EstadoDto, @Req() peticion: PeticionConSesion) {
    return this.materiales.estado(peticion.sesion!, id, cuerpo.activo);
  }

  // -------------------------------------------------------------- tarifas

  @Post('materiales/:id/tarifas')
  @RequierePermiso(ADMINISTRAR)
  crearTarifa(@Param('id', idDe('Material')) id: string, @Body() datos: TarifaDto, @Req() peticion: PeticionConSesion) {
    return this.materiales.crearTarifa(peticion.sesion!, id, datos);
  }

  @Patch('materiales/:id/tarifas/:tid')
  @RequierePermiso(ADMINISTRAR)
  editarTarifa(
    @Param('id', idDe('Material')) id: string,
    @Param('tid', idDe('Tarifa')) tid: string,
    @Body() datos: TarifaDto,
    @Req() peticion: PeticionConSesion,
  ) {
    return this.materiales.editarTarifa(peticion.sesion!, id, tid, datos);
  }

  @Patch('materiales/:id/tarifas/:tid/estado')
  @RequierePermiso(ADMINISTRAR)
  estadoTarifa(
    @Param('id', idDe('Material')) id: string,
    @Param('tid', idDe('Tarifa')) tid: string,
    @Body() cuerpo: EstadoDto,
    @Req() peticion: PeticionConSesion,
  ) {
    return this.materiales.estadoTarifa(peticion.sesion!, id, tid, cuerpo.activo);
  }

  // ------------------------------------------------------- clasificaciones

  /** Clasificaciones activas para los selectores y filtros. */
  @Get('opciones')
  @RequiereAlgunPermiso(USAR, ADMINISTRAR)
  opciones() {
    return this.materiales.opciones();
  }

  @Get('clasificaciones')
  @RequierePermiso(ADMINISTRAR)
  listarClasificaciones(@Query() consulta: ConsultaClasificacionesDto) {
    return this.materiales.listarClasificaciones(consulta);
  }

  @Post('clasificaciones')
  @RequierePermiso(ADMINISTRAR)
  crearClasificacion(@Body() datos: ClasificacionDto, @Req() peticion: PeticionConSesion) {
    return this.materiales.crearClasificacion(peticion.sesion!, datos);
  }

  @Patch('clasificaciones/:id')
  @RequierePermiso(ADMINISTRAR)
  editarClasificacion(@Param('id', idDe('Clasificación')) id: string, @Body() datos: NombreClasificacionDto, @Req() peticion: PeticionConSesion) {
    return this.materiales.editarClasificacion(peticion.sesion!, id, datos);
  }

  @Patch('clasificaciones/:id/estado')
  @RequierePermiso(ADMINISTRAR)
  estadoClasificacion(@Param('id', idDe('Clasificación')) id: string, @Body() cuerpo: EstadoDto, @Req() peticion: PeticionConSesion) {
    return this.materiales.estadoClasificacion(peticion.sesion!, id, cuerpo.activo);
  }

  // --------------------------------------------------------- carga masiva

  @Get('carga/plantilla')
  @RequierePermiso(ADMINISTRAR)
  async plantilla() {
    const { contenido, nombre } = await this.carga.plantilla();
    return new StreamableFile(contenido, {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      disposition: `attachment; filename="${nombre}"`,
      length: contenido.length,
    });
  }

  /** POST multipart (archivo, crearClasificaciones) → vista previa con errores por hoja y fila. No guarda nada. */
  @Post('carga/validar')
  @RequierePermiso(ADMINISTRAR)
  @UseFilters(ArchivoDemasiadoGrandeFilter)
  @UseInterceptors(ArchivoCarga())
  validarCarga(@UploadedFile() archivo: { buffer: Buffer } | undefined, @Body() cuerpo: CargaCotizadorDto) {
    return this.carga.validar(archivo?.buffer, cuerpo.crearClasificaciones ?? false);
  }

  /** POST multipart → guarda todo (o nada, con 400 y los errores). */
  @Post('carga/confirmar')
  @RequierePermiso(ADMINISTRAR)
  @UseFilters(ArchivoDemasiadoGrandeFilter)
  @UseInterceptors(ArchivoCarga())
  confirmarCarga(@UploadedFile() archivo: { buffer: Buffer } | undefined, @Body() cuerpo: CargaCotizadorDto, @Req() peticion: PeticionConSesion) {
    return this.carga.confirmar(peticion.sesion!, archivo?.buffer, cuerpo.crearClasificaciones ?? false);
  }
}
