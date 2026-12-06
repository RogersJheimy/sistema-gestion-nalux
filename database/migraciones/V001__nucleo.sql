-- =====================================================================
-- V001 · Núcleo del sistema (docs/modelo-datos-nucleo.md, sección 3)
--
-- - Todas las tablas de negocio llevan organizacion_id.
-- - Las relaciones usan claves foráneas compuestas (organizacion_id, id):
--   la base impide enlazar, por ejemplo, un usuario de una óptica con una
--   sucursal de otra.
-- - Row Level Security filtra por app_organizacion_actual(), que el backend
--   fija en cada petición con:  SET LOCAL app.organizacion_actual = '<uuid>'
--   Sin ese valor, las tablas protegidas no devuelven filas al backend.
--
-- Se ejecuta con el usuario dueño (nalux): pnpm db:migrar
-- Para deshacer: V001__nucleo.down.sql (pnpm db:revertir)
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS citext;

CREATE TYPE tipo_sucursal AS ENUM ('sucursal', 'campana');
CREATE TYPE tipo_paciente AS ENUM ('propio', 'externo');

CREATE FUNCTION app_organizacion_actual() RETURNS uuid
LANGUAGE sql STABLE
AS $$ SELECT NULLIF(current_setting('app.organizacion_actual', true), '')::uuid $$;

-- ---------------------------------------------------------------------
-- organizaciones: una por óptica. Sin RLS: la usa el sistema para
-- resolver la óptica; el backend solo puede leerla.
-- ---------------------------------------------------------------------
CREATE TABLE organizaciones (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre         varchar(150) NOT NULL,
  slug           varchar(60)  NOT NULL UNIQUE,
  logo_url       text,
  configuracion  jsonb        NOT NULL DEFAULT '{}'::jsonb,
  activo         boolean      NOT NULL DEFAULT true,
  creado_en      timestamptz  NOT NULL DEFAULT now(),
  actualizado_en timestamptz  NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- usuarios
-- ---------------------------------------------------------------------
CREATE TABLE usuarios (
  id                       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id          uuid         NOT NULL REFERENCES organizaciones(id),
  nombre_completo          varchar(150) NOT NULL,
  correo                   citext       NOT NULL UNIQUE,
  hash_contrasena          text         NOT NULL,
  es_administrador_general boolean      NOT NULL DEFAULT false,
  rol_plantilla_id         uuid,
  preferencias             jsonb        NOT NULL DEFAULT '{}'::jsonb,
  activo                   boolean      NOT NULL DEFAULT true,
  ultimo_ingreso_en        timestamptz,
  creado_en                timestamptz  NOT NULL DEFAULT now(),
  actualizado_en           timestamptz  NOT NULL DEFAULT now(),
  creado_por               uuid,
  CONSTRAINT uq_usuarios_org_id UNIQUE (organizacion_id, id),
  CONSTRAINT fk_usuarios_creado_por FOREIGN KEY (organizacion_id, creado_por)
    REFERENCES usuarios (organizacion_id, id)
);

-- ---------------------------------------------------------------------
-- sucursales (incluye campañas: tipo = 'campana')
-- ---------------------------------------------------------------------
CREATE TABLE sucursales (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id uuid          NOT NULL REFERENCES organizaciones(id),
  nombre          varchar(120)  NOT NULL,
  tipo            tipo_sucursal NOT NULL DEFAULT 'sucursal',
  direccion       text,
  telefono        varchar(30),
  fecha_inicio    date,
  fecha_fin       date,
  activo          boolean       NOT NULL DEFAULT true,
  creado_en       timestamptz   NOT NULL DEFAULT now(),
  actualizado_en  timestamptz   NOT NULL DEFAULT now(),
  creado_por      uuid,
  CONSTRAINT uq_sucursales_org_id UNIQUE (organizacion_id, id),
  CONSTRAINT uq_sucursales_org_nombre UNIQUE (organizacion_id, nombre),
  CONSTRAINT ck_sucursales_fechas CHECK (fecha_fin IS NULL OR fecha_inicio IS NULL OR fecha_fin >= fecha_inicio),
  CONSTRAINT fk_sucursales_creado_por FOREIGN KEY (organizacion_id, creado_por)
    REFERENCES usuarios (organizacion_id, id)
);

-- ---------------------------------------------------------------------
-- permisos: catálogo fijo del sistema, igual para todas las ópticas
-- ---------------------------------------------------------------------
CREATE TABLE permisos (
  codigo      varchar(60)  PRIMARY KEY,
  modulo      varchar(40)  NOT NULL,
  descripcion varchar(200) NOT NULL
);

-- ---------------------------------------------------------------------
-- plantillas de rol: premarcan permisos al crear un usuario
-- ---------------------------------------------------------------------
CREATE TABLE roles_plantilla (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id uuid         NOT NULL REFERENCES organizaciones(id),
  nombre          varchar(80)  NOT NULL,
  descripcion     varchar(200),
  creado_en       timestamptz  NOT NULL DEFAULT now(),
  actualizado_en  timestamptz  NOT NULL DEFAULT now(),
  creado_por      uuid,
  CONSTRAINT uq_roles_org_id UNIQUE (organizacion_id, id),
  CONSTRAINT uq_roles_org_nombre UNIQUE (organizacion_id, nombre),
  CONSTRAINT fk_roles_creado_por FOREIGN KEY (organizacion_id, creado_por)
    REFERENCES usuarios (organizacion_id, id)
);

ALTER TABLE usuarios
  ADD CONSTRAINT fk_usuarios_rol_plantilla FOREIGN KEY (organizacion_id, rol_plantilla_id)
  REFERENCES roles_plantilla (organizacion_id, id);

CREATE TABLE rol_plantilla_permisos (
  organizacion_id  uuid        NOT NULL,
  rol_plantilla_id uuid        NOT NULL,
  permiso_codigo   varchar(60) NOT NULL REFERENCES permisos(codigo),
  PRIMARY KEY (rol_plantilla_id, permiso_codigo),
  CONSTRAINT fk_rpp_rol FOREIGN KEY (organizacion_id, rol_plantilla_id)
    REFERENCES roles_plantilla (organizacion_id, id) ON DELETE CASCADE
);

-- ---------------------------------------------------------------------
-- permisos efectivos de cada usuario (las casillas que marca la administradora)
-- ---------------------------------------------------------------------
CREATE TABLE usuario_permisos (
  organizacion_id uuid        NOT NULL,
  usuario_id      uuid        NOT NULL,
  permiso_codigo  varchar(60) NOT NULL REFERENCES permisos(codigo),
  PRIMARY KEY (usuario_id, permiso_codigo),
  CONSTRAINT fk_up_usuario FOREIGN KEY (organizacion_id, usuario_id)
    REFERENCES usuarios (organizacion_id, id) ON DELETE CASCADE
);

-- ---------------------------------------------------------------------
-- sucursales en las que trabaja cada usuario
-- ---------------------------------------------------------------------
CREATE TABLE usuario_sucursales (
  organizacion_id uuid NOT NULL,
  usuario_id      uuid NOT NULL,
  sucursal_id     uuid NOT NULL,
  PRIMARY KEY (usuario_id, sucursal_id),
  CONSTRAINT fk_us_usuario FOREIGN KEY (organizacion_id, usuario_id)
    REFERENCES usuarios (organizacion_id, id) ON DELETE CASCADE,
  CONSTRAINT fk_us_sucursal FOREIGN KEY (organizacion_id, sucursal_id)
    REFERENCES sucursales (organizacion_id, id)
);
CREATE INDEX ix_usuario_sucursales_sucursal ON usuario_sucursales (sucursal_id);

-- ---------------------------------------------------------------------
-- pacientes: solo datos personales. Lo clínico irá en su propio módulo.
-- ---------------------------------------------------------------------
CREATE TABLE pacientes (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id      uuid          NOT NULL REFERENCES organizaciones(id),
  tipo                 tipo_paciente NOT NULL,
  nro_historia         varchar(30),
  nombres              varchar(100)  NOT NULL,
  apellidos            varchar(100)  NOT NULL,
  ci                   varchar(20),
  fecha_nacimiento     date,
  celular              varchar(30),
  direccion            text,
  ocupacion            varchar(100),
  sucursal_registro_id uuid,
  activo               boolean       NOT NULL DEFAULT true,
  creado_en            timestamptz   NOT NULL DEFAULT now(),
  actualizado_en       timestamptz   NOT NULL DEFAULT now(),
  creado_por           uuid,
  CONSTRAINT uq_pacientes_org_id UNIQUE (organizacion_id, id),
  CONSTRAINT fk_pacientes_sucursal FOREIGN KEY (organizacion_id, sucursal_registro_id)
    REFERENCES sucursales (organizacion_id, id),
  CONSTRAINT fk_pacientes_creado_por FOREIGN KEY (organizacion_id, creado_por)
    REFERENCES usuarios (organizacion_id, id)
);
CREATE UNIQUE INDEX uq_pacientes_org_ci ON pacientes (organizacion_id, ci) WHERE ci IS NOT NULL;
CREATE UNIQUE INDEX uq_pacientes_org_nro_historia ON pacientes (organizacion_id, nro_historia) WHERE nro_historia IS NOT NULL;
CREATE INDEX ix_pacientes_org_nombre ON pacientes (organizacion_id, apellidos, nombres);
CREATE INDEX ix_pacientes_org_celular ON pacientes (organizacion_id, celular);

-- ---------------------------------------------------------------------
-- contadores: numeración propia de cada óptica (Nº HC, Nº de orden…)
-- ---------------------------------------------------------------------
CREATE TABLE contadores (
  organizacion_id uuid        NOT NULL REFERENCES organizaciones(id),
  clave           varchar(40) NOT NULL,
  valor           bigint      NOT NULL DEFAULT 0,
  PRIMARY KEY (organizacion_id, clave)
);

-- ---------------------------------------------------------------------
-- auditoría: solo se inserta, nadie la edita
-- ---------------------------------------------------------------------
CREATE TABLE auditoria (
  id              bigserial PRIMARY KEY,
  organizacion_id uuid        NOT NULL REFERENCES organizaciones(id),
  usuario_id      uuid,
  accion          varchar(40) NOT NULL,
  entidad         varchar(40) NOT NULL,
  entidad_id      uuid,
  detalle         jsonb       NOT NULL DEFAULT '{}'::jsonb,
  creado_en       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_auditoria_usuario FOREIGN KEY (organizacion_id, usuario_id)
    REFERENCES usuarios (organizacion_id, id)
);
CREATE INDEX ix_auditoria_entidad ON auditoria (organizacion_id, entidad, entidad_id);
CREATE INDEX ix_auditoria_fecha ON auditoria (organizacion_id, creado_en);

-- ---------------------------------------------------------------------
-- Row Level Security: cada óptica solo ve lo suyo
-- ---------------------------------------------------------------------
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'usuarios', 'sucursales', 'roles_plantilla', 'rol_plantilla_permisos',
    'usuario_permisos', 'usuario_sucursales', 'pacientes', 'contadores', 'auditoria'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY aislamiento_organizacion ON %I
         USING (organizacion_id = app_organizacion_actual())
         WITH CHECK (organizacion_id = app_organizacion_actual())', t);
  END LOOP;
END
$$;

-- ---------------------------------------------------------------------
-- Catálogo inicial de permisos (borrador, a validar con NALUX)
-- ---------------------------------------------------------------------
INSERT INTO permisos (codigo, modulo, descripcion) VALUES
  ('pacientes.ver',                 'Pacientes',        'Ver pacientes y su ficha'),
  ('pacientes.crear',               'Pacientes',        'Registrar pacientes'),
  ('pacientes.editar',              'Pacientes',        'Editar datos de pacientes'),
  ('clinica.ver',                   'Consulta clínica', 'Ver historias clínicas'),
  ('clinica.registrar',             'Consulta clínica', 'Registrar consultas clínicas'),
  ('cotizador.usar',                'Cotizador',        'Usar el cotizador'),
  ('cotizador.administrar_tarifas', 'Cotizador',        'Editar materiales y tarifas del cotizador'),
  ('inventario.ver',                'Inventario',       'Ver inventario'),
  ('inventario.editar',             'Inventario',       'Crear y editar productos y stock'),
  ('inventario.ver_costos',         'Inventario',       'Ver precios de compra'),
  ('inventario.carga_masiva',       'Inventario',       'Cargar inventario con plantilla'),
  ('ventas.ver',                    'Ventas y órdenes', 'Ver ventas y órdenes'),
  ('ventas.registrar',              'Ventas y órdenes', 'Registrar ventas, anticipos y órdenes'),
  ('ventas.anular',                 'Ventas y órdenes', 'Anular ventas'),
  ('caja.ver_propia',               'Caja',             'Ver su propia caja'),
  ('caja.ver_sucursal',             'Caja',             'Ver la caja de toda la sucursal'),
  ('caja.registrar_egreso',         'Caja',             'Registrar egresos de caja'),
  ('reportes.ver',                  'Reportes',         'Ver reportes'),
  ('web.administrar',               'Web y catálogo',   'Administrar la web y el catálogo'),
  ('usuarios.administrar',          'Administración',   'Crear usuarios y asignar permisos'),
  ('sucursales.administrar',        'Administración',   'Crear sucursales y campañas'),
  ('configuracion.administrar',     'Administración',   'Cambiar la configuración de la óptica');

-- ---------------------------------------------------------------------
-- Privilegios del usuario del backend (nalux_app), si existe
-- ---------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nalux_app') THEN
    GRANT USAGE ON SCHEMA public TO nalux_app;
    GRANT SELECT ON organizaciones, permisos TO nalux_app;
    GRANT SELECT, INSERT, UPDATE ON usuarios, sucursales, roles_plantilla, pacientes, contadores TO nalux_app;
    GRANT SELECT, INSERT, DELETE ON rol_plantilla_permisos, usuario_permisos, usuario_sucursales TO nalux_app;
    GRANT SELECT, INSERT ON auditoria TO nalux_app;
    GRANT USAGE ON SEQUENCE auditoria_id_seq TO nalux_app;
    GRANT EXECUTE ON FUNCTION app_organizacion_actual() TO nalux_app;
  ELSE
    RAISE NOTICE 'El usuario nalux_app no existe: ejecuta sql/00_crear_base_y_roles.sql y vuelve a migrar.';
  END IF;
END
$$;
