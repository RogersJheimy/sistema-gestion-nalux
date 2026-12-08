-- =====================================================================
-- V008 · Cotizador (H7) y receta externa
--
-- - Materiales de cristal (Q1, Q2, Q7): código numérico único por óptica,
--   nombre y clasificación opcional (tipo de lente, tratamiento) desde un
--   catálogo editable. SIN materiales ni precios en la migración: los de
--   ejemplo están solo en semillas/demo.sql y son ficticios.
-- - Tarifas por material y rangos CERRADOS [desde, hasta] de esfera y de
--   cilindro, con vigencia (Q3, Q5). Dos tarifas activas del mismo material no
--   pueden solaparse en esfera, cilindro y vigencia a la vez: lo impide la base
--   con una restricción EXCLUDE (btree_gist).
-- - El cotizador NO toca el inventario (Q9) ni guarda cotizaciones (Q10).
-- - Medidas: receta externa con fecha de la receta y quién la emitió; las
--   medidas se anulan (activo = false), nunca se borran.
--
-- Se ejecuta con el usuario dueño (nalux): pnpm db:migrar
-- Para deshacer: V008__cotizador.down.sql (pnpm db:revertir)
-- =====================================================================

-- btree_gist es "trusted": la crea el dueño de la base sin superusuario.
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- ---------------------------------------------------------------------
-- 1. Clasificación de materiales (catálogo editable)
-- ---------------------------------------------------------------------
CREATE TYPE tipo_clasificacion_cristal AS ENUM ('tipo_lente', 'tratamiento');

CREATE TABLE clasificaciones_cristal (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id uuid                       NOT NULL REFERENCES organizaciones(id),
  tipo            tipo_clasificacion_cristal NOT NULL,
  nombre          varchar(80)                NOT NULL CHECK (btrim(nombre) <> ''),
  activo          boolean                    NOT NULL DEFAULT true,
  creado_en       timestamptz                NOT NULL DEFAULT now(),
  actualizado_en  timestamptz                NOT NULL DEFAULT now(),
  CONSTRAINT uq_clasificaciones_cristal_org_id UNIQUE (organizacion_id, id)
);
CREATE UNIQUE INDEX uq_clasificaciones_cristal_nombre ON clasificaciones_cristal (organizacion_id, tipo, sin_tildes(nombre));

-- ---------------------------------------------------------------------
-- 2. Materiales
-- ---------------------------------------------------------------------
CREATE TABLE materiales_cristal (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id uuid         NOT NULL REFERENCES organizaciones(id),
  -- Código numérico corto para elegirlo rápido (Q7). Texto: conserva ceros a la izquierda.
  codigo          varchar(10)  NOT NULL CHECK (codigo ~ '^[0-9]{1,10}$'),
  nombre          varchar(150) NOT NULL CHECK (btrim(nombre) <> ''),
  tipo_lente_id   uuid,
  tratamiento_id  uuid,
  activo          boolean      NOT NULL DEFAULT true,
  creado_en       timestamptz  NOT NULL DEFAULT now(),
  actualizado_en  timestamptz  NOT NULL DEFAULT now(),
  creado_por      uuid,
  CONSTRAINT uq_materiales_cristal_org_id UNIQUE (organizacion_id, id),
  CONSTRAINT fk_materiales_tipo_lente FOREIGN KEY (organizacion_id, tipo_lente_id) REFERENCES clasificaciones_cristal (organizacion_id, id),
  CONSTRAINT fk_materiales_tratamiento FOREIGN KEY (organizacion_id, tratamiento_id) REFERENCES clasificaciones_cristal (organizacion_id, id),
  CONSTRAINT fk_materiales_creado_por FOREIGN KEY (organizacion_id, creado_por) REFERENCES usuarios (organizacion_id, id)
);
-- El índice único sirve también para buscar por prefijo del código (text_pattern_ops).
CREATE UNIQUE INDEX uq_materiales_cristal_codigo ON materiales_cristal (organizacion_id, codigo text_pattern_ops);
CREATE INDEX ix_materiales_cristal_nombre ON materiales_cristal USING gin (sin_tildes(nombre) gin_trgm_ops);

-- ---------------------------------------------------------------------
-- 3. Tarifas por rangos
-- ---------------------------------------------------------------------
CREATE TABLE tarifas_cristal (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id uuid          NOT NULL REFERENCES organizaciones(id),
  material_id     uuid          NOT NULL,
  esfera_desde    numeric(5,2)  NOT NULL,
  esfera_hasta    numeric(5,2)  NOT NULL,
  cilindro_desde  numeric(5,2)  NOT NULL,
  cilindro_hasta  numeric(5,2)  NOT NULL,
  precio          numeric(10,2) NOT NULL CHECK (precio >= 0),
  vigente_desde   date          NOT NULL DEFAULT CURRENT_DATE,
  vigente_hasta   date,
  activo          boolean       NOT NULL DEFAULT true,
  creado_en       timestamptz   NOT NULL DEFAULT now(),
  actualizado_en  timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT uq_tarifas_cristal_org_id UNIQUE (organizacion_id, id),
  CONSTRAINT fk_tarifas_material FOREIGN KEY (organizacion_id, material_id) REFERENCES materiales_cristal (organizacion_id, id),
  CONSTRAINT ck_tarifas_esfera CHECK (esfera_desde <= esfera_hasta),
  CONSTRAINT ck_tarifas_cilindro CHECK (cilindro_desde <= cilindro_hasta),
  CONSTRAINT ck_tarifas_vigencia CHECK (vigente_hasta IS NULL OR vigente_desde <= vigente_hasta),
  -- Rangos cerrados: [0, 2] y [2, 4] se solapan en 2.00; [0, 2] y [2.25, 4] no.
  CONSTRAINT ex_tarifas_solapadas EXCLUDE USING gist (
    organizacion_id WITH =,
    material_id WITH =,
    numrange(esfera_desde, esfera_hasta, '[]') WITH &&,
    numrange(cilindro_desde, cilindro_hasta, '[]') WITH &&,
    daterange(vigente_desde, vigente_hasta, '[]') WITH &&
  ) WHERE (activo)
);
CREATE INDEX ix_tarifas_cristal_material ON tarifas_cristal (organizacion_id, material_id) WHERE activo;

-- ---------------------------------------------------------------------
-- 4. Medidas: receta externa y anulación
-- ---------------------------------------------------------------------
ALTER TABLE medidas
  ADD COLUMN fecha_receta date,
  ADD COLUMN emitida_por  varchar(150) CHECK (btrim(emitida_por) <> ''),
  ADD COLUMN activo       boolean NOT NULL DEFAULT true,
  ADD CONSTRAINT ck_medidas_receta CHECK (origen <> 'receta_externa' OR fecha_receta IS NOT NULL);
CREATE INDEX ix_medidas_ultima ON medidas (organizacion_id, paciente_id, fecha DESC) WHERE activo;

-- ---------------------------------------------------------------------
-- 5. RLS
-- ---------------------------------------------------------------------
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['clasificaciones_cristal', 'materiales_cristal', 'tarifas_cristal'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY aislamiento_organizacion ON %I
         USING (organizacion_id = app_organizacion_actual())
         WITH CHECK (organizacion_id = app_organizacion_actual())', t);
  END LOOP;
END
$$;

-- ---------------------------------------------------------------------
-- 6. Privilegios de nalux_app (sin DELETE: se desactiva, no se borra)
-- ---------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nalux_app') THEN
    GRANT SELECT, INSERT, UPDATE ON clasificaciones_cristal, materiales_cristal, tarifas_cristal TO nalux_app;
    -- Una medida solo se anula: UPDATE únicamente de la columna activo.
    GRANT UPDATE (activo) ON medidas TO nalux_app;
  ELSE
    RAISE NOTICE 'El usuario nalux_app no existe: ejecuta sql/00_crear_base_y_roles.sql y vuelve a migrar.';
  END IF;
END
$$;
