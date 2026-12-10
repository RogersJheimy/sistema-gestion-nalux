import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { EntityManager } from 'typeorm';
import type { Sesion } from '../auth/sesion';
import { errorDeCampo, errorPostgres } from '../comun/errores';
import { paginar, type Pagina } from '../comun/paginacion';
import { BaseDatosService } from '../contexto/base-datos.service';
import { zonaHoraria } from '../auth/sucursales';
import type { ConsultaMovimientosDto, MovimientoDto } from './inventario.dto';

export interface Movimiento {
  id: string;
  creado_en: string;
  tipo: 'entrada' | 'salida' | 'ajuste' | 'traspaso_salida' | 'traspaso_entrada';
  cantidad: number;
  stock_resultante: number | null;
  motivo: string | null;
  traspaso_id: string | null;
  variante_id: string;
  codigo_interno: string;
  producto_id: string;
  codigo_modelo: string;
  descripcion: string;
  color: string | null;
  talla: string | null;
  sucursal_id: string;
  sucursal: string;
  usuario: string;
}

export interface ResultadoMovimiento {
  movimientos: Movimiento[];
}

const SELECT = `m.id, m.creado_en, m.tipo, m.cantidad, m.stock_resultante, m.motivo, m.traspaso_id,
  m.variante_id, v.codigo_interno, p.id AS producto_id, p.codigo_modelo, p.descripcion,
  co.nombre AS color, ta.nombre AS talla, m.sucursal_id, su.nombre AS sucursal, u.nombre_completo AS usuario`;
const DESDE = `movimientos_stock m
  JOIN variantes v ON v.id = m.variante_id
  JOIN productos p ON p.id = v.producto_id
  LEFT JOIN catalogo_valores co ON co.id = v.color_id
  LEFT JOIN catalogo_valores ta ON ta.id = v.talla_id
  JOIN sucursales su ON su.id = m.sucursal_id
  JOIN usuarios u ON u.id = m.usuario_id`;

/**
 * Movimientos de stock: la ÚNICA forma de cambiar el stock. Cada movimiento se inserta en
 * movimientos_stock y el trigger de V006 actualiza la tabla stock en la misma transacción.
 * Los movimientos no se editan ni se borran (nalux_app solo tiene SELECT e INSERT):
 * un error se corrige con otro movimiento.
 */
@Injectable()
export class MovimientosService {
  constructor(private readonly baseDatos: BaseDatosService) {}

  private get m(): EntityManager {
    return this.baseDatos.manager();
  }

  listar(consulta: ConsultaMovimientosDto): Promise<Pagina<Movimiento>> {
    const condiciones: string[] = [];
    const parametros: unknown[] = [];
    const filtro = (valor: unknown, sql: (n: number) => string) => {
      if (valor === undefined || valor === null || valor === '') return;
      parametros.push(valor);
      condiciones.push(sql(parametros.length));
    };
    filtro(consulta.varianteId, (n) => `m.variante_id = $${n}`);
    filtro(consulta.productoId, (n) => `v.producto_id = $${n}`);
    filtro(consulta.sucursalId, (n) => `m.sucursal_id = $${n}`);
    filtro(consulta.tipo, (n) => `m.tipo = $${n}`);
    if (consulta.desde || consulta.hasta) {
      parametros.push(zonaHoraria());
      const zona = `$${parametros.length}`;
      filtro(consulta.desde, (n) => `m.creado_en >= ($${n}::date)::timestamp AT TIME ZONE ${zona}`);
      filtro(consulta.hasta, (n) => `m.creado_en < ($${n}::date + 1)::timestamp AT TIME ZONE ${zona}`);
    }
    if (consulta.busqueda) {
      parametros.push(`%${consulta.busqueda.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
      const n = parametros.length;
      condiciones.push(
        `(sin_tildes(v.codigo_interno || ' ' || p.codigo_modelo || ' ' || p.descripcion || ' ' || coalesce(m.motivo, '')) LIKE sin_tildes($${n}))`,
      );
    }
    return paginar<Movimiento>(this.m, consulta, {
      select: SELECT,
      desde: DESDE,
      condiciones,
      parametros,
      columnasOrden: { creado_en: 'm.creado_en', tipo: 'm.tipo', sucursal: 'su.nombre', codigo_interno: 'v.codigo_interno' },
      ordenPorDefecto: { columna: 'creado_en', direccion: 'desc' },
      desempate: 'm.id',
    });
  }

  /**
   * Registra un movimiento en la sucursal activa.
   * - entrada / salida: unidades que entran o salen.
   * - ajuste: la cantidad CONTADA; se guarda la diferencia con el stock actual.
   * - traspaso: sale de la sucursal activa y entra en la de destino (dos filas, mismo traspaso_id).
   * Sin stock negativo (D1): una salida mayor que el stock → 400 con el stock disponible.
   */
  async registrar(sesion: Sesion, datos: MovimientoDto): Promise<ResultadoMovimiento> {
    const sucursal = sesion.sucursalId!;
    const [variante]: { activo: boolean; controla_stock: boolean; producto_activo: boolean }[] = await this.m.query(
      `SELECT v.activo, p.activo AS producto_activo, c.controla_stock
         FROM variantes v JOIN productos p ON p.id = v.producto_id JOIN categorias c ON c.id = p.categoria_id
        WHERE v.id = $1`,
      [datos.varianteId],
    );
    if (!variante) throw errorDeCampo('varianteId', 'El producto no existe');
    if (!variante.controla_stock) throw errorDeCampo('varianteId', 'Este producto es por pedido: no lleva stock');
    if ((!variante.activo || !variante.producto_activo) && datos.tipo === 'entrada') {
      throw errorDeCampo('varianteId', 'El producto está desactivado: reactívalo para darle entrada');
    }
    if (datos.tipo !== 'ajuste' && datos.cantidad < 1) throw errorDeCampo('cantidad', 'La cantidad debe ser 1 o más');
    if ((datos.tipo === 'salida' || datos.tipo === 'ajuste') && !datos.motivo) {
      throw errorDeCampo('motivo', datos.tipo === 'salida' ? 'Indica el motivo de la salida' : 'Indica el motivo del ajuste');
    }
    if (datos.tipo !== 'traspaso' && datos.sucursalDestinoId) {
      throw errorDeCampo('sucursalDestinoId', 'La sucursal de destino solo se indica en un traspaso');
    }

    // Un traspaso bloquea origen y destino en un orden fijo (por id de sucursal): dos traspasos
    // cruzados A→B y B→A ya no se interbloquean (revisión general A1).
    const destinoTraspaso = datos.tipo === 'traspaso' ? datos.sucursalDestinoId : null;
    if (destinoTraspaso && destinoTraspaso.toLowerCase() < sucursal.toLowerCase()) {
      await this.comprobarDestino(destinoTraspaso);
      await this.bloquear(datos.varianteId, destinoTraspaso);
    }
    const disponible = await this.bloquear(datos.varianteId, sucursal);
    const filas: { tipo: Movimiento['tipo']; cantidad: number; sucursal: string; traspaso: string | null }[] = [];
    if (datos.tipo === 'entrada') {
      filas.push({ tipo: 'entrada', cantidad: datos.cantidad, sucursal, traspaso: null });
    } else if (datos.tipo === 'salida') {
      if (datos.cantidad > disponible) throw this.sinStock(disponible);
      filas.push({ tipo: 'salida', cantidad: -datos.cantidad, sucursal, traspaso: null });
    } else if (datos.tipo === 'ajuste') {
      const diferencia = datos.cantidad - disponible;
      if (diferencia === 0) throw errorDeCampo('cantidad', `El stock ya es ${disponible}: no hay nada que ajustar`);
      filas.push({ tipo: 'ajuste', cantidad: diferencia, sucursal, traspaso: null });
    } else {
      const destino = datos.sucursalDestinoId;
      if (!destino) throw errorDeCampo('sucursalDestinoId', 'Elige la sucursal o campaña de destino');
      if (destino === sucursal) throw errorDeCampo('sucursalDestinoId', 'El destino debe ser otra sucursal o campaña');
      await this.comprobarDestino(destino);
      if (datos.cantidad > disponible) throw this.sinStock(disponible);
      if (destino.toLowerCase() > sucursal.toLowerCase()) await this.bloquear(datos.varianteId, destino);
      const traspaso = randomUUID();
      filas.push({ tipo: 'traspaso_salida', cantidad: -datos.cantidad, sucursal, traspaso });
      filas.push({ tipo: 'traspaso_entrada', cantidad: datos.cantidad, sucursal: destino, traspaso });
    }

    const ids: string[] = [];
    for (const f of filas) {
      try {
        const [{ id }]: { id: string }[] = await this.m.query(
          `INSERT INTO movimientos_stock (organizacion_id, variante_id, sucursal_id, tipo, cantidad, motivo, traspaso_id, usuario_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
          [sesion.organizacionId, datos.varianteId, f.sucursal, f.tipo, f.cantidad, datos.motivo ?? null, f.traspaso, sesion.usuarioId],
        );
        ids.push(id);
      } catch (e) {
        // Red de seguridad: el CHECK de stock (no negativo) y el trigger (categoría por pedido).
        const { codigo, restriccion } = errorPostgres(e);
        if (codigo === '23514' && restriccion === 'ck_stock_no_negativo') throw this.sinStock(null);
        if (codigo === 'NX001') throw errorDeCampo('varianteId', 'Este producto es por pedido: no lleva stock');
        throw e;
      }
    }
    const movimientos: Movimiento[] = await this.m.query(`SELECT ${SELECT} FROM ${DESDE} WHERE m.id = ANY($1::uuid[]) ORDER BY m.cantidad`, [ids]);
    return { movimientos };
  }

  private async comprobarDestino(destino: string): Promise<void> {
    const [suc]: { activo: boolean }[] = await this.m.query('SELECT activo FROM sucursales WHERE id = $1', [destino]);
    if (!suc) throw errorDeCampo('sucursalDestinoId', 'La sucursal de destino no existe');
    if (!suc.activo) throw errorDeCampo('sucursalDestinoId', 'La sucursal de destino está desactivada');
  }

  private async bloquear(variante: string, sucursal: string): Promise<number> {
    const [{ cantidad }]: { cantidad: number }[] = await this.m.query('SELECT bloquear_stock($1, $2) AS cantidad', [variante, sucursal]);
    if (cantidad === null) throw new NotFoundException('Producto no encontrado');
    return cantidad;
  }

  private sinStock(disponible: number | null) {
    return new BadRequestException({
      statusCode: 400,
      error: 'Stock insuficiente',
      message: disponible === null ? 'No hay stock suficiente' : `No hay stock suficiente: en esta sucursal hay ${disponible}`,
      errores: [{ campo: 'cantidad', mensajes: [disponible === null ? 'No hay stock suficiente' : `Disponible: ${disponible}`] }],
    });
  }
}
