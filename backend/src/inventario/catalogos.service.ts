import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { Sesion } from '../auth/sesion';
import { registrarAuditoria } from '../comun/auditoria';
import { conUnicidad } from '../comun/errores';
import { condicionEstado, type ConsultaConEstadoDto } from '../comun/estado.dto';
import { paginar, patronContiene, type Pagina } from '../comun/paginacion';
import { BaseDatosService } from '../contexto/base-datos.service';
import { CATALOGOS, type Catalogo, type CategoriaDto, type ConsultaValoresDto, type NombreDto, type ProveedorDto, type ValorCatalogoDto } from './inventario.dto';

export interface Categoria {
  id: string;
  nombre: string;
  controla_stock: boolean;
  activo: boolean;
  cantidad_productos: number;
}
export interface ValorCatalogo {
  id: string;
  catalogo: Catalogo;
  nombre: string;
  activo: boolean;
  cantidad_productos: number;
}
export interface Proveedor {
  id: string;
  nombre: string;
  contacto: string | null;
  telefono: string | null;
  notas: string | null;
  activo: boolean;
  cantidad_productos: number;
}
export interface OpcionesInventario {
  categorias: { id: string; nombre: string; controla_stock: boolean; activo: boolean }[];
  valores: Record<Catalogo, { id: string; nombre: string; activo: boolean }[]>;
  proveedores: { id: string; nombre: string; activo: boolean }[];
  /** Sucursales y campañas de la óptica (filtro de stock y destino de traspasos). */
  sucursales: { id: string; nombre: string; tipo: 'sucursal' | 'campana'; activo: boolean }[];
}

/** Columna de productos que usa cada catálogo (para contar en cuántos productos se usa un valor). */
const USO_VALOR = `(SELECT count(*)::int FROM productos p WHERE p.tipo_montura_id = v.id OR p.material_id = v.id OR p.marca_id = v.id)
  + (SELECT count(DISTINCT x.producto_id)::int FROM variantes x WHERE x.color_id = v.id OR x.talla_id = v.id)`;

/**
 * Catálogos editables del inventario (por óptica, sin valores fijos en la migración):
 * categorías, valores (tipo de montura, material, color, talla, marca) y proveedores.
 * Nada se borra: se desactiva. Un valor desactivado ya no se ofrece, pero los productos
 * que lo usan lo conservan.
 */
@Injectable()
export class CatalogosService {
  constructor(private readonly baseDatos: BaseDatosService) {}

  private get m(): EntityManager {
    return this.baseDatos.manager();
  }

  /** Todo lo necesario para los selectores (formularios y filtros), incluidos los inactivos marcados. */
  async opciones(): Promise<OpcionesInventario> {
    const categorias = await this.m.query('SELECT id, nombre, controla_stock, activo FROM categorias ORDER BY nombre');
    const filas: { id: string; catalogo: Catalogo; nombre: string; activo: boolean }[] = await this.m.query(
      'SELECT id, catalogo, nombre, activo FROM catalogo_valores ORDER BY catalogo, nombre',
    );
    const valores = Object.fromEntries(CATALOGOS.map((c) => [c, [] as { id: string; nombre: string; activo: boolean }[]])) as OpcionesInventario['valores'];
    for (const f of filas) valores[f.catalogo].push({ id: f.id, nombre: f.nombre, activo: f.activo });
    const proveedores = await this.m.query('SELECT id, nombre, activo FROM proveedores ORDER BY nombre');
    const sucursales = await this.m.query('SELECT id, nombre, tipo, activo FROM sucursales ORDER BY tipo, nombre');
    return { categorias, valores, proveedores, sucursales };
  }

  // -------------------------------------------------------------------------
  // Categorías
  // -------------------------------------------------------------------------

  listarCategorias(consulta: ConsultaConEstadoDto): Promise<Pagina<Categoria>> {
    const { condiciones, parametros } = this.filtrosComunes('c', consulta);
    return paginar<Categoria>(this.m, consulta, {
      select: `c.id, c.nombre, c.controla_stock, c.activo,
               (SELECT count(*)::int FROM productos p WHERE p.categoria_id = c.id) AS cantidad_productos`,
      desde: 'categorias c',
      condiciones,
      parametros,
      columnasOrden: { nombre: 'c.nombre', controla_stock: 'c.controla_stock' },
      ordenPorDefecto: { columna: 'nombre', direccion: 'asc' },
      desempate: 'c.id',
    });
  }

  async crearCategoria(sesion: Sesion, datos: CategoriaDto): Promise<Categoria> {
    const [{ id }]: { id: string }[] = await this.unicaCategoria(() =>
      this.m.query(
        `INSERT INTO categorias (organizacion_id, nombre, controla_stock) VALUES ($1, $2, $3) RETURNING id`,
        [sesion.organizacionId, datos.nombre, datos.controlaStock],
      ),
    );
    await registrarAuditoria(this.m, sesion, 'crear', 'categoria', id, { nombre: datos.nombre, controla_stock: datos.controlaStock });
    return this.categoria(id);
  }

  async editarCategoria(sesion: Sesion, id: string, datos: CategoriaDto): Promise<Categoria> {
    const antes = await this.categoria(id, true);
    if (antes.controla_stock && !datos.controlaStock) {
      const [{ n }]: { n: number }[] = await this.m.query(
        `SELECT count(*)::int AS n FROM stock s JOIN variantes v ON v.id = s.variante_id JOIN productos p ON p.id = v.producto_id
          WHERE p.categoria_id = $1 AND s.cantidad > 0`,
        [id],
      );
      if (n > 0) {
        throw new BadRequestException('Hay productos de esta categoría con stock: primero dales salida o ajústalos a 0 para pasarla a "por pedido"');
      }
    }
    await this.unicaCategoria(() =>
      this.m.query('UPDATE categorias SET nombre = $2, controla_stock = $3, actualizado_en = now() WHERE id = $1', [id, datos.nombre, datos.controlaStock]),
    );
    const cambios = diferencias({ nombre: antes.nombre, controla_stock: antes.controla_stock }, { nombre: datos.nombre, controla_stock: datos.controlaStock });
    if (Object.keys(cambios).length) await registrarAuditoria(this.m, sesion, 'editar', 'categoria', id, { cambios });
    return this.categoria(id);
  }

  async estadoCategoria(sesion: Sesion, id: string, activo: boolean): Promise<Categoria> {
    const actual = await this.categoria(id, true);
    if (actual.activo !== activo) {
      await this.m.query('UPDATE categorias SET activo = $2, actualizado_en = now() WHERE id = $1', [id, activo]);
      await registrarAuditoria(this.m, sesion, activo ? 'reactivar' : 'desactivar', 'categoria', id);
    }
    return this.categoria(id);
  }

  private async categoria(id: string, bloquear = false): Promise<Categoria> {
    const [fila]: Categoria[] = await this.m.query(
      `SELECT c.id, c.nombre, c.controla_stock, c.activo,
              (SELECT count(*)::int FROM productos p WHERE p.categoria_id = c.id) AS cantidad_productos
         FROM categorias c WHERE c.id = $1 ${bloquear ? 'FOR UPDATE OF c' : ''}`,
      [id],
    );
    if (!fila) throw new NotFoundException('Categoría no encontrada');
    return fila;
  }

  private unicaCategoria<T>(trabajo: () => Promise<T>) {
    return conUnicidad(trabajo, { uq_categorias_org_nombre: { campo: 'nombre', mensaje: 'Ya existe una categoría con ese nombre' } });
  }

  // -------------------------------------------------------------------------
  // Valores de catálogo (tipo de montura, material, color, talla, marca)
  // -------------------------------------------------------------------------

  listarValores(consulta: ConsultaValoresDto): Promise<Pagina<ValorCatalogo>> {
    const { condiciones, parametros } = this.filtrosComunes('v', consulta);
    parametros.push(consulta.catalogo);
    condiciones.push(`v.catalogo = $${parametros.length}`);
    return paginar<ValorCatalogo>(this.m, consulta, {
      select: `v.id, v.catalogo, v.nombre, v.activo, ${USO_VALOR} AS cantidad_productos`,
      desde: 'catalogo_valores v',
      condiciones,
      parametros,
      columnasOrden: { nombre: 'v.nombre' },
      ordenPorDefecto: { columna: 'nombre', direccion: 'asc' },
      desempate: 'v.id',
    });
  }

  async crearValor(sesion: Sesion, datos: ValorCatalogoDto): Promise<ValorCatalogo> {
    const [{ id }]: { id: string }[] = await this.unicoValor(() =>
      this.m.query(`INSERT INTO catalogo_valores (organizacion_id, catalogo, nombre) VALUES ($1, $2, $3) RETURNING id`, [
        sesion.organizacionId,
        datos.catalogo,
        datos.nombre,
      ]),
    );
    await registrarAuditoria(this.m, sesion, 'crear', 'catalogo_valor', id, { catalogo: datos.catalogo, nombre: datos.nombre });
    return this.valor(id);
  }

  async editarValor(sesion: Sesion, id: string, datos: NombreDto): Promise<ValorCatalogo> {
    const antes = await this.valor(id, true);
    if (antes.nombre !== datos.nombre) {
      await this.unicoValor(() => this.m.query('UPDATE catalogo_valores SET nombre = $2, actualizado_en = now() WHERE id = $1', [id, datos.nombre]));
      await registrarAuditoria(this.m, sesion, 'editar', 'catalogo_valor', id, {
        catalogo: antes.catalogo,
        cambios: { nombre: { antes: antes.nombre, despues: datos.nombre } },
      });
    }
    return this.valor(id);
  }

  async estadoValor(sesion: Sesion, id: string, activo: boolean): Promise<ValorCatalogo> {
    const actual = await this.valor(id, true);
    if (actual.activo !== activo) {
      await this.m.query('UPDATE catalogo_valores SET activo = $2, actualizado_en = now() WHERE id = $1', [id, activo]);
      await registrarAuditoria(this.m, sesion, activo ? 'reactivar' : 'desactivar', 'catalogo_valor', id, { catalogo: actual.catalogo });
    }
    return this.valor(id);
  }

  private async valor(id: string, bloquear = false): Promise<ValorCatalogo> {
    const [fila]: ValorCatalogo[] = await this.m.query(
      `SELECT v.id, v.catalogo, v.nombre, v.activo, ${USO_VALOR} AS cantidad_productos
         FROM catalogo_valores v WHERE v.id = $1 ${bloquear ? 'FOR UPDATE OF v' : ''}`,
      [id],
    );
    if (!fila) throw new NotFoundException('Valor no encontrado');
    return fila;
  }

  private unicoValor<T>(trabajo: () => Promise<T>) {
    return conUnicidad(trabajo, { uq_catalogo_valores_nombre: { campo: 'nombre', mensaje: 'Ese valor ya existe en el catálogo' } });
  }

  // -------------------------------------------------------------------------
  // Proveedores
  // -------------------------------------------------------------------------

  listarProveedores(consulta: ConsultaConEstadoDto): Promise<Pagina<Proveedor>> {
    const { condiciones, parametros } = this.filtrosComunes('pr', consulta, ['pr.contacto', 'pr.telefono']);
    return paginar<Proveedor>(this.m, consulta, {
      select: `pr.id, pr.nombre, pr.contacto, pr.telefono, pr.notas, pr.activo,
               (SELECT count(*)::int FROM productos p WHERE p.proveedor_id = pr.id) AS cantidad_productos`,
      desde: 'proveedores pr',
      condiciones,
      parametros,
      columnasOrden: { nombre: 'pr.nombre' },
      ordenPorDefecto: { columna: 'nombre', direccion: 'asc' },
      desempate: 'pr.id',
    });
  }

  async crearProveedor(sesion: Sesion, datos: ProveedorDto): Promise<Proveedor> {
    const [{ id }]: { id: string }[] = await this.unicoProveedor(() =>
      this.m.query(
        `INSERT INTO proveedores (organizacion_id, nombre, contacto, telefono, notas) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [sesion.organizacionId, datos.nombre, datos.contacto ?? null, datos.telefono ?? null, datos.notas ?? null],
      ),
    );
    await registrarAuditoria(this.m, sesion, 'crear', 'proveedor', id, { nombre: datos.nombre });
    return this.proveedor(id);
  }

  async editarProveedor(sesion: Sesion, id: string, datos: ProveedorDto): Promise<Proveedor> {
    const antes = await this.proveedor(id, true);
    const nuevos = { nombre: datos.nombre, contacto: datos.contacto ?? null, telefono: datos.telefono ?? null, notas: datos.notas ?? null };
    await this.unicoProveedor(() =>
      this.m.query('UPDATE proveedores SET nombre = $2, contacto = $3, telefono = $4, notas = $5, actualizado_en = now() WHERE id = $1', [
        id,
        nuevos.nombre,
        nuevos.contacto,
        nuevos.telefono,
        nuevos.notas,
      ]),
    );
    const cambios = diferencias({ nombre: antes.nombre, contacto: antes.contacto, telefono: antes.telefono, notas: antes.notas }, nuevos);
    if (Object.keys(cambios).length) await registrarAuditoria(this.m, sesion, 'editar', 'proveedor', id, { cambios });
    return this.proveedor(id);
  }

  async estadoProveedor(sesion: Sesion, id: string, activo: boolean): Promise<Proveedor> {
    const actual = await this.proveedor(id, true);
    if (actual.activo !== activo) {
      await this.m.query('UPDATE proveedores SET activo = $2, actualizado_en = now() WHERE id = $1', [id, activo]);
      await registrarAuditoria(this.m, sesion, activo ? 'reactivar' : 'desactivar', 'proveedor', id);
    }
    return this.proveedor(id);
  }

  private async proveedor(id: string, bloquear = false): Promise<Proveedor> {
    const [fila]: Proveedor[] = await this.m.query(
      `SELECT pr.id, pr.nombre, pr.contacto, pr.telefono, pr.notas, pr.activo,
              (SELECT count(*)::int FROM productos p WHERE p.proveedor_id = pr.id) AS cantidad_productos
         FROM proveedores pr WHERE pr.id = $1 ${bloquear ? 'FOR UPDATE OF pr' : ''}`,
      [id],
    );
    if (!fila) throw new NotFoundException('Proveedor no encontrado');
    return fila;
  }

  private unicoProveedor<T>(trabajo: () => Promise<T>) {
    return conUnicidad(trabajo, { uq_proveedores_org_nombre: { campo: 'nombre', mensaje: 'Ya existe un proveedor con ese nombre' } });
  }

  // -------------------------------------------------------------------------

  /** Estado y búsqueda (sin tildes) sobre el nombre y, si se indican, otras columnas. */
  private filtrosComunes(alias: string, consulta: ConsultaConEstadoDto, otras: string[] = []) {
    const condiciones: string[] = [];
    const parametros: unknown[] = [];
    const estado = condicionEstado(`${alias}.activo`, consulta.estado);
    if (estado) condiciones.push(estado);
    if (consulta.busqueda) {
      parametros.push(patronContiene(consulta.busqueda));
      const columnas = [`${alias}.nombre`, ...otras].map((c) => `sin_tildes(coalesce(${c}, '')) LIKE sin_tildes($${parametros.length})`);
      condiciones.push(`(${columnas.join(' OR ')})`);
    }
    return { condiciones, parametros };
  }
}

/** Campos que cambiaron: { campo: { antes, despues } }. */
export function diferencias(antes: Record<string, unknown>, despues: Record<string, unknown>) {
  const cambios: Record<string, { antes: unknown; despues: unknown }> = {};
  for (const [clave, valor] of Object.entries(despues)) {
    if (antes[clave] !== valor) cambios[clave] = { antes: antes[clave], despues: valor };
  }
  return cambios;
}
