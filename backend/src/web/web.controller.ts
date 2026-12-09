import {
  Body,
  Controller,
  Get,
  Header,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  StreamableFile,
  UploadedFile,
  UseFilters,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Publico, RequierePermiso } from '../auth/decoradores';
import type { PeticionConSesion } from '../auth/sesion';
import { filtroArchivoGrande } from '../comun/archivos';
import { EstadoDto } from '../comun/estado.dto';
import { hoyEnZona } from '../pacientes/pacientes.service';
import { IMAGEN_WEB_MAX_BYTES, ImagenesWebService } from './imagenes-web.service';
import { WebPublicoService } from './web-publico.service';
import {
  ConsultaCatalogoPublicoDto,
  ConsultaProductosWebDto,
  ContenidoWebDto,
  ImagenWebDto,
  PosicionDto,
  PromocionDto,
  PublicacionProductoDto,
} from './web.dto';
import { WebService } from './web.service';

const idDe = (que: string) => new ParseUUIDPipe({ exceptionFactory: () => new NotFoundException(`${que} no encontrado`) });
const ADMINISTRAR = 'web.administrar';

/** /api/web · Administración de la web (H12), con permiso web.administrar. */
@Controller('web')
export class WebController {
  constructor(
    private readonly web: WebService,
    private readonly imagenes: ImagenesWebService,
  ) {}

  @Get('contenido')
  @RequierePermiso(ADMINISTRAR)
  contenido() {
    return this.web.contenido();
  }

  @Put('contenido')
  @RequierePermiso(ADMINISTRAR)
  guardarContenido(@Body() dto: ContenidoWebDto, @Req() peticion: PeticionConSesion) {
    return this.web.guardarContenido(peticion.sesion!, dto);
  }

  // Imágenes institucionales (hero, nosotros, promociones)
  @Get('imagenes')
  @RequierePermiso(ADMINISTRAR)
  imagenesInstitucionales() {
    return this.imagenes.listarInstitucionales();
  }

  @Post('imagenes')
  @RequierePermiso(ADMINISTRAR)
  @UseFilters(filtroArchivoGrande(`La imagen no puede pasar de ${IMAGEN_WEB_MAX_BYTES / 1024 / 1024} MB`))
  @UseInterceptors(FileInterceptor('archivo', { limits: { fileSize: IMAGEN_WEB_MAX_BYTES, files: 1, fields: 2 } }))
  subirImagen(@UploadedFile() archivo: { buffer: Buffer } | undefined, @Body() dto: ImagenWebDto, @Req() peticion: PeticionConSesion) {
    return this.imagenes.subir(peticion.sesion!, archivo, null, dto.textoAlternativo);
  }

  @Patch('imagenes/:id')
  @RequierePermiso(ADMINISTRAR)
  editarImagen(@Param('id', idDe('Imagen')) id: string, @Body() dto: ImagenWebDto, @Req() peticion: PeticionConSesion) {
    return this.imagenes.editar(peticion.sesion!, id, dto.textoAlternativo);
  }

  @Post('imagenes/:id/quitar')
  @RequierePermiso(ADMINISTRAR)
  async quitarImagen(@Param('id', idDe('Imagen')) id: string, @Req() peticion: PeticionConSesion) {
    await this.imagenes.quitar(peticion.sesion!, id);
    return { ok: true };
  }

  /** Vista previa para el sistema (cualquier imagen activa de la óptica, publicada o no). */
  @Get('imagenes/:id/archivo')
  @RequierePermiso(ADMINISTRAR)
  @Header('Cache-Control', 'private, max-age=300')
  async archivo(@Param('id', idDe('Imagen')) id: string) {
    const { contenido, tipo } = await this.imagenes.leer(id, false);
    return new StreamableFile(contenido, { type: tipo, length: contenido.length });
  }

  // Productos del inventario publicados
  @Get('productos')
  @RequierePermiso(ADMINISTRAR)
  productos(@Query() consulta: ConsultaProductosWebDto) {
    return this.web.productos(consulta);
  }

  @Get('productos/:id')
  @RequierePermiso(ADMINISTRAR)
  publicacion(@Param('id', idDe('Producto')) id: string) {
    return this.web.publicacion(id);
  }

  @Patch('productos/:id')
  @RequierePermiso(ADMINISTRAR)
  guardarPublicacion(@Param('id', idDe('Producto')) id: string, @Body() dto: PublicacionProductoDto, @Req() peticion: PeticionConSesion) {
    return this.web.guardarPublicacion(peticion.sesion!, id, dto);
  }

  @Post('productos/:id/imagenes')
  @RequierePermiso(ADMINISTRAR)
  @UseFilters(filtroArchivoGrande(`La foto no puede pasar de ${IMAGEN_WEB_MAX_BYTES / 1024 / 1024} MB`))
  @UseInterceptors(FileInterceptor('archivo', { limits: { fileSize: IMAGEN_WEB_MAX_BYTES, files: 1, fields: 2 } }))
  async subirFoto(
    @Param('id', idDe('Producto')) id: string,
    @UploadedFile() archivo: { buffer: Buffer } | undefined,
    @Body() dto: ImagenWebDto,
    @Req() peticion: PeticionConSesion,
  ) {
    await this.imagenes.subir(peticion.sesion!, archivo, id, dto.textoAlternativo);
    return this.web.publicacion(id);
  }

  @Patch('productos/:id/imagenes/:imagenId/posicion')
  @RequierePermiso(ADMINISTRAR)
  async moverFoto(
    @Param('id', idDe('Producto')) id: string,
    @Param('imagenId', idDe('Imagen')) imagenId: string,
    @Body() dto: PosicionDto,
    @Req() peticion: PeticionConSesion,
  ) {
    await this.imagenes.mover(peticion.sesion!, id, imagenId, dto.direccion);
    return this.web.publicacion(id);
  }

  @Post('productos/:id/imagenes/:imagenId/quitar')
  @RequierePermiso(ADMINISTRAR)
  async quitarFoto(@Param('id', idDe('Producto')) id: string, @Param('imagenId', idDe('Imagen')) imagenId: string, @Req() peticion: PeticionConSesion) {
    const fotos = await this.imagenes.listarDeProducto(id);
    if (!fotos.some((f) => f.id === imagenId)) throw new NotFoundException('Imagen no encontrada');
    await this.imagenes.quitar(peticion.sesion!, imagenId);
    return this.web.publicacion(id);
  }

  // Promociones
  @Get('promociones')
  @RequierePermiso(ADMINISTRAR)
  promociones() {
    return this.web.promociones(hoyEnZona());
  }

  @Post('promociones')
  @RequierePermiso(ADMINISTRAR)
  crearPromocion(@Body() dto: PromocionDto, @Req() peticion: PeticionConSesion) {
    return this.web.crearPromocion(peticion.sesion!, dto, hoyEnZona());
  }

  @Patch('promociones/:id')
  @RequierePermiso(ADMINISTRAR)
  editarPromocion(@Param('id', idDe('Promoción')) id: string, @Body() dto: PromocionDto, @Req() peticion: PeticionConSesion) {
    return this.web.editarPromocion(peticion.sesion!, id, dto, hoyEnZona());
  }

  @Patch('promociones/:id/estado')
  @RequierePermiso(ADMINISTRAR)
  estadoPromocion(@Param('id', idDe('Promoción')) id: string, @Body() dto: EstadoDto, @Req() peticion: PeticionConSesion) {
    return this.web.estadoPromocion(peticion.sesion!, id, dto.activo, hoyEnZona());
  }
}

/**
 * /api/web/publico · Web institucional (sin sesión). Solo lo publicado de la óptica que fija el
 * servidor (WEB_ORGANIZACION). Nunca costos, stock ni datos internos.
 */
@Controller('web/publico')
@Publico()
export class WebPublicoController {
  constructor(private readonly publico: WebPublicoService) {}

  @Get('sitio')
  @Header('Cache-Control', 'public, max-age=60')
  sitio() {
    return this.publico.sitio();
  }

  @Get('productos')
  @Header('Cache-Control', 'public, max-age=60')
  productos(@Query() consulta: ConsultaCatalogoPublicoDto) {
    return this.publico.productos(consulta);
  }

  @Get('productos/:id')
  @Header('Cache-Control', 'public, max-age=60')
  producto(@Param('id', idDe('Producto')) id: string) {
    return this.publico.producto(id);
  }

  @Get('mapa')
  @Header('Cache-Control', 'public, max-age=300')
  mapa() {
    return this.publico.idsPublicados();
  }

  @Get('imagenes/:id')
  @Header('Cache-Control', 'public, max-age=86400')
  async imagen(@Param('id', idDe('Imagen')) id: string) {
    const { contenido, tipo } = await this.publico.imagen(id);
    return new StreamableFile(contenido, { type: tipo, length: contenido.length });
  }
}
