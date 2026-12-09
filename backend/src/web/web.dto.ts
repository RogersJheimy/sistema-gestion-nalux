import { applyDecorators } from '@nestjs/common';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { limpiarOpcional } from '../comun/limpieza';
import { ConsultaPaginadaDto } from '../comun/paginacion';

/** Texto opcional: recortado, vacío → null, con largo máximo. */
function TextoOpcional(maximo: number, campo: string) {
  return applyDecorators(
    Transform(({ value }) => (typeof value === 'string' ? value.trim().replace(/[ \t]+/g, ' ') || null : value)),
    IsOptional(),
    IsString({ message: `${campo} debe ser texto` }),
    MaxLength(maximo, { message: `${campo} no puede pasar de ${maximo} caracteres` }),
  );
}

/** Enlace https opcional (redes, mapa). */
function EnlaceOpcional(campo: string, patron = /^https:\/\/[^\s<>"']+$/) {
  return applyDecorators(
    TextoOpcional(500, campo),
    Matches(patron, { message: `${campo} debe ser un enlace que empiece con https://` }),
  );
}

/** Íconos lineales disponibles para los servicios (los dibuja el frontend). */
export const ICONOS_SERVICIO = ['ojo', 'lentes', 'lentes_contacto', 'montura', 'nino', 'herramienta', 'sol', 'calendario'] as const;
export type IconoServicio = (typeof ICONOS_SERVICIO)[number];

export class HeroeWebDto {
  @TextoOpcional(60, 'El antetítulo') antetitulo: string | null = null;
  @TextoOpcional(90, 'El titular') titulo: string | null = null;
  @TextoOpcional(240, 'El subtítulo') subtitulo: string | null = null;
  @IsUUID('all', { message: 'La imagen del inicio no es válida' }) @IsOptional() imagenId: string | null = null;
}

export class ServicioWebDto {
  @IsIn(ICONOS_SERVICIO, { message: 'El ícono del servicio no es válido' }) icono: IconoServicio;
  @MaxLength(60, { message: 'El nombre del servicio no puede pasar de 60 caracteres' })
  @IsNotEmpty({ message: 'Escribe el nombre del servicio' })
  @IsString({ message: 'Escribe el nombre del servicio' })
  @Transform(({ value }) => limpiarOpcional(value) ?? '')
  titulo: string;
  @TextoOpcional(300, 'La descripción del servicio') texto: string | null = null;
}

export class BloqueTextoWebDto {
  @TextoOpcional(90, 'El título') titulo: string | null = null;
  @TextoOpcional(2000, 'El texto') texto: string | null = null;
  @IsUUID('all', { message: 'La imagen no es válida' }) @IsOptional() imagenId: string | null = null;
}

export class ContactoWebDto {
  /** Número para wa.me: solo dígitos con código de país (591…). */
  @Matches(/^\d{8,15}$/, { message: 'El WhatsApp debe tener solo números, con el código de país (por ejemplo 591…), de 8 a 15 dígitos' })
  @IsString({ message: 'El WhatsApp debe ser texto' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.replace(/[\s+().-]/g, '') || null : value))
  whatsapp: string | null = null;
  @TextoOpcional(300, 'El mensaje de WhatsApp') mensajeWhatsapp: string | null = null;
  @TextoOpcional(40, 'El teléfono') telefono: string | null = null;
  @TextoOpcional(120, 'El correo') correo: string | null = null;
  @TextoOpcional(200, 'La dirección') direccion: string | null = null;
  @TextoOpcional(200, 'La referencia') referencia: string | null = null;
}

export class MapaWebDto {
  @EnlaceOpcional('El enlace del mapa') enlace: string | null = null;
  /** Solo el src del mapa incrustado de Google Maps ("Compartir → Insertar un mapa"). */
  @EnlaceOpcional('El mapa incrustado', /^https:\/\/www\.google\.com\/maps\/embed\?[^\s<>"']+$/) incrustado: string | null = null;
}

export class HorarioWebDto {
  @MaxLength(60, { message: 'Los días no pueden pasar de 60 caracteres' })
  @IsNotEmpty({ message: 'Escribe los días del horario' })
  @IsString({ message: 'Escribe los días del horario' })
  @Transform(({ value }) => limpiarOpcional(value) ?? '')
  dias: string;
  @MaxLength(60, { message: 'Las horas no pueden pasar de 60 caracteres' })
  @IsNotEmpty({ message: 'Escribe las horas del horario' })
  @IsString({ message: 'Escribe las horas del horario' })
  @Transform(({ value }) => limpiarOpcional(value) ?? '')
  horas: string;
}

export class RedesWebDto {
  @EnlaceOpcional('El enlace de Facebook') facebook: string | null = null;
  @EnlaceOpcional('El enlace de Instagram') instagram: string | null = null;
  @EnlaceOpcional('El enlace de TikTok') tiktok: string | null = null;
}

export class SeoWebDto {
  @TextoOpcional(70, 'El título para buscadores') titulo: string | null = null;
  @TextoOpcional(170, 'La descripción para buscadores') descripcion: string | null = null;
}

/** PUT /api/web/contenido: se envía TODO el contenido (lo que no viene queda vacío). */
export class ContenidoWebDto {
  @ValidateNested() @Type(() => HeroeWebDto) heroe: HeroeWebDto = new HeroeWebDto();
  @ArrayMaxSize(8, { message: 'Hasta 8 servicios' }) @ValidateNested({ each: true }) @Type(() => ServicioWebDto) @IsArray({ message: 'Los servicios deben ser una lista' })
  servicios: ServicioWebDto[] = [];
  @ValidateNested() @Type(() => BloqueTextoWebDto) catalogo: BloqueTextoWebDto = new BloqueTextoWebDto();
  @ValidateNested() @Type(() => BloqueTextoWebDto) nosotros: BloqueTextoWebDto = new BloqueTextoWebDto();
  @ValidateNested() @Type(() => ContactoWebDto) contacto: ContactoWebDto = new ContactoWebDto();
  @ValidateNested() @Type(() => MapaWebDto) mapa: MapaWebDto = new MapaWebDto();
  @ArrayMaxSize(10, { message: 'Hasta 10 filas de horario' }) @ValidateNested({ each: true }) @Type(() => HorarioWebDto) @IsArray({ message: 'Los horarios deben ser una lista' })
  horarios: HorarioWebDto[] = [];
  @ValidateNested() @Type(() => RedesWebDto) redes: RedesWebDto = new RedesWebDto();
  @ValidateNested() @Type(() => SeoWebDto) seo: SeoWebDto = new SeoWebDto();
}

/** PATCH /api/web/productos/:id: publicación de un producto del inventario. */
export class PublicacionProductoDto {
  @IsBoolean({ message: 'publicado debe ser verdadero o falso' }) publicado: boolean;
  @TextoOpcional(120, 'El nombre en la web') nombreWeb: string | null = null;
  @TextoOpcional(1000, 'La descripción en la web') descripcionWeb: string | null = null;
  @IsBoolean({ message: 'mostrarPrecio debe ser verdadero o falso' }) mostrarPrecio: boolean;
}

export class ConsultaProductosWebDto extends ConsultaPaginadaDto {
  @IsIn(['publicados', 'no_publicados', 'todos'], { message: 'El filtro debe ser "publicados", "no_publicados" o "todos"' })
  @IsOptional()
  publicacion?: 'publicados' | 'no_publicados' | 'todos';
}

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

export class PromocionDto {
  @MaxLength(120, { message: 'El título no puede pasar de 120 caracteres' })
  @IsNotEmpty({ message: 'Escribe el título de la promoción' })
  @IsString({ message: 'Escribe el título de la promoción' })
  @Transform(({ value }) => limpiarOpcional(value) ?? '')
  titulo: string;
  @TextoOpcional(1000, 'La descripción') descripcion: string | null = null;
  @TextoOpcional(1000, 'Las condiciones') condiciones: string | null = null;
  @Matches(FECHA, { message: 'La fecha de inicio debe tener el formato AAAA-MM-DD' }) vigenteDesde: string;
  @Matches(FECHA, { message: 'La fecha de fin debe tener el formato AAAA-MM-DD' }) vigenteHasta: string;
  @IsUUID('all', { message: 'La imagen no es válida' }) @IsOptional() imagenId: string | null = null;
  @IsBoolean({ message: 'mostrarCuentaRegresiva debe ser verdadero o falso' }) @IsOptional() mostrarCuentaRegresiva = true;
}

export class ImagenWebDto {
  @TextoOpcional(160, 'El texto alternativo') textoAlternativo: string | null = null;
}

export class PosicionDto {
  @IsIn(['arriba', 'abajo'], { message: 'La dirección debe ser "arriba" o "abajo"' }) direccion: 'arriba' | 'abajo';
}

/** Filtros del catálogo público: ids de los catálogos de la óptica. */
export class ConsultaCatalogoPublicoDto {
  @IsUUID('all', { message: 'La categoría no es válida' }) @IsOptional() categoria?: string;
  @IsUUID('all', { message: 'El tipo no es válido' }) @IsOptional() tipo?: string;
  @IsUUID('all', { message: 'El material no es válido' }) @IsOptional() material?: string;
  @IsUUID('all', { message: 'El color no es válido' }) @IsOptional() color?: string;
  @Matches(/^\d{1,4}$/, { message: 'La página no es válida' }) @IsOptional() pagina?: string;
}
