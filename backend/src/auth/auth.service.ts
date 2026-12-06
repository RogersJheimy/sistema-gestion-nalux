import { HttpException, HttpStatus, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { verify } from '@node-rs/argon2';
import { createHash } from 'node:crypto';
import { DataSource } from 'typeorm';
import { BaseDatosService } from '../contexto/base-datos.service';
import { DURACION_SESION_SEGUNDOS, Sesion, TokenSesion } from './sesion';
import { sucursalesDisponibles } from './sucursales';

interface FilaIngreso {
  usuario_id: string;
  organizacion_id: string;
  hash_contrasena: string;
  usuario_activo: boolean;
  organizacion_activa: boolean;
}

/** Datos de la conexión que se guardan con la sesión y en auditoría. */
export interface DatosConexion {
  ip: string | null;
  agenteUsuario: string | null;
}

/** Hash argon2id de un texto aleatorio: se verifica cuando el usuario no existe, para no delatar por el tiempo de respuesta si el correo está registrado. */
const HASH_SIMULADO =
  '$argon2id$v=19$m=19456,t=2,p=1$MG7SmlPygH44TaP5U3jlzw$chrxrRyj0FSmGZl3I/t8uZynYeluQYVP55IRERYocI0';

export const MENSAJE_CREDENCIALES = 'Correo, usuario o contraseña incorrectos';

/** Lee un entero positivo del entorno, con valor por defecto. */
function enteroPositivo(config: ConfigService, nombre: string, porDefecto: number): number {
  const texto = config.get<string>(nombre);
  if (texto === undefined || texto.trim() === '') return porDefecto;
  const valor = Number(texto);
  if (!Number.isInteger(valor) || valor <= 0) throw new Error(`${nombre} debe ser un entero positivo.`);
  return valor;
}

/** Una IP válida para PostgreSQL (inet) o null. */
function normalizarIp(ip: string | null): string | null {
  if (!ip) return null;
  return /^[0-9a-fA-F:.]+$/.test(ip) ? ip : null;
}

export type Tema = 'claro' | 'oscuro';
export const TEMAS: Tema[] = ['claro', 'oscuro'];

/** Preferencias de interfaz del usuario (usuarios.preferencias), con valores por defecto. */
export interface Preferencias {
  tema: Tema;
  menuReducido: boolean;
}

function leerPreferencias(valor: unknown): Preferencias {
  const p = (valor && typeof valor === 'object' ? valor : {}) as Record<string, unknown>;
  return {
    tema: p.tema === 'oscuro' ? 'oscuro' : 'claro',
    menuReducido: p.menu_reducido === true,
  };
}

@Injectable()
export class AuthService {
  /** Límite de intentos fallidos (variables INGRESO_* de backend/.env). */
  private readonly ventanaSegundos: number;
  private readonly maxFallosCuenta: number;
  private readonly maxFallosIp: number;

  constructor(
    private readonly dataSource: DataSource,
    private readonly baseDatos: BaseDatosService,
    private readonly jwt: JwtService,
    config: ConfigService,
  ) {
    this.ventanaSegundos = enteroPositivo(config, 'INGRESO_VENTANA_MINUTOS', 15) * 60;
    this.maxFallosCuenta = enteroPositivo(config, 'INGRESO_MAX_FALLOS_CUENTA', 5);
    this.maxFallosIp = enteroPositivo(config, 'INGRESO_MAX_FALLOS_IP', 50);
  }

  /**
   * Valida correo (o nombre de usuario) y contraseña, abre una sesión y devuelve el JWT.
   *
   * 1. Busca la cuenta con buscar_usuario_para_ingreso (V002), la única lectura de un
   *    usuario antes de conocer su organización.
   * 2. Si la cuenta o la IP están bloqueadas por intentos fallidos: 429, sin verificar la contraseña.
   * 3. Verifica la contraseña (con un hash simulado si la cuenta no existe: mismo tiempo).
   * 4. Fallo: registra el intento y, si la cuenta existe, deja ingreso_fallido en la auditoría de su óptica.
   *    Éxito: registra el intento, crea la fila en sesiones y deja ingresar en auditoría.
   * Todas las respuestas de error dicen lo mismo exista o no la cuenta.
   */
  async ingresar(identificador: string, contrasena: string, conexion: DatosConexion): Promise<string> {
    const ip = normalizarIp(conexion.ip);
    const filas: FilaIngreso[] = await this.dataSource.query('SELECT * FROM buscar_usuario_para_ingreso($1)', [identificador]);
    const fila = filas[0];
    // Los intentos con correo y con nombre de usuario de la misma cuenta cuentan juntos.
    const clave = fila
      ? `u:${fila.usuario_id}`
      : `i:${createHash('sha256').update(identificador.toLowerCase()).digest('hex')}`;

    const [{ segundos }]: { segundos: number }[] = await this.dataSource.query(
      'SELECT estado_bloqueo_ingreso($1, $2, $3, $4, $5) AS segundos',
      [clave, ip, this.ventanaSegundos, this.maxFallosCuenta, this.maxFallosIp],
    );
    if (segundos > 0) {
      if (fila) await this.auditarFallo(fila, ip, 'bloqueado');
      const minutos = Math.ceil(segundos / 60);
      throw new HttpException(
        `Demasiados intentos fallidos. Vuelve a intentarlo en ${minutos} ${minutos === 1 ? 'minuto' : 'minutos'}.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const contrasenaValida = await verify(fila?.hash_contrasena ?? HASH_SIMULADO, contrasena).catch(() => false);
    const exitoso = !!fila && contrasenaValida && fila.usuario_activo && fila.organizacion_activa;
    await this.dataSource.query('SELECT registrar_intento_ingreso($1, $2, $3)', [clave, ip, exitoso]);

    if (!exitoso) {
      if (fila) await this.auditarFallo(fila, ip, contrasenaValida ? 'inactivo' : 'contrasena');
      throw new UnauthorizedException(MENSAJE_CREDENCIALES);
    }

    const sesionId = await this.baseDatos.enOrganizacion(fila.organizacion_id, async (m) => {
      const [sesion]: { id: string }[] = await m.query(
        `INSERT INTO sesiones (organizacion_id, usuario_id, expira_en, ip, agente_usuario)
         VALUES ($1, $2, now() + make_interval(secs => $3), $4, $5)
         RETURNING id`,
        [fila.organizacion_id, fila.usuario_id, DURACION_SESION_SEGUNDOS, ip, conexion.agenteUsuario?.slice(0, 300) ?? null],
      );
      await m.query('UPDATE usuarios SET ultimo_ingreso_en = now() WHERE id = $1', [fila.usuario_id]);
      await m.query(
        `INSERT INTO auditoria (organizacion_id, usuario_id, accion, entidad, entidad_id, detalle)
         VALUES ($1, $2, 'ingresar', 'usuario', $2, $3)`,
        [fila.organizacion_id, fila.usuario_id, { ip, sesion_id: sesion.id }],
      );
      return sesion.id;
    });

    const token: TokenSesion = { sub: fila.usuario_id, org: fila.organizacion_id, sid: sesionId };
    return this.jwt.signAsync(token);
  }

  /**
   * Cierra la sesión del token (si es válido y sigue abierta) y lo deja en auditoría.
   * Un token vencido, alterado o ya cerrado no hace nada: la cookie se borra igual.
   */
  async salir(token: unknown, conexion: DatosConexion): Promise<void> {
    if (typeof token !== 'string' || token === '') return;
    let datos: TokenSesion;
    try {
      datos = await this.jwt.verifyAsync<TokenSesion>(token);
    } catch {
      return;
    }
    if (!datos.sid) return;
    await this.baseDatos.enOrganizacion(datos.org, async (m) => {
      const [cerradas]: [unknown[], number] = await m.query(
        `UPDATE sesiones SET cerrada_en = now()
          WHERE id = $1 AND usuario_id = $2 AND cerrada_en IS NULL
          RETURNING id`,
        [datos.sid, datos.sub],
      );
      if (cerradas.length === 0) return;
      await m.query(
        `INSERT INTO auditoria (organizacion_id, usuario_id, accion, entidad, entidad_id, detalle)
         VALUES ($1, $2, 'salir', 'usuario', $2, $3)`,
        [datos.org, datos.sub, { ip: normalizarIp(conexion.ip), sesion_id: datos.sid }],
      );
    });
  }

  /**
   * GET /api/sesion: usuario, óptica, sucursales y permisos efectivos.
   * Se ejecuta dentro del contexto de organización de la petición.
   * El administrador general recibe todo el catálogo de permisos y todas las sucursales activas de su óptica.
   * Sucursales: solo las vigentes (ver auth/sucursales.ts).
   */
  async datosSesion(sesion: Sesion) {
    const m = this.baseDatos.manager();
    const [usuario] = await m.query(
      `SELECT u.id, u.nombre_completo, u.correo, u.nombre_usuario, u.es_administrador_general, u.preferencias,
              o.id AS organizacion_id, o.nombre AS organizacion_nombre
         FROM usuarios u JOIN organizaciones o ON o.id = u.organizacion_id
        WHERE u.id = $1`,
      [sesion.usuarioId],
    );
    const sucursales = await sucursalesDisponibles(m, sesion.usuarioId, sesion.esAdministradorGeneral);
    const permisos = sesion.esAdministradorGeneral
      ? ((await m.query('SELECT codigo FROM permisos ORDER BY codigo')) as { codigo: string }[]).map((p) => p.codigo)
      : sesion.permisos;

    return {
      usuario: {
        id: usuario.id,
        nombreCompleto: usuario.nombre_completo,
        correo: usuario.correo,
        nombreUsuario: usuario.nombre_usuario,
        esAdministradorGeneral: usuario.es_administrador_general,
        preferencias: leerPreferencias(usuario.preferencias),
      },
      organizacion: { id: usuario.organizacion_id, nombre: usuario.organizacion_nombre },
      sucursales,
      permisos,
      expiraEn: sesion.expiraEn.toISOString(),
    };
  }

  /**
   * PATCH /api/sesion/preferencias: tema y menú reducido del PROPIO usuario de la sesión.
   * Combina con lo que ya hay en usuarios.preferencias (no borra otras claves).
   */
  async guardarPreferencias(sesion: Sesion, cambios: { tema?: Tema; menuReducido?: boolean }): Promise<Preferencias> {
    const parcial: Record<string, unknown> = {};
    if (cambios.tema !== undefined) parcial.tema = cambios.tema;
    if (cambios.menuReducido !== undefined) parcial.menu_reducido = cambios.menuReducido;
    const [filas]: [{ preferencias: unknown }[], number] = await this.baseDatos.manager().query(
      `UPDATE usuarios SET preferencias = preferencias || $2::jsonb, actualizado_en = now()
        WHERE id = $1
        RETURNING preferencias`,
      [sesion.usuarioId, JSON.stringify(parcial)],
    );
    return leerPreferencias(filas[0]?.preferencias);
  }

  private async auditarFallo(fila: FilaIngreso, ip: string | null, motivo: 'contrasena' | 'inactivo' | 'bloqueado') {
    await this.baseDatos.enOrganizacion(fila.organizacion_id, (m) =>
      m.query(
        `INSERT INTO auditoria (organizacion_id, usuario_id, accion, entidad, entidad_id, detalle)
         VALUES ($1, $2, 'ingreso_fallido', 'usuario', $2, $3)`,
        [fila.organizacion_id, fila.usuario_id, { ip, motivo }],
      ),
    );
  }
}
