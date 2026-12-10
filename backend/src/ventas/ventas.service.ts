import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { Sesion } from '../auth/sesion';
import { zonaHoraria } from '../auth/sucursales';
import { registrarAuditoria } from '../comun/auditoria';
import { siguienteContador } from '../comun/contadores';
import { errorDeCampo, errorPostgres, prohibido } from '../comun/errores';
import { paginar, patronContiene, type Pagina } from '../comun/paginacion';
import { tienePermiso } from '../comun/permisos';
import { CotizadorService, type OjoCotizado } from '../cotizador/cotizador.service';
import { numero } from '../cotizador/materiales.service';
import { BaseDatosService } from '../contexto/base-datos.service';
import { OrdenesService } from './ordenes.service';
import type { AnularVentaDto, ConsultaVentasDto, LineaVentaDto, PagoDto, VentaDto } from './ventas.dto';

export type TipoLinea = 'producto' | 'por_pedido' | 'cristal' | 'servicio';

export interface VentaListado {
  id: string;
  numero: string;
  creado_en: string;
  estado: 'vigente' | 'anulada';
  sucursal: string;
  paciente_id: string | null;
  paciente: string | null;
  vendedor: string;
  total: number;
  pagado: number;
  saldo: number;
}

export interface LineaVenta {
  id: string;
  orden: number;
  tipo: TipoLinea;
  descripcion: string;
  cantidad: number;
  precio_unitario: number;
  subtotal: number;
  variante_id: string | null;
  codigo_interno: string | null;
  material_id: string | null;
  ojo: 'OD' | 'OI' | null;
  esfera: number | null;
  cilindro: number | null;
  eje: number | null;
  medida_id: string | null;
}

export interface PagoVenta {
  id: string;
  tipo: 'pago' | 'reversion';
  monto: number;
  medio_pago: string;
  sucursal: string;
  usuario: string;
  creado_en: string;
  pago_revertido_id: string | null;
}

export interface FichaVenta {
  id: string;
  numero: string;
  creado_en: string;
  estado: 'vigente' | 'anulada';
  sucursal: { id: string; nombre: string };
  paciente: { id: string; nombre: string; tipo: string } | null;
  vendedor: { id: string; nombre: string };
  total: number;
  pagado: number;
  saldo: number;
  anulacion: { motivo: string; en: string; por: string } | null;
  lineas: LineaVenta[];
  pagos: PagoVenta[];
  /** Orden de trabajo (solo ventas con cristales, H8 parte B). */
  orden: { id: string; numero: string } | null;
}

/** Línea ya resuelta por el servidor, lista para guardar. */
interface LineaResuelta {
  tipo: TipoLinea;
  descripcion: string;
  cantidad: number;
  /** En centavos, para sumar sin errores de coma flotante. */
  centavos: number;
  varianteId?: string;
  materialId?: string;
  tarifaId?: string;
  ojo?: 'OD' | 'OI';
  esfera?: number | null;
  cilindro?: number | null;
  eje?: number | null;
  medidaId?: string | null;
}

const aCentavos = (monto: string | number) => Math.round(Number(String(monto).replace(',', '.')) * 100);
const deCentavos = (c: number) => (c / 100).toFixed(2);
export const bolivianos = (c: number) => `Bs ${deCentavos(c)}`;

const NOMBRE_USUARIO = (alias: string) => `${alias}.nombre_completo`;

/**
 * Ventas y pagos (H8, parte A). Decisiones aprobadas por Roger (08/12/2026), pendientes de
 * validar con la dueña:
 * - D1 (opción A): precio FIJO. Producto = precio de venta de la variante; cristal = tarifa
 *   vigente del material para la medida de cada ojo. Solo el servicio lleva precio libre.
 *   Sin descuentos (la política no está definida).
 * - D2: el cristal va en una línea por ojo; el total de la venta es la suma de sus líneas.
 * - D3: se anula la venta entera (devuelve el stock y revierte cada pago); no se anulan pagos sueltos.
 * - Sin anticipo mínimo (pendiente de la dueña): el anticipo puede ser 0, nunca más que el total.
 * - Quien no es administrador general ve y cobra solo las ventas de sus sucursales.
 * Nada se borra: ventas, líneas y pagos solo se insertan; la anulación agrega filas.
 */
@Injectable()
export class VentasService {
  constructor(
    private readonly baseDatos: BaseDatosService,
    private readonly cotizador: CotizadorService,
    private readonly ordenes: OrdenesService,
  ) {}

  private get m(): EntityManager {
    return this.baseDatos.manager();
  }

  /** Condición de visibilidad por sucursal (los administradores generales ven toda la óptica). */
  private visibles(sesion: Sesion, parametros: unknown[], alias = 'v'): string | null {
    if (sesion.esAdministradorGeneral) return null;
    parametros.push(sesion.usuarioId);
    return `${alias}.sucursal_id IN (SELECT us.sucursal_id FROM usuario_sucursales us WHERE us.usuario_id = $${parametros.length})`;
  }

  // -------------------------------------------------------------------------
  // Listado y ficha
  // -------------------------------------------------------------------------

  listar(sesion: Sesion, consulta: ConsultaVentasDto): Promise<Pagina<VentaListado>> {
    const condiciones: string[] = [];
    const parametros: unknown[] = [];
    const visibles = this.visibles(sesion, parametros);
    if (visibles) condiciones.push(visibles);
    const estado = consulta.estado ?? 'todas';
    if (estado === 'vigentes') condiciones.push(`v.estado = 'vigente'`);
    if (estado === 'anuladas') condiciones.push(`v.estado = 'anulada'`);
    if (consulta.saldo === 'con_saldo') condiciones.push(`v.estado = 'vigente' AND v.total > coalesce(pg.pagado, 0)`);
    if (consulta.saldo === 'pagadas') condiciones.push(`v.estado = 'vigente' AND v.total <= coalesce(pg.pagado, 0)`);
    if (consulta.sucursalId) {
      parametros.push(consulta.sucursalId);
      condiciones.push(`v.sucursal_id = $${parametros.length}`);
    }
    if (consulta.pacienteId) {
      parametros.push(consulta.pacienteId);
      condiciones.push(`v.paciente_id = $${parametros.length}`);
    }
    if (consulta.desde || consulta.hasta) {
      parametros.push(zonaHoraria());
      const zona = `$${parametros.length}`;
      if (consulta.desde) {
        parametros.push(consulta.desde);
        condiciones.push(`(v.creado_en AT TIME ZONE ${zona})::date >= $${parametros.length}::date`);
      }
      if (consulta.hasta) {
        parametros.push(consulta.hasta);
        condiciones.push(`(v.creado_en AT TIME ZONE ${zona})::date <= $${parametros.length}::date`);
      }
    }
    if (consulta.busqueda) {
      // Cada palabra debe aparecer en el número o en el nombre del paciente (sin tildes).
      for (const palabra of consulta.busqueda.split(/\s+/).filter(Boolean)) {
        parametros.push(patronContiene(palabra));
        const p = `$${parametros.length}`;
        condiciones.push(`(v.numero ILIKE ${p} OR sin_tildes(coalesce(pa.nombres || ' ' || pa.apellidos, '')) LIKE sin_tildes(lower(${p})))`);
      }
    }
    return paginar<VentaListado>(this.m, consulta, {
      select: `v.id, v.numero, v.creado_en, v.estado, s.nombre AS sucursal, v.paciente_id,
               CASE WHEN pa.id IS NULL THEN NULL ELSE pa.nombres || ' ' || pa.apellidos END AS paciente,
               ${NOMBRE_USUARIO('u')} AS vendedor, v.total::float8 AS total,
               coalesce(pg.pagado, 0)::float8 AS pagado,
               CASE WHEN v.estado = 'anulada' THEN 0 ELSE (v.total - coalesce(pg.pagado, 0)) END::float8 AS saldo`,
      desde: `ventas v
              JOIN sucursales s ON s.organizacion_id = v.organizacion_id AND s.id = v.sucursal_id
              JOIN usuarios u ON u.organizacion_id = v.organizacion_id AND u.id = v.vendedor_id
              LEFT JOIN pacientes pa ON pa.organizacion_id = v.organizacion_id AND pa.id = v.paciente_id
              LEFT JOIN (SELECT venta_id, sum(monto) AS pagado FROM pagos GROUP BY venta_id) pg ON pg.venta_id = v.id`,
      condiciones,
      parametros,
      columnasOrden: { fecha: 'v.creado_en', numero: 'v.numero', total: 'v.total', paciente: 'pa.apellidos', saldo: '(v.total - coalesce(pg.pagado, 0))' },
      ordenPorDefecto: { columna: 'fecha', direccion: 'desc' },
      desempate: 'v.id',
    });
  }

  async ficha(sesion: Sesion, id: string): Promise<FichaVenta> {
    const parametros: unknown[] = [id];
    const visibles = this.visibles(sesion, parametros);
    const [v] = await this.m.query(
      `SELECT v.id, v.numero, v.creado_en, v.estado, v.total::float8 AS total,
              v.sucursal_id, s.nombre AS sucursal, v.vendedor_id, ${NOMBRE_USUARIO('u')} AS vendedor,
              pa.id AS paciente_id, pa.nombres || ' ' || pa.apellidos AS paciente, pa.tipo AS paciente_tipo,
              v.motivo_anulacion, v.anulada_en, ${NOMBRE_USUARIO('ua')} AS anulada_por
         FROM ventas v
         JOIN sucursales s ON s.organizacion_id = v.organizacion_id AND s.id = v.sucursal_id
         JOIN usuarios u ON u.organizacion_id = v.organizacion_id AND u.id = v.vendedor_id
         LEFT JOIN usuarios ua ON ua.organizacion_id = v.organizacion_id AND ua.id = v.anulada_por
         LEFT JOIN pacientes pa ON pa.organizacion_id = v.organizacion_id AND pa.id = v.paciente_id
        WHERE v.id = $1${visibles ? ` AND ${visibles}` : ''}`,
      parametros,
    );
    if (!v) throw new NotFoundException('Venta no encontrada');
    const lineas: LineaVenta[] = await this.m.query(
      `SELECT l.id, l.orden, l.tipo, l.descripcion, l.cantidad, l.precio_unitario::float8 AS precio_unitario, l.subtotal::float8 AS subtotal,
              l.variante_id, va.codigo_interno, l.material_id, l.ojo, l.esfera::float8 AS esfera, l.cilindro::float8 AS cilindro, l.eje, l.medida_id
         FROM venta_lineas l
         LEFT JOIN variantes va ON va.organizacion_id = l.organizacion_id AND va.id = l.variante_id
        WHERE l.venta_id = $1 ORDER BY l.orden`,
      [id],
    );
    const pagos: PagoVenta[] = await this.m.query(
      `SELECT p.id, p.tipo, p.monto::float8 AS monto, mp.nombre AS medio_pago, s.nombre AS sucursal,
              ${NOMBRE_USUARIO('u')} AS usuario, p.creado_en, p.pago_revertido_id
         FROM pagos p
         JOIN medios_pago mp ON mp.organizacion_id = p.organizacion_id AND mp.id = p.medio_pago_id
         JOIN sucursales s ON s.organizacion_id = p.organizacion_id AND s.id = p.sucursal_id
         JOIN usuarios u ON u.organizacion_id = p.organizacion_id AND u.id = p.usuario_id
        WHERE p.venta_id = $1 ORDER BY p.creado_en, p.id`,
      [id],
    );
    const pagadoCentavos = pagos.reduce((s, p) => s + aCentavos(p.monto), 0);
    const totalCentavos = aCentavos(v.total);
    return {
      id: v.id,
      numero: v.numero,
      creado_en: v.creado_en,
      estado: v.estado,
      sucursal: { id: v.sucursal_id, nombre: v.sucursal },
      paciente: v.paciente_id ? { id: v.paciente_id, nombre: v.paciente, tipo: v.paciente_tipo } : null,
      vendedor: { id: v.vendedor_id, nombre: v.vendedor },
      total: v.total,
      pagado: pagadoCentavos / 100,
      saldo: v.estado === 'anulada' ? 0 : (totalCentavos - pagadoCentavos) / 100,
      anulacion: v.estado === 'anulada' ? { motivo: v.motivo_anulacion, en: v.anulada_en, por: v.anulada_por } : null,
      lineas,
      pagos,
      orden: await this.ordenes.resumenDeVenta(id),
    };
  }

  // -------------------------------------------------------------------------
  // Registrar
  // -------------------------------------------------------------------------

  async crear(sesion: Sesion, datos: VentaDto): Promise<FichaVenta> {
    const sucursalId = sesion.sucursalId!;
    const pacienteId = datos.pacienteId ?? null;
    if (pacienteId) {
      const [p]: { activo: boolean }[] = await this.m.query('SELECT activo FROM pacientes WHERE id = $1', [pacienteId]);
      if (!p) throw errorDeCampo('pacienteId', 'El paciente no existe');
      if (!p.activo) throw errorDeCampo('pacienteId', 'El paciente está desactivado');
    }

    // 1. Resolver cada línea con los precios del servidor.
    const lineas: LineaResuelta[] = [];
    for (const [i, linea] of datos.lineas.entries()) {
      if (linea.tipo === 'producto') lineas.push(await this.lineaProducto(i, linea));
      else if (linea.tipo === 'cristal') lineas.push(...(await this.lineasCristal(sesion, i, linea, pacienteId)));
      else lineas.push({ tipo: 'servicio', descripcion: linea.descripcion!, cantidad: linea.cantidad!, centavos: aCentavos(linea.precio!) });
    }
    const totalCentavos = lineas.reduce((s, l) => s + l.cantidad * l.centavos, 0);
    const cristales = lineas.filter((l) => l.tipo === 'cristal');
    if (datos.orden && !cristales.length) throw errorDeCampo('orden', 'La orden de trabajo solo se registra con cristales');

    // 2. Stock: se bloquea cada variante en la sucursal activa y se comprueba la suma pedida.
    const porVariante = new Map<string, { cantidad: number; descripcion: string }>();
    for (const l of lineas.filter((x) => x.tipo === 'producto')) {
      const actual = porVariante.get(l.varianteId!);
      porVariante.set(l.varianteId!, { cantidad: (actual?.cantidad ?? 0) + l.cantidad, descripcion: l.descripcion });
    }
    // Orden fijo de bloqueo (por id de variante): dos ventas con los mismos productos en distinto
    // orden ya no se interbloquean (revisión general A1). Las salidas se insertan en el mismo orden.
    const variantesOrdenadas = [...porVariante.keys()].sort();
    const porVarianteOrdenado = new Map(variantesOrdenadas.map((v) => [v, porVariante.get(v)!]));
    for (const [varianteId, { cantidad, descripcion }] of porVarianteOrdenado) {
      const [{ disponible }]: { disponible: number }[] = await this.m.query('SELECT bloquear_stock($1, $2) AS disponible', [varianteId, sucursalId]);
      if (cantidad > disponible) {
        throw new ConflictException({
          statusCode: 409,
          error: 'Conflicto',
          message: `No hay stock suficiente de ${descripcion}: en esta sucursal hay ${disponible}`,
          errores: [{ campo: 'lineas', mensajes: [`${descripcion}: disponible ${disponible}`] }],
          varianteId,
          disponible,
        });
      }
    }

    // 3. Pagos iniciales (anticipo): medios activos y sin pasar el total.
    const pagos = datos.pagos ?? [];
    await this.comprobarMedios(pagos, 'pagos');
    const pagosCentavos = pagos.map((p, i) => {
      const c = aCentavos(p.monto);
      if (c <= 0) throw errorDeCampo(`pagos.${i}.monto`, 'El monto debe ser mayor que cero');
      return c;
    });
    const anticipo = pagosCentavos.reduce((s, c) => s + c, 0);
    if (anticipo > totalCentavos) {
      throw errorDeCampo('pagos', `El pago (${bolivianos(anticipo)}) no puede superar el total de la venta (${bolivianos(totalCentavos)})`);
    }

    // 4. Guardar: venta, líneas, movimientos de stock y pagos, en la misma transacción.
    const numeroVenta = await this.siguienteNumero();
    const [{ id }]: { id: string }[] = await this.m.query(
      `INSERT INTO ventas (organizacion_id, numero, sucursal_id, paciente_id, vendedor_id, total)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [sesion.organizacionId, numeroVenta, sucursalId, pacienteId, sesion.usuarioId, deCentavos(totalCentavos)],
    );
    for (const [i, l] of lineas.entries()) {
      await this.m.query(
        `INSERT INTO venta_lineas (organizacion_id, venta_id, orden, tipo, variante_id, material_id, tarifa_id, ojo, esfera, cilindro, eje, medida_id,
                                   descripcion, cantidad, precio_unitario)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
        [
          sesion.organizacionId,
          id,
          i + 1,
          l.tipo,
          l.varianteId ?? null,
          l.materialId ?? null,
          l.tarifaId ?? null,
          l.ojo ?? null,
          l.esfera ?? null,
          l.cilindro ?? null,
          l.eje ?? null,
          l.medidaId ?? null,
          l.descripcion,
          l.cantidad,
          deCentavos(l.centavos),
        ],
      );
    }
    // La base comprueba aquí (no al confirmar) que el total sea la suma de las líneas.
    await this.m.query('SET CONSTRAINTS tg_ventas_total, tg_venta_lineas_total IMMEDIATE');

    for (const [varianteId, { cantidad }] of porVarianteOrdenado) {
      await this.m.query(
        `INSERT INTO movimientos_stock (organizacion_id, variante_id, sucursal_id, tipo, cantidad, motivo, usuario_id, venta_id)
         VALUES ($1, $2, $3, 'salida', $4, $5, $6, $7)`,
        [sesion.organizacionId, varianteId, sucursalId, -cantidad, `Venta ${numeroVenta}`, sesion.usuarioId, id],
      );
    }
    for (const [i, p] of pagos.entries()) await this.insertarPago(sesion, id, p.medioPagoId, pagosCentavos[i]);

    // 5. Orden de trabajo (B1): con cristales, en la misma transacción.
    if (cristales.length) {
      await this.ordenes.crearParaVenta(
        sesion,
        { id, sucursalId, pacienteId },
        cristales.map((c) => ({ ojo: c.ojo!, esfera: c.esfera ?? null, cilindro: c.cilindro ?? null, eje: c.eje ?? null, medidaId: c.medidaId ?? null })),
        datos.orden,
      );
    }

    await registrarAuditoria(this.m, sesion, 'crear', 'venta', id, {
      numero: numeroVenta,
      total: deCentavos(totalCentavos),
      lineas: lineas.length,
      tipos: [...new Set(lineas.map((l) => l.tipo))],
      anticipo: deCentavos(anticipo),
    });
    return this.ficha(sesion, id);
  }

  private async lineaProducto(i: number, linea: LineaVentaDto): Promise<LineaResuelta> {
    const [v]: {
      id: string;
      codigo_interno: string;
      producto: string;
      color: string | null;
      talla: string | null;
      precio_venta: number | null;
      activo: boolean;
      controla_stock: boolean;
    }[] = await this.m.query(
      `SELECT va.id, va.codigo_interno, p.descripcion AS producto, co.nombre AS color, ta.nombre AS talla,
              va.precio_venta::float8 AS precio_venta, (va.activo AND p.activo) AS activo, c.controla_stock
         FROM variantes va
         JOIN productos p ON p.organizacion_id = va.organizacion_id AND p.id = va.producto_id
         JOIN categorias c ON c.organizacion_id = p.organizacion_id AND c.id = p.categoria_id
         LEFT JOIN catalogo_valores co ON co.organizacion_id = va.organizacion_id AND co.id = va.color_id
         LEFT JOIN catalogo_valores ta ON ta.organizacion_id = va.organizacion_id AND ta.id = va.talla_id
        WHERE va.id = $1`,
      [linea.varianteId],
    );
    const campo = `lineas.${i}.varianteId`;
    if (!v) throw errorDeCampo(campo, 'El producto no existe');
    const descripcion = [`${v.codigo_interno} · ${v.producto}`, v.color, v.talla].filter(Boolean).join(' · ');
    if (!v.activo) throw errorDeCampo(campo, `${descripcion} está desactivado`);
    if (v.precio_venta === null) throw errorDeCampo(campo, `${descripcion} no tiene precio de venta: complétalo en Inventario`);
    return {
      tipo: v.controla_stock ? 'producto' : 'por_pedido',
      descripcion: descripcion.slice(0, 300),
      cantidad: linea.cantidad!,
      centavos: aCentavos(v.precio_venta),
      varianteId: v.id,
    };
  }

  /** Cristal: una línea por ojo con la tarifa vigente (mismo cálculo que el cotizador). */
  private async lineasCristal(sesion: Sesion, i: number, linea: LineaVentaDto, pacienteId: string | null): Promise<LineaResuelta[]> {
    if (!tienePermiso(sesion, 'cotizador.usar')) throw prohibido('Para vender cristales necesitas el permiso del cotizador');
    let medidaId: string | null = null;
    if (linea.medidaId) {
      const [me]: { paciente_id: string; activo: boolean }[] = await this.m.query('SELECT paciente_id, activo FROM medidas WHERE id = $1', [linea.medidaId]);
      if (!me || !me.activo || me.paciente_id !== pacienteId) {
        throw errorDeCampo(`lineas.${i}.medidaId`, 'La medida no es una medida activa del paciente de la venta');
      }
      medidaId = linea.medidaId;
    }
    let cotizacion;
    try {
      cotizacion = await this.cotizador.cotizar({ materialId: linea.materialId!, od: linea.od, oi: linea.oi });
    } catch (e) {
      // Los errores del cotizador ("material desactivado", "ingresa un ojo") van al campo de esta línea.
      if (e instanceof BadRequestException) {
        const r = e.getResponse() as { message?: string; errores?: { campo: string; mensajes: string[] }[] };
        const error = r.errores?.[0];
        throw errorDeCampo(`lineas.${i}.${error?.campo ?? 'materialId'}`, error?.mensajes[0] ?? r.message ?? 'Revisa el cristal');
      }
      throw e;
    }
    const { material } = cotizacion;
    const resultado: LineaResuelta[] = [];
    for (const [ojo, dato, entrada] of [
      ['OD', cotizacion.od, linea.od],
      ['OI', cotizacion.oi, linea.oi],
    ] as const) {
      if (!dato) continue;
      if (dato.precio === null || !dato.tarifa) {
        throw errorDeCampo(`lineas.${i}.${ojo.toLowerCase()}`, `${ojo}: no hay tarifa vigente del material ${material.codigo} para esta medida`);
      }
      resultado.push({
        tipo: 'cristal',
        descripcion: `Cristal ${material.codigo} · ${material.nombre} · ${ojo}`.slice(0, 300),
        cantidad: 1,
        centavos: aCentavos((dato as OjoCotizado).precio!),
        materialId: material.id,
        tarifaId: dato.tarifa.id,
        ojo,
        esfera: entrada?.esfera ? numero(entrada.esfera) : null,
        cilindro: entrada?.cilindro ? numero(entrada.cilindro) : null,
        eje: entrada?.eje ? Number(entrada.eje) : null,
        medidaId,
      });
    }
    return resultado;
  }

  private async siguienteNumero(): Promise<string> {
    const [{ prefijo }]: { prefijo: string | null }[] = await this.m.query(
      `SELECT configuracion->'ventas'->>'prefijo_numero' AS prefijo FROM organizaciones WHERE id = app_organizacion_actual()`,
    );
    const n = await siguienteContador(this.m, 'nro_venta');
    return `${prefijo ?? ''}${String(n).padStart(6, '0')}`;
  }

  private async comprobarMedios(pagos: PagoDto[], campo: string) {
    for (const [i, p] of pagos.entries()) {
      const [mp]: { activo: boolean }[] = await this.m.query('SELECT activo FROM medios_pago WHERE id = $1', [p.medioPagoId]);
      if (!mp || !mp.activo) throw errorDeCampo(pagos.length > 1 || campo === 'pagos' ? `${campo}.${i}.medioPagoId` : 'medioPagoId', 'Elige un medio de pago activo');
    }
  }

  /** Inserta un pago en la sucursal activa. La base vuelve a comprobar el saldo (NX004) y el estado (NX003). */
  private async insertarPago(sesion: Sesion, ventaId: string, medioPagoId: string, centavos: number): Promise<string> {
    try {
      const [{ id }]: { id: string }[] = await this.m.query(
        `INSERT INTO pagos (organizacion_id, venta_id, sucursal_id, usuario_id, medio_pago_id, monto)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [sesion.organizacionId, ventaId, sesion.sucursalId, sesion.usuarioId, medioPagoId, deCentavos(centavos)],
      );
      return id;
    } catch (e) {
      const { codigo } = errorPostgres(e);
      if (codigo === 'NX004') throw errorDeCampo('monto', 'El pago supera el saldo de la venta');
      if (codigo === 'NX003') throw new ConflictException({ statusCode: 409, error: 'Conflicto', message: 'La venta está anulada: no admite pagos' });
      throw e;
    }
  }

  // -------------------------------------------------------------------------
  // Pagos y anulación
  // -------------------------------------------------------------------------

  /** Registra un pago (saldo u otro abono). Nunca más que el saldo. */
  async pagar(sesion: Sesion, id: string, datos: PagoDto): Promise<FichaVenta> {
    const venta = await this.ficha(sesion, id);
    if (venta.estado === 'anulada') throw new ConflictException({ statusCode: 409, error: 'Conflicto', message: 'La venta está anulada: no admite pagos' });
    const centavos = aCentavos(datos.monto);
    if (centavos <= 0) throw errorDeCampo('monto', 'El monto debe ser mayor que cero');
    const saldo = aCentavos(venta.saldo);
    if (saldo <= 0) throw new ConflictException({ statusCode: 409, error: 'Conflicto', message: 'La venta ya está pagada' });
    if (centavos > saldo) throw errorDeCampo('monto', `El pago no puede superar el saldo (${bolivianos(saldo)})`);
    await this.comprobarMedios([datos], 'medioPagoId');
    const pagoId = await this.insertarPago(sesion, id, datos.medioPagoId, centavos);
    await registrarAuditoria(this.m, sesion, 'registrar_pago', 'venta', id, {
      numero: venta.numero,
      pago_id: pagoId,
      monto: deCentavos(centavos),
      saldo: deCentavos(saldo - centavos),
    });
    return this.ficha(sesion, id);
  }

  /**
   * Anula la venta entera (D3): devuelve a la sucursal de la venta el stock de cada producto
   * (entrada con la venta) y revierte cada pago con una fila negativa en la sucursal donde se
   * cobró (la caja de H9 registrará ese egreso). Nada se borra.
   */
  async anular(sesion: Sesion, id: string, datos: AnularVentaDto): Promise<FichaVenta> {
    const venta = await this.ficha(sesion, id);
    const yaAnulada = () => new ConflictException({ statusCode: 409, error: 'Conflicto', message: `La venta ${venta.numero} ya está anulada` });
    if (venta.estado === 'anulada') throw yaAnulada();
    // Bloquea la venta: un pago simultáneo espera y después ve la venta anulada. El estado se
    // vuelve a leer con el bloqueo tomado: otra anulación simultánea pudo terminar mientras
    // esta esperaba (revisión general M2).
    const [bloqueada]: { estado: string }[] = await this.m.query('SELECT estado FROM ventas WHERE id = $1 FOR UPDATE', [id]);
    if (bloqueada.estado === 'anulada') throw yaAnulada();

    const devoluciones: { variante_id: string; cantidad: number; controla_stock: boolean }[] = await this.m.query(
      `SELECT ms.variante_id, -sum(ms.cantidad)::int AS cantidad, c.controla_stock
         FROM movimientos_stock ms
         JOIN variantes va ON va.organizacion_id = ms.organizacion_id AND va.id = ms.variante_id
         JOIN productos p ON p.organizacion_id = va.organizacion_id AND p.id = va.producto_id
         JOIN categorias c ON c.organizacion_id = p.organizacion_id AND c.id = p.categoria_id
        WHERE ms.venta_id = $1
        GROUP BY ms.variante_id, c.controla_stock
       HAVING sum(ms.cantidad) < 0
        ORDER BY ms.variante_id`,
      [id],
    );
    let unidades = 0;
    for (const d of devoluciones) {
      // Si la categoría dejó de llevar stock después de la venta, no hay a dónde devolverlo.
      if (!d.controla_stock) continue;
      await this.m.query(
        `INSERT INTO movimientos_stock (organizacion_id, variante_id, sucursal_id, tipo, cantidad, motivo, usuario_id, venta_id)
         VALUES ($1, $2, $3, 'entrada', $4, $5, $6, $7)`,
        [sesion.organizacionId, d.variante_id, venta.sucursal.id, d.cantidad, `Anulación de la venta ${venta.numero}`, sesion.usuarioId, id],
      );
      unidades += d.cantidad;
    }

    const revertidos: { id: string; monto: string }[] = await this.m.query(
      `INSERT INTO pagos (organizacion_id, venta_id, sucursal_id, usuario_id, medio_pago_id, tipo, monto, pago_revertido_id)
       SELECT p.organizacion_id, p.venta_id, p.sucursal_id, $2, p.medio_pago_id, 'reversion', -p.monto, p.id
         FROM pagos p
        WHERE p.venta_id = $1 AND p.tipo = 'pago'
          AND NOT EXISTS (SELECT 1 FROM pagos r WHERE r.pago_revertido_id = p.id)
        ORDER BY p.creado_en, p.id
       RETURNING id, monto`,
      [id, sesion.usuarioId],
    );
    await this.m.query(
      `UPDATE ventas SET estado = 'anulada', motivo_anulacion = $2, anulada_en = now(), anulada_por = $3 WHERE id = $1`,
      [id, datos.motivo, sesion.usuarioId],
    );
    await registrarAuditoria(this.m, sesion, 'anular', 'venta', id, {
      numero: venta.numero,
      motivo: datos.motivo,
      unidades_devueltas: unidades,
      pagos_revertidos: revertidos.length,
      monto_revertido: deCentavos(-revertidos.reduce((s, r) => s + aCentavos(r.monto), 0)),
    });
    return this.ficha(sesion, id);
  }

  // -------------------------------------------------------------------------
  // Opciones para la pantalla de venta
  // -------------------------------------------------------------------------

  async opciones(): Promise<{ mediosPago: { id: string; nombre: string }[] }> {
    const mediosPago = await this.m.query('SELECT id, nombre FROM medios_pago WHERE activo ORDER BY nombre');
    return { mediosPago };
  }

  /**
   * Productos para agregar a una venta: activos, con su precio y el stock de la sucursal activa.
   * Un código exacto (lector de barras) va primero. Sin costos.
   */
  async productos(sesion: Sesion, busqueda: string | undefined) {
    const parametros: unknown[] = [sesion.sucursalId ?? null];
    const condiciones = ['va.activo', 'p.activo'];
    let orden = "p.descripcion, va.codigo_interno";
    if (busqueda) {
      parametros.push(busqueda);
      const exacto = `$${parametros.length}`;
      const palabras = busqueda.split(/\s+/).filter(Boolean);
      const partes: string[] = [];
      for (const palabra of palabras) {
        parametros.push(patronContiene(palabra));
        const p = `$${parametros.length}`;
        partes.push(
          `(va.codigo_interno ILIKE ${p} OR sin_tildes(p.descripcion || ' ' || coalesce(co.nombre, '') || ' ' || coalesce(ma.nombre, '')) LIKE sin_tildes(lower(${p})))`,
        );
      }
      condiciones.push(`(upper(va.codigo_interno) = upper(${exacto}) OR va.codigo_barras = ${exacto} OR (${partes.join(' AND ')}))`);
      orden = `(upper(va.codigo_interno) = upper(${exacto}) OR va.codigo_barras = ${exacto}) DESC, ${orden}`;
    }
    return this.m.query(
      `SELECT va.id, va.codigo_interno, va.codigo_barras, p.descripcion AS producto, c.nombre AS categoria, co.nombre AS color, ta.nombre AS talla,
              va.precio_venta::float8 AS precio_venta, NOT c.controla_stock AS por_pedido,
              CASE WHEN c.controla_stock THEN coalesce(st.cantidad, 0) END AS stock
         FROM variantes va
         JOIN productos p ON p.organizacion_id = va.organizacion_id AND p.id = va.producto_id
         JOIN categorias c ON c.organizacion_id = p.organizacion_id AND c.id = p.categoria_id
         LEFT JOIN catalogo_valores co ON co.organizacion_id = va.organizacion_id AND co.id = va.color_id
         LEFT JOIN catalogo_valores ta ON ta.organizacion_id = va.organizacion_id AND ta.id = va.talla_id
         LEFT JOIN catalogo_valores ma ON ma.organizacion_id = p.organizacion_id AND ma.id = p.marca_id
         LEFT JOIN stock st ON st.organizacion_id = va.organizacion_id AND st.variante_id = va.id AND st.sucursal_id = $1
        WHERE ${condiciones.join(' AND ')}
        ORDER BY ${orden}
        LIMIT 20`,
      parametros,
    );
  }
}
