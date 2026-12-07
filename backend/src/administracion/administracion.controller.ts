import {
  ArgumentsHost,
  Body,
  Catch,
  Controller,
  Delete,
  ExceptionFilter,
  Get,
  Header,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  PayloadTooLargeException,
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
import type { Response } from 'express';
import { RequiereAlgunPermiso, RequierePermiso } from '../auth/decoradores';
import type { PeticionConSesion } from '../auth/sesion';
import { ConsultaConEstadoDto, EstadoDto } from '../comun/estado.dto';
import {
  ConsultaAuditoriaDto,
  ConsultaSucursalesDto,
  ConsultaUsuariosDto,
  ContrasenaDto,
  CrearUsuarioDto,
  OrganizacionDto,
  PlantillaDto,
  SucursalDto,
  UsuarioDto,
} from './administracion.dto';
import { AuditoriaService } from './auditoria.service';
import { LOGO_MAX_BYTES, OrganizacionService } from './organizacion.service';
import { PermisosService } from './permisos.service';
import { PlantillasService } from './plantillas.service';
import { SucursalesService } from './sucursales.service';
import { UsuariosService } from './usuarios.service';

/** Un id que no es uuid se trata como "no existe" (404), igual que uno de otra óptica. */
const idDe = (que: string) => new ParseUUIDPipe({ exceptionFactory: () => new NotFoundException(`${que} no encontrada`) });
const IdUsuario = new ParseUUIDPipe({ exceptionFactory: () => new NotFoundException('Usuario no encontrado') });

/** /api/permisos · Catálogo fijo agrupado por módulo, para las casillas de usuarios y plantillas. */
@Controller('permisos')
export class PermisosController {
  constructor(private readonly permisos: PermisosService) {}

  @Get()
  @RequierePermiso('usuarios.administrar')
  catalogo() {
    return this.permisos.catalogo();
  }
}

/** /api/usuarios · Usuarios de la óptica de la sesión (usuarios.administrar). Nunca devuelve el hash. */
@Controller('usuarios')
@RequierePermiso('usuarios.administrar')
export class UsuariosController {
  constructor(private readonly usuarios: UsuariosService) {}

  /** GET /api/usuarios?pagina&tamano&busqueda&orden&direccion&estado&plantillaId&sucursalId */
  @Get()
  listar(@Query() consulta: ConsultaUsuariosDto) {
    return this.usuarios.listar(consulta);
  }

  @Get(':id')
  ficha(@Param('id', IdUsuario) id: string) {
    return this.usuarios.ficha(id);
  }

  /** POST /api/usuarios → 201. Datos, contraseña inicial, plantilla (informativa), permisos marcados y sucursales. */
  @Post()
  crear(@Body() datos: CrearUsuarioDto, @Req() peticion: PeticionConSesion) {
    return this.usuarios.crear(peticion.sesion!, datos);
  }

  /** PATCH /api/usuarios/:id → todos los datos; permisos y sucursales se reemplazan. */
  @Patch(':id')
  editar(@Param('id', IdUsuario) id: string, @Body() datos: UsuarioDto, @Req() peticion: PeticionConSesion) {
    return this.usuarios.editar(peticion.sesion!, id, datos);
  }

  /** PATCH /api/usuarios/:id/estado { activo } → desactivar (cierra sus sesiones) o reactivar. */
  @Patch(':id/estado')
  estado(@Param('id', IdUsuario) id: string, @Body() cuerpo: EstadoDto, @Req() peticion: PeticionConSesion) {
    return this.usuarios.cambiarEstado(peticion.sesion!, id, cuerpo.activo);
  }

  /** POST /api/usuarios/:id/contrasena { contrasena } → restablece y cierra sus sesiones. */
  @Post(':id/contrasena')
  contrasena(@Param('id', IdUsuario) id: string, @Body() cuerpo: ContrasenaDto, @Req() peticion: PeticionConSesion) {
    return this.usuarios.restablecerContrasena(peticion.sesion!, id, cuerpo.contrasena);
  }
}

/** /api/plantillas · Plantillas de rol (usuarios.administrar): solo premarcan casillas. */
@Controller('plantillas')
@RequierePermiso('usuarios.administrar')
export class PlantillasController {
  constructor(private readonly plantillas: PlantillasService) {}

  @Get()
  listar(@Query() consulta: ConsultaConEstadoDto) {
    return this.plantillas.listar(consulta);
  }

  @Get(':id')
  ficha(@Param('id', idDe('Plantilla')) id: string) {
    return this.plantillas.ficha(id);
  }

  @Post()
  crear(@Body() datos: PlantillaDto, @Req() peticion: PeticionConSesion) {
    return this.plantillas.crear(peticion.sesion!, datos);
  }

  @Patch(':id')
  editar(@Param('id', idDe('Plantilla')) id: string, @Body() datos: PlantillaDto, @Req() peticion: PeticionConSesion) {
    return this.plantillas.editar(peticion.sesion!, id, datos);
  }

  @Patch(':id/estado')
  estado(@Param('id', idDe('Plantilla')) id: string, @Body() cuerpo: EstadoDto, @Req() peticion: PeticionConSesion) {
    return this.plantillas.cambiarEstado(peticion.sesion!, id, cuerpo.activo);
  }
}

/** /api/sucursales · Sucursales y campañas. Leer: también usuarios.administrar (para asignarlas). */
@Controller('sucursales')
export class SucursalesController {
  constructor(private readonly sucursales: SucursalesService) {}

  /** GET /api/sucursales?pagina&tamano&busqueda&orden&direccion&estado&tipo */
  @Get()
  @RequiereAlgunPermiso('sucursales.administrar', 'usuarios.administrar')
  listar(@Query() consulta: ConsultaSucursalesDto) {
    return this.sucursales.listar(consulta);
  }

  @Get(':id')
  @RequiereAlgunPermiso('sucursales.administrar', 'usuarios.administrar')
  ficha(@Param('id', idDe('Sucursal')) id: string) {
    return this.sucursales.ficha(id);
  }

  @Post()
  @RequierePermiso('sucursales.administrar')
  crear(@Body() datos: SucursalDto, @Req() peticion: PeticionConSesion) {
    return this.sucursales.crear(peticion.sesion!, datos);
  }

  @Patch(':id')
  @RequierePermiso('sucursales.administrar')
  editar(@Param('id', idDe('Sucursal')) id: string, @Body() datos: SucursalDto, @Req() peticion: PeticionConSesion) {
    return this.sucursales.editar(peticion.sesion!, id, datos);
  }

  @Patch(':id/estado')
  @RequierePermiso('sucursales.administrar')
  estado(@Param('id', idDe('Sucursal')) id: string, @Body() cuerpo: EstadoDto, @Req() peticion: PeticionConSesion) {
    return this.sucursales.cambiarEstado(peticion.sesion!, id, cuerpo.activo);
  }
}

/** Multer rechaza un archivo demasiado grande con un 413 en inglés: se responde con el mismo formato que la validación. */
@Catch(PayloadTooLargeException)
class LogoDemasiadoGrandeFilter implements ExceptionFilter {
  catch(_: PayloadTooLargeException, host: ArgumentsHost) {
    const mensaje = 'El logo no puede pasar de 512 KB';
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(400)
      .json({ statusCode: 400, error: 'Datos no válidos', message: mensaje, errores: [{ campo: 'logo', mensajes: [mensaje] }] });
  }
}

/** /api/organizacion · Configuración de la óptica de la sesión (solo la propia). */
@Controller('organizacion')
export class OrganizacionController {
  constructor(private readonly organizacion: OrganizacionService) {}

  @Get()
  @RequierePermiso('configuracion.administrar')
  datos() {
    return this.organizacion.datos();
  }

  /** PATCH /api/organizacion { nombre, sufijoUsuarios, contacto } */
  @Patch()
  @RequierePermiso('configuracion.administrar')
  editar(@Body() datos: OrganizacionDto, @Req() peticion: PeticionConSesion) {
    return this.organizacion.editar(peticion.sesion!, datos);
  }

  /** PUT /api/organizacion/logo (multipart, campo "logo") → PNG, JPG o WebP de hasta 512 KB. */
  @Put('logo')
  @RequierePermiso('configuracion.administrar')
  @UseFilters(LogoDemasiadoGrandeFilter)
  @UseInterceptors(FileInterceptor('logo', { limits: { fileSize: LOGO_MAX_BYTES, files: 1, fields: 0 } }))
  guardarLogo(@UploadedFile() archivo: { buffer: Buffer } | undefined, @Req() peticion: PeticionConSesion) {
    return this.organizacion.guardarLogo(peticion.sesion!, archivo?.buffer);
  }

  @Delete('logo')
  @RequierePermiso('configuracion.administrar')
  quitarLogo(@Req() peticion: PeticionConSesion) {
    return this.organizacion.quitarLogo(peticion.sesion!);
  }

  /** GET /api/organizacion/logo → la imagen. Basta con tener sesión (barra, impresiones). 404 si no hay logo. */
  @Get('logo')
  @Header('Cache-Control', 'private, max-age=300')
  @Header('X-Content-Type-Options', 'nosniff')
  async logo() {
    const logo = await this.organizacion.logo();
    if (!logo) throw new NotFoundException('La óptica no tiene logo');
    return new StreamableFile(logo.contenido, { type: logo.tipo, length: logo.contenido.length });
  }
}

/** /api/auditoria · Visor de auditoría (auditoria.ver). Solo lectura. */
@Controller('auditoria')
@RequierePermiso('auditoria.ver')
export class AuditoriaController {
  constructor(private readonly auditoria: AuditoriaService) {}

  /** GET /api/auditoria?pagina&tamano&usuarioId&entidad&accion&entidadId&desde&hasta */
  @Get()
  listar(@Query() consulta: ConsultaAuditoriaDto) {
    return this.auditoria.listar(consulta);
  }

  @Get('filtros')
  filtros() {
    return this.auditoria.filtros();
  }
}
