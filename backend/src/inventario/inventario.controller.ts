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
import { RequiereAlgunPermiso, RequierePermiso, RequiereSucursal } from '../auth/decoradores';
import type { PeticionConSesion } from '../auth/sesion';
import { ConsultaConEstadoDto, EstadoDto } from '../comun/estado.dto';
import { CARGA_MAX_BYTES, CargaService } from './carga.service';
import { CatalogosService } from './catalogos.service';
import {
  CargaDto,
  CategoriaDto,
  ConsultaInventarioDto,
  ConsultaMovimientosDto,
  ConsultaValoresDto,
  ExportarInventarioDto,
  MovimientoDto,
  NombreDto,
  ProductoDto,
  ProveedorDto,
  ValorCatalogoDto,
} from './inventario.dto';
import { MovimientosService } from './movimientos.service';
import { ProductosService } from './productos.service';

/** Un id que no es uuid se trata como "no existe" (404), igual que uno de otra óptica. */
const idDe = (que: string) => new ParseUUIDPipe({ exceptionFactory: () => new NotFoundException(`${que} no encontrado`) });

const VER = 'inventario.ver';
const EDITAR = 'inventario.editar';
const CARGA = 'inventario.carga_masiva';

/** Multer rechaza un archivo demasiado grande con un 413 en inglés: se responde en español. */
@Catch(PayloadTooLargeException)
class ArchivoDemasiadoGrandeFilter implements ExceptionFilter {
  catch(_: PayloadTooLargeException, host: ArgumentsHost) {
    const mensaje = `El archivo no puede pasar de ${CARGA_MAX_BYTES / 1024 / 1024} MB`;
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(400)
      .json({ statusCode: 400, error: 'Datos no válidos', message: mensaje, errores: [{ campo: 'archivo', mensajes: [mensaje] }] });
  }
}

const ArchivoCarga = () => FileInterceptor('archivo', { limits: { fileSize: CARGA_MAX_BYTES, files: 1, fields: 1 } });

const descarga = (contenido: Buffer, tipo: string, nombre: string) =>
  new StreamableFile(contenido, { type: tipo, disposition: `attachment; filename="${nombre}"`, length: contenido.length });

/**
 * /api/inventario · Productos, variantes, stock, movimientos, catálogos y carga masiva (H5).
 * Permisos: ver (inventario.ver), editar (inventario.editar), costos (inventario.ver_costos,
 * decide qué columnas salen) y carga masiva (inventario.carga_masiva).
 */
@Controller('inventario')
export class InventarioController {
  constructor(
    private readonly productos: ProductosService,
    private readonly movimientos: MovimientosService,
    private readonly catalogos: CatalogosService,
    private readonly carga: CargaService,
  ) {}

  // ---------------------------------------------------------------- listado

  /** GET /api/inventario?pagina&tamano&busqueda&orden&direccion&estado&categoriaId&tipoMonturaId&materialId&marcaId&colorId&sucursalId&stockBajo */
  @Get()
  @RequierePermiso(VER)
  listar(@Query() consulta: ConsultaInventarioDto, @Req() peticion: PeticionConSesion) {
    return this.productos.listar(peticion.sesion!, consulta);
  }

  /** GET /api/inventario/exportar?formato=xlsx|pdf&…filtros del listado. Costos solo con inventario.ver_costos. */
  @Get('exportar')
  @RequierePermiso(VER)
  async exportar(@Query() consulta: ExportarInventarioDto, @Req() peticion: PeticionConSesion) {
    const archivo = await this.productos.exportar(peticion.sesion!, consulta);
    return descarga(archivo.contenido, archivo.tipo, archivo.nombre);
  }

  /** Valores para los selectores de formularios y filtros. */
  @Get('opciones')
  @RequiereAlgunPermiso(VER, CARGA)
  opciones() {
    return this.catalogos.opciones();
  }

  /** GET /api/inventario/codigo/:codigo → variante con ese código interno o de barras (lector). */
  @Get('codigo/:codigo')
  @RequierePermiso(VER)
  porCodigo(@Param('codigo') codigo: string) {
    if (!codigo || codigo.length > 60) throw new NotFoundException('Código no encontrado');
    return this.productos.buscarPorCodigo(codigo);
  }

  // -------------------------------------------------------------- productos

  @Get('productos/:id')
  @RequierePermiso(VER)
  ficha(@Param('id', idDe('Producto')) id: string, @Req() peticion: PeticionConSesion) {
    return this.productos.ficha(peticion.sesion!, id);
  }

  /** POST → 201. El stock inicial de las variantes entra en la sucursal activa. */
  @Post('productos')
  @RequierePermiso(EDITAR)
  crear(@Body() datos: ProductoDto, @Req() peticion: PeticionConSesion) {
    return this.productos.crear(peticion.sesion!, datos);
  }

  /** PATCH → todos los datos y TODAS las variantes existentes (con id); las nuevas, sin id. */
  @Patch('productos/:id')
  @RequierePermiso(EDITAR)
  editar(@Param('id', idDe('Producto')) id: string, @Body() datos: ProductoDto, @Req() peticion: PeticionConSesion) {
    return this.productos.editar(peticion.sesion!, id, datos);
  }

  @Patch('productos/:id/estado')
  @RequierePermiso(EDITAR)
  estadoProducto(@Param('id', idDe('Producto')) id: string, @Body() cuerpo: EstadoDto, @Req() peticion: PeticionConSesion) {
    return this.productos.cambiarEstado(peticion.sesion!, id, cuerpo.activo);
  }

  // ------------------------------------------------------------ movimientos

  @Get('movimientos')
  @RequierePermiso(VER)
  listarMovimientos(@Query() consulta: ConsultaMovimientosDto) {
    return this.movimientos.listar(consulta);
  }

  /** POST → 201. Siempre en la sucursal activa (el traspaso sale de ella). */
  @Post('movimientos')
  @RequierePermiso(EDITAR)
  @RequiereSucursal()
  registrarMovimiento(@Body() datos: MovimientoDto, @Req() peticion: PeticionConSesion) {
    return this.movimientos.registrar(peticion.sesion!, datos);
  }

  // -------------------------------------------------------------- catálogos

  @Get('categorias')
  @RequierePermiso(VER)
  listarCategorias(@Query() consulta: ConsultaConEstadoDto) {
    return this.catalogos.listarCategorias(consulta);
  }

  @Post('categorias')
  @RequierePermiso(EDITAR)
  crearCategoria(@Body() datos: CategoriaDto, @Req() peticion: PeticionConSesion) {
    return this.catalogos.crearCategoria(peticion.sesion!, datos);
  }

  @Patch('categorias/:id')
  @RequierePermiso(EDITAR)
  editarCategoria(@Param('id', idDe('Categoría')) id: string, @Body() datos: CategoriaDto, @Req() peticion: PeticionConSesion) {
    return this.catalogos.editarCategoria(peticion.sesion!, id, datos);
  }

  @Patch('categorias/:id/estado')
  @RequierePermiso(EDITAR)
  estadoCategoria(@Param('id', idDe('Categoría')) id: string, @Body() cuerpo: EstadoDto, @Req() peticion: PeticionConSesion) {
    return this.catalogos.estadoCategoria(peticion.sesion!, id, cuerpo.activo);
  }

  /** GET /api/inventario/valores?catalogo=tipo_montura|material|color|talla|marca&… */
  @Get('valores')
  @RequierePermiso(VER)
  listarValores(@Query() consulta: ConsultaValoresDto) {
    return this.catalogos.listarValores(consulta);
  }

  @Post('valores')
  @RequierePermiso(EDITAR)
  crearValor(@Body() datos: ValorCatalogoDto, @Req() peticion: PeticionConSesion) {
    return this.catalogos.crearValor(peticion.sesion!, datos);
  }

  @Patch('valores/:id')
  @RequierePermiso(EDITAR)
  editarValor(@Param('id', idDe('Valor')) id: string, @Body() datos: NombreDto, @Req() peticion: PeticionConSesion) {
    return this.catalogos.editarValor(peticion.sesion!, id, datos);
  }

  @Patch('valores/:id/estado')
  @RequierePermiso(EDITAR)
  estadoValor(@Param('id', idDe('Valor')) id: string, @Body() cuerpo: EstadoDto, @Req() peticion: PeticionConSesion) {
    return this.catalogos.estadoValor(peticion.sesion!, id, cuerpo.activo);
  }

  @Get('proveedores')
  @RequierePermiso(VER)
  listarProveedores(@Query() consulta: ConsultaConEstadoDto) {
    return this.catalogos.listarProveedores(consulta);
  }

  @Post('proveedores')
  @RequierePermiso(EDITAR)
  crearProveedor(@Body() datos: ProveedorDto, @Req() peticion: PeticionConSesion) {
    return this.catalogos.crearProveedor(peticion.sesion!, datos);
  }

  @Patch('proveedores/:id')
  @RequierePermiso(EDITAR)
  editarProveedor(@Param('id', idDe('Proveedor')) id: string, @Body() datos: ProveedorDto, @Req() peticion: PeticionConSesion) {
    return this.catalogos.editarProveedor(peticion.sesion!, id, datos);
  }

  @Patch('proveedores/:id/estado')
  @RequierePermiso(EDITAR)
  estadoProveedor(@Param('id', idDe('Proveedor')) id: string, @Body() cuerpo: EstadoDto, @Req() peticion: PeticionConSesion) {
    return this.catalogos.estadoProveedor(peticion.sesion!, id, cuerpo.activo);
  }

  // ---------------------------------------------------------- carga masiva

  /** GET /api/inventario/carga/plantilla → .xlsx (sin la columna de costos si no ve costos). */
  @Get('carga/plantilla')
  @RequierePermiso(CARGA)
  async plantilla(@Req() peticion: PeticionConSesion) {
    const { contenido, nombre } = await this.carga.plantilla(peticion.sesion!);
    return descarga(contenido, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', nombre);
  }

  /** POST multipart (archivo, crearCatalogos) → vista previa con errores fila por fila. No guarda nada. */
  @Post('carga/validar')
  @RequierePermiso(CARGA)
  @UseFilters(ArchivoDemasiadoGrandeFilter)
  @UseInterceptors(ArchivoCarga())
  validarCarga(@UploadedFile() archivo: { buffer: Buffer } | undefined, @Body() cuerpo: CargaDto, @Req() peticion: PeticionConSesion) {
    return this.carga.validar(peticion.sesion!, archivo?.buffer, cuerpo.crearCatalogos ?? false);
  }

  /** POST multipart → guarda todo (o nada, con 400 y los errores). El stock inicial entra en la sucursal activa. */
  @Post('carga/confirmar')
  @RequierePermiso(CARGA)
  @RequiereSucursal()
  @UseFilters(ArchivoDemasiadoGrandeFilter)
  @UseInterceptors(ArchivoCarga())
  confirmarCarga(@UploadedFile() archivo: { buffer: Buffer } | undefined, @Body() cuerpo: CargaDto, @Req() peticion: PeticionConSesion) {
    return this.carga.confirmar(peticion.sesion!, archivo?.buffer, cuerpo.crearCatalogos ?? false);
  }
}
