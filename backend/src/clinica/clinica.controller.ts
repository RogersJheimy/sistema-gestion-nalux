import {
  ArgumentsHost,
  Body,
  Catch,
  CallHandler,
  Controller,
  ExceptionFilter,
  ExecutionContext,
  Get,
  Injectable,
  NestInterceptor,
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
import { RequierePermiso, RequiereSucursal } from '../auth/decoradores';
import type { PeticionConSesion } from '../auth/sesion';
import { ADJUNTO_MAX_BYTES, AdjuntosService } from './adjuntos.service';
import { AdjuntoDto, ConsultaConsultasDto, CrearConsultaDto, EditarConsultaDto, NotaDto, RecetaExternaDto } from './clinica.dto';
import { ConsultasService } from './consultas.service';
import { MedidasService } from './medidas.service';
import { RecetaService } from './receta.service';

/** Un id que no es uuid se trata como "no existe" (404), igual que uno de otra óptica. */
const idDe = (que: string) => new ParseUUIDPipe({ exceptionFactory: () => new NotFoundException(`${que} no encontrada`) });

/** Leer cualquier dato clínico exige clinica.ver; escribir, además clinica.registrar. */
const VER = 'clinica.ver';
const REGISTRAR = 'clinica.registrar';

@Catch(PayloadTooLargeException)
class FotoDemasiadoGrandeFilter implements ExceptionFilter {
  catch(_: PayloadTooLargeException, host: ArgumentsHost) {
    const mensaje = `La foto no puede pasar de ${ADJUNTO_MAX_BYTES / 1024 / 1024} MB`;
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(400)
      .json({ statusCode: 400, error: 'Datos no válidos', message: mensaje, errores: [{ campo: 'archivo', mensajes: [mensaje] }] });
  }
}

/** Nada clínico queda en la caché del navegador ni de un proxy. */
@Injectable()
class SinCacheInterceptor implements NestInterceptor {
  intercept(contexto: ExecutionContext, siguiente: CallHandler) {
    contexto.switchToHttp().getResponse<Response>().setHeader('Cache-Control', 'private, no-store');
    return siguiente.handle();
  }
}

const archivo = (contenido: Buffer, tipo: string, disposicion: string) =>
  new StreamableFile(contenido, { type: tipo, disposition: disposicion, length: contenido.length });

/**
 * /api/clinica y /api/consultas · Consulta clínica (H6).
 * Las respuestas no se guardan en caché (Cache-Control: private, no-store).
 */
@Controller()
@UseInterceptors(SinCacheInterceptor)
export class ClinicaController {
  constructor(
    private readonly consultas: ConsultasService,
    private readonly adjuntos: AdjuntosService,
    private readonly receta: RecetaService,
    private readonly medidas: MedidasService,
  ) {}

  /** GET /api/clinica/formulario: secciones de evaluación activas para la óptica. */
  @Get('clinica/formulario')
  @RequierePermiso(VER)
  formulario() {
    return this.consultas.formulario();
  }

  @Get('consultas')
  @RequierePermiso(VER)
  listar(@Query() consulta: ConsultaConsultasDto) {
    return this.consultas.listar(consulta);
  }

  /** POST /api/consultas: nuevo borrador en la sucursal activa. */
  @Post('consultas')
  @RequierePermiso(VER, REGISTRAR)
  @RequiereSucursal()
  crear(@Body() datos: CrearConsultaDto, @Req() peticion: PeticionConSesion) {
    return this.consultas.crear(peticion.sesion!, datos);
  }

  @Get('consultas/:id')
  @RequierePermiso(VER)
  ficha(@Param('id', idDe('Consulta')) id: string, @Req() peticion: PeticionConSesion) {
    return this.consultas.ficha(peticion.sesion!, id);
  }

  @Patch('consultas/:id')
  @RequierePermiso(VER, REGISTRAR)
  editar(@Param('id', idDe('Consulta')) id: string, @Body() datos: EditarConsultaDto, @Req() peticion: PeticionConSesion) {
    return this.consultas.editar(peticion.sesion!, id, datos);
  }

  @Post('consultas/:id/cerrar')
  @RequierePermiso(VER, REGISTRAR)
  cerrar(@Param('id', idDe('Consulta')) id: string, @Req() peticion: PeticionConSesion) {
    return this.consultas.cerrar(peticion.sesion!, id);
  }

  @Post('consultas/:id/notas')
  @RequierePermiso(VER, REGISTRAR)
  nota(@Param('id', idDe('Consulta')) id: string, @Body() datos: NotaDto, @Req() peticion: PeticionConSesion) {
    return this.consultas.agregarNota(peticion.sesion!, id, datos.texto);
  }

  /** GET /api/consultas/:id/receta: PDF de la refracción final (auditado). */
  @Get('consultas/:id/receta')
  @RequierePermiso(VER)
  async recetaPdf(@Param('id', idDe('Consulta')) id: string, @Req() peticion: PeticionConSesion) {
    const { contenido, nombre } = await this.receta.generar(peticion.sesion!, id);
    return archivo(contenido, 'application/pdf', `inline; filename="${nombre}"`);
  }

  @Post('consultas/:id/adjuntos')
  @RequierePermiso(VER, REGISTRAR)
  @UseFilters(FotoDemasiadoGrandeFilter)
  @UseInterceptors(FileInterceptor('archivo', { limits: { fileSize: ADJUNTO_MAX_BYTES, files: 1, fields: 1 } }))
  subirAdjunto(
    @Param('id', idDe('Consulta')) id: string,
    @UploadedFile() archivo: { buffer: Buffer; originalname?: string } | undefined,
    @Body() datos: AdjuntoDto,
    @Req() peticion: PeticionConSesion,
  ) {
    return this.adjuntos.subir(peticion.sesion!, id, archivo, datos.descripcion);
  }

  @Get('consultas/:id/adjuntos/:adjuntoId')
  @RequierePermiso(VER)
  async verAdjunto(
    @Param('id', idDe('Consulta')) id: string,
    @Param('adjuntoId', idDe('Foto')) adjuntoId: string,
    @Req() peticion: PeticionConSesion,
  ) {
    const { contenido, tipo } = await this.adjuntos.leer(peticion.sesion!, id, adjuntoId);
    return archivo(contenido, tipo, 'inline');
  }

  /** Quita una foto de un borrador (no se borra el archivo). */
  @Patch('consultas/:id/adjuntos/:adjuntoId/estado')
  @RequierePermiso(VER, REGISTRAR)
  quitarAdjunto(
    @Param('id', idDe('Consulta')) id: string,
    @Param('adjuntoId', idDe('Foto')) adjuntoId: string,
    @Req() peticion: PeticionConSesion,
  ) {
    return this.adjuntos.quitar(peticion.sesion!, id, adjuntoId);
  }

  /** POST /api/pacientes/:id/medidas: receta externa (H7, D2: clinica.registrar; D3: cualquier paciente activo). */
  @Post('pacientes/:id/medidas')
  @RequierePermiso(VER, REGISTRAR)
  registrarRecetaExterna(@Param('id', idDe('Paciente')) id: string, @Body() datos: RecetaExternaDto, @Req() peticion: PeticionConSesion) {
    return this.medidas.registrarRecetaExterna(peticion.sesion!, id, datos);
  }

  /** POST /api/medidas/:id/anular: solo recetas externas; la medida queda inactiva (no se borra). */
  @Post('medidas/:id/anular')
  @RequierePermiso(VER, REGISTRAR)
  anularMedida(@Param('id', idDe('Medida')) id: string, @Req() peticion: PeticionConSesion) {
    return this.medidas.anular(peticion.sesion!, id);
  }

  /** GET /api/pacientes/:id/historia: consultas y medidas del paciente (auditado como ver_historia). */
  @Get('pacientes/:id/historia')
  @RequierePermiso(VER)
  historia(@Param('id', idDe('Paciente')) id: string, @Req() peticion: PeticionConSesion) {
    return this.consultas.historialPaciente(peticion.sesion!, id);
  }
}
