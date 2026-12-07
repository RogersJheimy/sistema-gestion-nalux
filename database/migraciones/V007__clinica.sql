-- =====================================================================
-- V007 · Consulta clínica (H6)
--
-- Datos clínicos SEPARADOS de los datos personales del paciente (regla 6):
-- tablas propias, con RLS por óptica; la API solo las toca con clinica.ver
-- (leer) y clinica.registrar (escribir).
--
-- - consultas: encabezado (paciente, sucursal, profesional, fecha y hora),
--   motivo, diagnóstico, tratamiento y control (texto). Estado borrador →
--   cerrada. Una consulta cerrada NO se edita (trigger): solo se le agregan
--   notas (consulta_notas) y fotos.
-- - consulta_antecedentes: por consulta, precargados con los de la anterior
--   (decisión C7 de Roger, 06/12/2026).
-- - consulta_valores: evaluaciones como (sección, campo, ojo, valor). La lista
--   de secciones y campos está en el código (backend/src/clinica/formulario.ts),
--   según la ficha impresa y el formulario digital: sumar evaluaciones (C4) o el
--   valor AO no exige migración (C6, C8).
-- - consulta_refracciones: anterior, autorrefractometría y final, en columnas
--   numéricas; DIP por ojo con total opcional y ADD por ojo solo en la final (C9).
--   Sin rangos ni pasos: el backend valida solo el formato (C13).
-- - medidas: la medida del paciente. Origen "consulta" (se genera al cerrar
--   una consulta con refracción final) o "receta_externa" (preparado; la
--   captura de la receta externa está pendiente).
-- - consulta_adjuntos: metadatos de las fotos; el archivo está en ARCHIVOS_DIR,
--   fuera de la base (C11).
--
-- Se ejecuta con el usuario dueño (nalux): pnpm db:migrar
-- Para deshacer: V007__clinica.down.sql (pnpm db:revertir)
-- =====================================================================

CREATE TYPE estado_consulta AS ENUM ('borrador', 'cerrada');
CREATE TYPE ojo_clinico AS ENUM ('od', 'oi', 'ao');
CREATE TYPE tipo_refraccion AS ENUM ('anterior', 'autorrefractometria', 'final');
CREATE TYPE origen_medida AS ENUM ('consulta', 'receta_externa');

-- ---------------------------------------------------------------------
-- 1. Consultas
-- ---------------------------------------------------------------------
CREATE TABLE consultas (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id uuid            NOT NULL REFERENCES organizaciones(id),
  paciente_id     uuid            NOT NULL,
  sucursal_id     uuid            NOT NULL,
  profesional_id  uuid            NOT NULL,
  fecha_hora      timestamptz     NOT NULL DEFAULT now(),
  motivo          text            NOT NULL CHECK (btrim(motivo) <> '' AND length(motivo) <= 2000),
  diagnostico     text            CHECK (length(diagnostico) <= 4000),
  tratamiento     text            CHECK (length(tratamiento) <= 4000),
  control         text            CHECK (length(control) <= 2000),
  estado          estado_consulta NOT NULL DEFAULT 'borrador',
  cerrada_en      timestamptz,
  cerrada_por     uuid,
  creado_en       timestamptz     NOT NULL DEFAULT now(),
  actualizado_en  timestamptz     NOT NULL DEFAULT now(),
  CONSTRAINT uq_consultas_org_id UNIQUE (organizacion_id, id),
  CONSTRAINT fk_consultas_paciente FOREIGN KEY (organizacion_id, paciente_id) REFERENCES pacientes (organizacion_id, id),
  CONSTRAINT fk_consultas_sucursal FOREIGN KEY (organizacion_id, sucursal_id) REFERENCES sucursales (organizacion_id, id),
  CONSTRAINT fk_consultas_profesional FOREIGN KEY (organizacion_id, profesional_id) REFERENCES usuarios (organizacion_id, id),
  CONSTRAINT fk_consultas_cerrada_por FOREIGN KEY (organizacion_id, cerrada_por) REFERENCES usuarios (organizacion_id, id),
  CONSTRAINT ck_consultas_cierre CHECK ((estado = 'cerrada') = (cerrada_en IS NOT NULL AND cerrada_por IS NOT NULL))
);
CREATE INDEX ix_consultas_paciente ON consultas (organizacion_id, paciente_id, fecha_hora DESC);
CREATE INDEX ix_consultas_fecha ON consultas (organizacion_id, fecha_hora DESC);
CREATE INDEX ix_consultas_profesional ON consultas (organizacion_id, profesional_id);

CREATE TABLE consulta_antecedentes (
  organizacion_id uuid        NOT NULL REFERENCES organizaciones(id),
  consulta_id     uuid        NOT NULL,
  oculares        text        CHECK (length(oculares) <= 4000),
  sistemicos      text        CHECK (length(sistemicos) <= 4000),
  farmacologicos  text        CHECK (length(farmacologicos) <= 4000),
  familiares      text        CHECK (length(familiares) <= 4000),
  actualizado_en  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organizacion_id, consulta_id),
  CONSTRAINT fk_antecedentes_consulta FOREIGN KEY (organizacion_id, consulta_id) REFERENCES consultas (organizacion_id, id)
);

-- Una fila por (sección, campo, ojo). ojo NULL = dato que no es de un ojo (p. ej. el método de la PIO).
-- Un valor que se borra en el formulario queda en NULL (nalux_app no tiene DELETE).
CREATE TABLE consulta_valores (
  organizacion_id uuid        NOT NULL REFERENCES organizaciones(id),
  consulta_id     uuid        NOT NULL,
  seccion         varchar(40) NOT NULL CHECK (seccion ~ '^[a-z_]{1,40}$'),
  campo           varchar(40) NOT NULL CHECK (campo ~ '^[a-z0-9_]{1,40}$'),
  ojo             ojo_clinico,
  valor           text        CHECK (length(valor) <= 4000),
  actualizado_en  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_consulta_valores UNIQUE NULLS NOT DISTINCT (organizacion_id, consulta_id, seccion, campo, ojo),
  CONSTRAINT fk_valores_consulta FOREIGN KEY (organizacion_id, consulta_id) REFERENCES consultas (organizacion_id, id)
);

CREATE TABLE consulta_refracciones (
  organizacion_id uuid            NOT NULL REFERENCES organizaciones(id),
  consulta_id     uuid            NOT NULL,
  tipo            tipo_refraccion NOT NULL,
  esfera_od       numeric(5,2),
  cilindro_od     numeric(5,2),
  eje_od          smallint        CHECK (eje_od >= 0),
  esfera_oi       numeric(5,2),
  cilindro_oi     numeric(5,2),
  eje_oi          smallint        CHECK (eje_oi >= 0),
  dip_od          numeric(4,1)    CHECK (dip_od >= 0),
  dip_oi          numeric(4,1)    CHECK (dip_oi >= 0),
  dip_total       numeric(4,1)    CHECK (dip_total >= 0),
  add_od          numeric(5,2),
  add_oi          numeric(5,2),
  actualizado_en  timestamptz     NOT NULL DEFAULT now(),
  PRIMARY KEY (organizacion_id, consulta_id, tipo),
  CONSTRAINT fk_refracciones_consulta FOREIGN KEY (organizacion_id, consulta_id) REFERENCES consultas (organizacion_id, id),
  -- DIP y ADD solo en la refracción final (ficha impresa).
  CONSTRAINT ck_refracciones_dip_add CHECK (
    tipo = 'final' OR (dip_od IS NULL AND dip_oi IS NULL AND dip_total IS NULL AND add_od IS NULL AND add_oi IS NULL))
);

CREATE TABLE consulta_notas (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id uuid        NOT NULL REFERENCES organizaciones(id),
  consulta_id     uuid        NOT NULL,
  texto           text        NOT NULL CHECK (btrim(texto) <> '' AND length(texto) <= 4000),
  usuario_id      uuid        NOT NULL,
  creado_en       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_notas_consulta FOREIGN KEY (organizacion_id, consulta_id) REFERENCES consultas (organizacion_id, id),
  CONSTRAINT fk_notas_usuario FOREIGN KEY (organizacion_id, usuario_id) REFERENCES usuarios (organizacion_id, id)
);
CREATE INDEX ix_consulta_notas ON consulta_notas (organizacion_id, consulta_id, creado_en);

CREATE TABLE consulta_adjuntos (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id uuid         NOT NULL REFERENCES organizaciones(id),
  consulta_id     uuid         NOT NULL,
  nombre_original varchar(200) NOT NULL,
  tipo            varchar(20)  NOT NULL CHECK (tipo IN ('image/jpeg', 'image/png', 'image/webp')),
  tamano          integer      NOT NULL CHECK (tamano > 0),
  -- Ruta relativa dentro de ARCHIVOS_DIR (la genera el backend; nunca el nombre del cliente).
  ruta            varchar(300) NOT NULL CHECK (ruta ~ '^[0-9a-f/-]+\.(jpg|png|webp)$'),
  descripcion     varchar(200),
  activo          boolean      NOT NULL DEFAULT true,
  subido_por      uuid         NOT NULL,
  creado_en       timestamptz  NOT NULL DEFAULT now(),
  actualizado_en  timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT uq_consulta_adjuntos_org_id UNIQUE (organizacion_id, id),
  CONSTRAINT fk_adjuntos_consulta FOREIGN KEY (organizacion_id, consulta_id) REFERENCES consultas (organizacion_id, id),
  CONSTRAINT fk_adjuntos_usuario FOREIGN KEY (organizacion_id, subido_por) REFERENCES usuarios (organizacion_id, id)
);
CREATE INDEX ix_consulta_adjuntos ON consulta_adjuntos (organizacion_id, consulta_id);

-- ---------------------------------------------------------------------
-- 2. Medidas del paciente
-- ---------------------------------------------------------------------
CREATE TABLE medidas (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id uuid          NOT NULL REFERENCES organizaciones(id),
  paciente_id     uuid          NOT NULL,
  origen          origen_medida NOT NULL,
  consulta_id     uuid,
  fecha           timestamptz   NOT NULL DEFAULT now(),
  esfera_od       numeric(5,2),
  cilindro_od     numeric(5,2),
  eje_od          smallint      CHECK (eje_od >= 0),
  esfera_oi       numeric(5,2),
  cilindro_oi     numeric(5,2),
  eje_oi          smallint      CHECK (eje_oi >= 0),
  dip_od          numeric(4,1)  CHECK (dip_od >= 0),
  dip_oi          numeric(4,1)  CHECK (dip_oi >= 0),
  dip_total       numeric(4,1)  CHECK (dip_total >= 0),
  add_od          numeric(5,2),
  add_oi          numeric(5,2),
  notas           text          CHECK (length(notas) <= 2000),
  creado_por      uuid          NOT NULL,
  creado_en       timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT uq_medidas_org_id UNIQUE (organizacion_id, id),
  CONSTRAINT fk_medidas_paciente FOREIGN KEY (organizacion_id, paciente_id) REFERENCES pacientes (organizacion_id, id),
  CONSTRAINT fk_medidas_consulta FOREIGN KEY (organizacion_id, consulta_id) REFERENCES consultas (organizacion_id, id),
  CONSTRAINT fk_medidas_creado_por FOREIGN KEY (organizacion_id, creado_por) REFERENCES usuarios (organizacion_id, id),
  CONSTRAINT ck_medidas_origen CHECK ((origen = 'consulta') = (consulta_id IS NOT NULL))
);
-- Una consulta genera a lo sumo una medida.
CREATE UNIQUE INDEX uq_medidas_consulta ON medidas (organizacion_id, consulta_id) WHERE consulta_id IS NOT NULL;
CREATE INDEX ix_medidas_paciente ON medidas (organizacion_id, paciente_id, fecha DESC);

-- ---------------------------------------------------------------------
-- 3. Una consulta cerrada no se modifica (además de la regla de la API)
-- ---------------------------------------------------------------------
-- Error propio NX002 para que la API responda 409 aunque el UPDATE llegue por otro camino.
CREATE FUNCTION proteger_consulta_cerrada() RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_estado estado_consulta;
BEGIN
  IF TG_TABLE_NAME = 'consultas' THEN
    v_estado := OLD.estado;
  ELSE
    SELECT estado INTO v_estado FROM consultas
     WHERE organizacion_id = NEW.organizacion_id AND id = NEW.consulta_id;
  END IF;
  IF v_estado = 'cerrada' THEN
    RAISE EXCEPTION 'La consulta está cerrada: no se puede modificar' USING ERRCODE = 'NX002';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER tg_consultas_proteger BEFORE UPDATE ON consultas
  FOR EACH ROW EXECUTE FUNCTION proteger_consulta_cerrada();
CREATE TRIGGER tg_antecedentes_proteger BEFORE INSERT OR UPDATE ON consulta_antecedentes
  FOR EACH ROW EXECUTE FUNCTION proteger_consulta_cerrada();
CREATE TRIGGER tg_valores_proteger BEFORE INSERT OR UPDATE ON consulta_valores
  FOR EACH ROW EXECUTE FUNCTION proteger_consulta_cerrada();
CREATE TRIGGER tg_refracciones_proteger BEFORE INSERT OR UPDATE ON consulta_refracciones
  FOR EACH ROW EXECUTE FUNCTION proteger_consulta_cerrada();
-- Las fotos se pueden AGREGAR a una consulta cerrada, pero no quitar ni cambiar.
CREATE TRIGGER tg_adjuntos_proteger BEFORE UPDATE ON consulta_adjuntos
  FOR EACH ROW EXECUTE FUNCTION proteger_consulta_cerrada();

-- ---------------------------------------------------------------------
-- 4. Row Level Security
-- ---------------------------------------------------------------------
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'consultas', 'consulta_antecedentes', 'consulta_valores', 'consulta_refracciones',
    'consulta_notas', 'consulta_adjuntos', 'medidas'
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
-- 5. Privilegios de nalux_app (sin DELETE en ninguna; notas y medidas solo se insertan)
-- ---------------------------------------------------------------------
REVOKE ALL ON FUNCTION proteger_consulta_cerrada() FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nalux_app') THEN
    GRANT SELECT, INSERT, UPDATE ON consultas, consulta_antecedentes, consulta_valores, consulta_refracciones, consulta_adjuntos TO nalux_app;
    GRANT SELECT, INSERT ON consulta_notas, medidas TO nalux_app;
  ELSE
    RAISE NOTICE 'El usuario nalux_app no existe: ejecuta sql/00_crear_base_y_roles.sql y vuelve a migrar.';
  END IF;
END
$$;
