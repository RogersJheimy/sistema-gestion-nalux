import { Injectable, NotFoundException } from '@nestjs/common';
import { instanceToPlain } from 'class-transformer';
import type { EntityManager } from 'typeorm';
import type { Sesion } from '../auth/sesion';
import { registrarAuditoria } from '../comun/auditoria';
import { errorDeCampo } from '../comun/errores';
import { paginar, patronContiene } from '../comun/paginacion';
import { BaseDatosService } from '../contexto/base-datos.service';
import { ImagenesWebService, primeraFila } from './imagenes-web.service';
import { ContenidoWebDto, ConsultaProductosWebDto, PromocionDto, PublicacionProductoDto } from './web.dto';

/** Contenido vacío: lo que la web muestra como marcador hasta que la óptica escriba lo suyo. */
export function contenidoVacio(): Record<string, unknown> {
  return instanceToPlain(new ContenidoWebDto());
}

export interface PromocionAdmin {
  id: string;
  titulo: string;
  descripcion: string | null;
  condiciones: string | null;
  vigenteDesde: string;
  vigenteHasta: string;
  imagenId: string | null;
  mostrarCuentaRegresiva: boolean;
  activo: boolean;
  estadoVigencia: 'vigente' | 'programada' | 'terminada';
}

const COLUMNAS_PROMOCION = `id, titulo, descripcion, condiciones,
  to_char(vigente_desde, 'YYYY-MM-DD') AS "vigenteDesde", to_char(vigente_hasta, 'YYYY-MM-DD') AS "vigenteHasta",
  imagen_id AS "imagenId", mostrar_cuenta_regresiva AS "mostrarCuentaRegresiva", activo,
  CASE WHEN vigente_hasta < $1::date THEN 'terminada' WHEN vigente_desde > $1::date THEN 'programada' ELSE 'vigente' END AS "estadoVigencia"`;

/**
 * Administración de la web (permiso web.administrar): contenido institucional, publicación de
 * productos del inventario y promociones. Todo dentro del contexto de la óptica de la sesión.
 */
@Injectable()
export class WebService {
  constructor(
    private readonly baseDatos: BaseDatosService,
    private readonly imagenes: ImagenesWebService,
  ) {}

  private get m(): EntityManager {
    return this.baseDatos.manager();
  }

  // ---------- Contenido ----------

  async contenido(): Promise<{ contenido: Record<string, unknown>; actualizadoEn: string | null; imagenes: unknown[] }> {
    const [fila]: { contenido: Record<string, unknown>; actualizado_en: string }[] = await this.m.query(
      'SELECT contenido, actualizado_en FROM web_contenido',
    );
    return {
      contenido: { ...contenidoVacio(), ...(fila?.contenido ?? {}) },
      actualizadoEn: fila?.actualizado_en ?? null,
      imagenes: await this.imagenes.listarInstitucionales(),
    };
  }

  async guardarContenido(sesion: Sesion, dto: ContenidoWebDto) {
    await this.imagenes.exigirInstitucional(dto.heroe.imagenId, 'heroe.imagenId');
    await this.imagenes.exigirInstitucional(dto.nosotros.imagenId, 'nosotros.imagenId');
    await this.imagenes.exigirInstitucional(dto.catalogo.imagenId, 'catalogo.imagenId');
    const contenido = instanceToPlain(dto);
    await this.m.query(
      `INSERT INTO web_contenido (organizacion_id, contenido, actualizado_por)
       VALUES ($1, $2, $3)
       ON CONFLICT (organizacion_id) DO UPDATE SET contenido = EXCLUDED.contenido, actualizado_en = now(), actualizado_por = EXCLUDED.actualizado_por`,
      [sesion.organizacionId, contenido, sesion.usuarioId],
    );
    // Sin textos en la auditoría: solo qué secciones tienen datos.
    const conDatos = Object.entries(contenido)
      .filter(([, v]) => (Array.isArray(v) ? v.length > 0 : Object.values(v as object).some((x) => x !== null)))
      .map(([k]) => k);
    await registrarAuditoria(this.m, sesion, 'editar_contenido', 'web', sesion.organizacionId, { secciones: conDatos });
    return this.contenido();
  }

  // ---------- Productos ----------

  async productos(consulta: ConsultaProductosWebDto) {
    const condiciones: string[] = ['p.activo'];
    const parametros: unknown[] = [];
    if (consulta.busqueda) {
      parametros.push(patronContiene(consulta.busqueda));
      condiciones.push(`(p.codigo_modelo ILIKE $${parametros.length} OR p.descripcion ILIKE $${parametros.length} OR p.nombre_web ILIKE $${parametros.length})`);
    }
    const publicacion = consulta.publicacion ?? 'todos';
    if (publicacion === 'publicados') condiciones.push('p.publicado_web');
    if (publicacion === 'no_publicados') condiciones.push('NOT p.publicado_web');
    return paginar(this.m, consulta, {
      select: `p.id, p.codigo_modelo AS "codigoModelo", p.descripcion, c.nombre AS categoria,
        p.publicado_web AS publicado, p.nombre_web AS "nombreWeb", p.mostrar_precio_web AS "mostrarPrecio",
        (SELECT count(*)::int FROM web_imagenes w WHERE w.producto_id = p.id AND w.activo) AS fotos,
        (SELECT w.id FROM web_imagenes w WHERE w.producto_id = p.id AND w.activo ORDER BY w.posicion, w.creado_en LIMIT 1) AS "portadaId"`,
      desde: 'productos p JOIN categorias c ON c.organizacion_id = p.organizacion_id AND c.id = p.categoria_id',
      condiciones,
      parametros,
      columnasOrden: { codigoModelo: 'p.codigo_modelo', descripcion: 'p.descripcion', categoria: 'c.nombre', publicado: 'p.publicado_web' },
      ordenPorDefecto: { columna: 'descripcion', direccion: 'asc' },
      desempate: 'p.id',
    });
  }

  /** Publicación de un producto (para su ficha de Inventario): datos web y fotos. */
  async publicacion(productoId: string) {
    const [p]: Record<string, unknown>[] = await this.m.query(
      `SELECT p.id, p.publicado_web AS publicado, p.nombre_web AS "nombreWeb", p.descripcion_web AS "descripcionWeb",
              p.mostrar_precio_web AS "mostrarPrecio", p.activo,
              (SELECT min(v.precio_venta) FROM variantes v WHERE v.producto_id = p.id AND v.activo) AS "precioDesde",
              (SELECT max(v.precio_venta) FROM variantes v WHERE v.producto_id = p.id AND v.activo) AS "precioHasta"
         FROM productos p WHERE p.id = $1`,
      [productoId],
    );
    if (!p) throw new NotFoundException('Producto no encontrado');
    return {
      ...p,
      precioDesde: p.precioDesde === null ? null : Number(p.precioDesde),
      precioHasta: p.precioHasta === null ? null : Number(p.precioHasta),
      fotos: await this.imagenes.listarDeProducto(productoId),
    };
  }

  async guardarPublicacion(sesion: Sesion, productoId: string, dto: PublicacionProductoDto) {
    const [antes]: { publicado_web: boolean; activo: boolean }[] = await this.m.query(
      'SELECT publicado_web, activo FROM productos WHERE id = $1',
      [productoId],
    );
    if (!antes) throw new NotFoundException('Producto no encontrado');
    if (dto.publicado && !antes.activo) throw errorDeCampo('publicado', 'Un producto desactivado no se puede publicar');
    await this.m.query(
      `UPDATE productos SET publicado_web = $2, nombre_web = $3, descripcion_web = $4, mostrar_precio_web = $5, actualizado_en = now()
        WHERE id = $1`,
      [productoId, dto.publicado, dto.nombreWeb, dto.descripcionWeb, dto.mostrarPrecio],
    );
    const accion = dto.publicado === antes.publicado_web ? 'editar_publicacion' : dto.publicado ? 'publicar' : 'despublicar';
    await registrarAuditoria(this.m, sesion, accion, 'producto', productoId, { mostrar_precio: dto.mostrarPrecio });
    return this.publicacion(productoId);
  }

  // ---------- Promociones ----------

  async promociones(hoy: string): Promise<PromocionAdmin[]> {
    return this.m.query(
      `SELECT ${COLUMNAS_PROMOCION} FROM promociones
        ORDER BY activo DESC, (vigente_hasta < $1::date), vigente_desde DESC, titulo`,
      [hoy],
    );
  }

  async crearPromocion(sesion: Sesion, dto: PromocionDto, hoy: string): Promise<PromocionAdmin> {
    await this.validarPromocion(dto);
    const [{ id }]: { id: string }[] = await this.m.query(
      `INSERT INTO promociones (organizacion_id, titulo, descripcion, condiciones, vigente_desde, vigente_hasta, imagen_id, mostrar_cuenta_regresiva, creado_por)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
      [sesion.organizacionId, dto.titulo, dto.descripcion, dto.condiciones, dto.vigenteDesde, dto.vigenteHasta, dto.imagenId, dto.mostrarCuentaRegresiva, sesion.usuarioId],
    );
    await registrarAuditoria(this.m, sesion, 'crear', 'promocion', id, { desde: dto.vigenteDesde, hasta: dto.vigenteHasta });
    return this.promocion(id, hoy);
  }

  async editarPromocion(sesion: Sesion, id: string, dto: PromocionDto, hoy: string): Promise<PromocionAdmin> {
    await this.validarPromocion(dto);
    const fila = primeraFila(
      await this.m.query(
        `UPDATE promociones SET titulo = $2, descripcion = $3, condiciones = $4, vigente_desde = $5, vigente_hasta = $6,
                imagen_id = $7, mostrar_cuenta_regresiva = $8, actualizado_en = now()
          WHERE id = $1 RETURNING id`,
        [id, dto.titulo, dto.descripcion, dto.condiciones, dto.vigenteDesde, dto.vigenteHasta, dto.imagenId, dto.mostrarCuentaRegresiva],
      ),
    );
    if (!fila) throw new NotFoundException('Promoción no encontrada');
    await registrarAuditoria(this.m, sesion, 'editar', 'promocion', id, { desde: dto.vigenteDesde, hasta: dto.vigenteHasta });
    return this.promocion(id, hoy);
  }

  async estadoPromocion(sesion: Sesion, id: string, activo: boolean, hoy: string): Promise<PromocionAdmin> {
    const fila = primeraFila(
      await this.m.query('UPDATE promociones SET activo = $2, actualizado_en = now() WHERE id = $1 RETURNING id', [id, activo]),
    );
    if (!fila) throw new NotFoundException('Promoción no encontrada');
    await registrarAuditoria(this.m, sesion, activo ? 'reactivar' : 'desactivar', 'promocion', id);
    return this.promocion(id, hoy);
  }

  private async promocion(id: string, hoy: string): Promise<PromocionAdmin> {
    const [p]: PromocionAdmin[] = await this.m.query(`SELECT ${COLUMNAS_PROMOCION} FROM promociones WHERE id = $2`, [hoy, id]);
    if (!p) throw new NotFoundException('Promoción no encontrada');
    return p;
  }

  private async validarPromocion(dto: PromocionDto): Promise<void> {
    if (!fechaReal(dto.vigenteDesde)) throw errorDeCampo('vigenteDesde', 'La fecha de inicio no existe');
    if (!fechaReal(dto.vigenteHasta)) throw errorDeCampo('vigenteHasta', 'La fecha de fin no existe');
    if (dto.vigenteHasta < dto.vigenteDesde) throw errorDeCampo('vigenteHasta', 'La fecha de fin no puede ser anterior a la de inicio');
    await this.imagenes.exigirInstitucional(dto.imagenId, 'imagenId');
  }
}

function fechaReal(f: string): boolean {
  const d = new Date(`${f}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === f;
}
