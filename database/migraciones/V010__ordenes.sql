-- =====================================================================
-- V010 · Órdenes de trabajo (H8, parte B)
--
-- - Etapas: CATÁLOGO EDITABLE por óptica, ordenado (posicion). Las etapas reales
--   están pendientes de la dueña: SIN valores en la migración (los de ejemplo,
--   solo en semillas/demo.sql). Una etapa puede marcarse "cierra la orden" para
--   separar las pendientes de las terminadas; la dueña decide cuál (B2).
-- - Orden de trabajo: una por venta con cristales, creada en la misma transacción
--   que la venta (B1). Copia la graduación usada (B4): completa si vino de una
--   medida del paciente; si se escribió a mano, esfera, cilindro y eje de las
--   líneas más ADD y DIP escritos en la orden. Después no se edita la graduación;
--   solo los datos del laboratorio (laboratorio, montura, indicaciones, fecha prometida).
-- - Historial de etapas: solo se inserta. La etapa actual de la orden la actualiza
--   un trigger. Se puede pasar a cualquier etapa activa (sin reglas de transición).
-- - Una orden de una venta anulada ya no cambia (SQLSTATE NX003).
--
-- Se ejecuta con el usuario dueño (nalux): pnpm db:migrar
-- Para deshacer: V010__ordenes.down.sql (pnpm db:revertir)
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Etapas (catálogo editable)
-- ---------------------------------------------------------------------
CREATE TABLE etapas_orden (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id uuid        NOT NULL REFERENCES organizaciones(id),
  nombre          varchar(60) NOT NULL CHECK (btrim(nombre) <> ''),
  posicion        integer     NOT NULL CHECK (posicion >= 1),
  cierra_orden    boolean     NOT NULL DEFAULT false,
  activo          boolean     NOT NULL DEFAULT true,
  creado_en       timestamptz NOT NULL DEFAULT now(),
  actualizado_en  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_etapas_orden_org_id UNIQUE (organizacion_id, id)
);
CREATE UNIQUE INDEX uq_etapas_orden_nombre ON etapas_orden (organizacion_id, sin_tildes(nombre));
CREATE INDEX ix_etapas_orden_posicion ON etapas_orden (organizacion_id, posicion);

-- ---------------------------------------------------------------------
-- 2. Órdenes de trabajo
-- ---------------------------------------------------------------------
CREATE TABLE ordenes_trabajo (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id      uuid         NOT NULL REFERENCES organizaciones(id),
  numero               varchar(30)  NOT NULL,
  venta_id             uuid         NOT NULL,
  -- Copias de la venta, para filtrar por sucursal y por paciente sin unir.
  sucursal_id          uuid         NOT NULL,
  paciente_id          uuid,
  -- Medida del paciente de la que salió la graduación (si se usó una).
  medida_id            uuid,
  esfera_od            numeric(5,2),
  cilindro_od          numeric(5,2),
  eje_od               smallint     CHECK (eje_od >= 0),
  add_od               numeric(5,2),
  dip_od               numeric(4,1) CHECK (dip_od >= 0),
  esfera_oi            numeric(5,2),
  cilindro_oi          numeric(5,2),
  eje_oi               smallint     CHECK (eje_oi >= 0),
  add_oi               numeric(5,2),
  dip_oi               numeric(4,1) CHECK (dip_oi >= 0),
  dip_total            numeric(4,1) CHECK (dip_total >= 0),
  -- Datos para el laboratorio (texto libre: el formato real está pendiente).
  laboratorio          varchar(150) CHECK (btrim(laboratorio) <> ''),
  montura              varchar(200) CHECK (btrim(montura) <> ''),
  indicaciones         varchar(1000) CHECK (btrim(indicaciones) <> ''),
  fecha_prometida      date,
  etapa_actual_id      uuid,
  etapa_actualizada_en timestamptz,
  creado_por           uuid         NOT NULL,
  creado_en            timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT uq_ordenes_org_id UNIQUE (organizacion_id, id),
  CONSTRAINT uq_ordenes_numero UNIQUE (organizacion_id, numero),
  -- Una orden por venta.
  CONSTRAINT uq_ordenes_venta UNIQUE (organizacion_id, venta_id),
  CONSTRAINT fk_ordenes_venta FOREIGN KEY (organizacion_id, venta_id) REFERENCES ventas (organizacion_id, id),
  CONSTRAINT fk_ordenes_sucursal FOREIGN KEY (organizacion_id, sucursal_id) REFERENCES sucursales (organizacion_id, id),
  CONSTRAINT fk_ordenes_paciente FOREIGN KEY (organizacion_id, paciente_id) REFERENCES pacientes (organizacion_id, id),
  CONSTRAINT fk_ordenes_medida FOREIGN KEY (organizacion_id, medida_id) REFERENCES medidas (organizacion_id, id),
  CONSTRAINT fk_ordenes_etapa FOREIGN KEY (organizacion_id, etapa_actual_id) REFERENCES etapas_orden (organizacion_id, id),
  CONSTRAINT fk_ordenes_creado_por FOREIGN KEY (organizacion_id, creado_por) REFERENCES usuarios (organizacion_id, id)
);
CREATE INDEX ix_ordenes_fecha ON ordenes_trabajo (organizacion_id, creado_en DESC);
CREATE INDEX ix_ordenes_etapa ON ordenes_trabajo (organizacion_id, etapa_actual_id);
CREATE INDEX ix_ordenes_paciente ON ordenes_trabajo (organizacion_id, paciente_id) WHERE paciente_id IS NOT NULL;

-- ---------------------------------------------------------------------
-- 3. Historial de etapas
-- ---------------------------------------------------------------------
CREATE TABLE orden_etapas_historial (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id uuid         NOT NULL REFERENCES organizaciones(id),
  orden_id        uuid         NOT NULL,
  etapa_id        uuid         NOT NULL,
  usuario_id      uuid         NOT NULL,
  nota            varchar(300) CHECK (btrim(nota) <> ''),
  -- clock_timestamp: la creación de la orden y su primera etapa quedan en orden.
  creado_en       timestamptz  NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT uq_orden_historial_org_id UNIQUE (organizacion_id, id),
  CONSTRAINT fk_orden_historial_orden FOREIGN KEY (organizacion_id, orden_id) REFERENCES ordenes_trabajo (organizacion_id, id),
  CONSTRAINT fk_orden_historial_etapa FOREIGN KEY (organizacion_id, etapa_id) REFERENCES etapas_orden (organizacion_id, id),
  CONSTRAINT fk_orden_historial_usuario FOREIGN KEY (organizacion_id, usuario_id) REFERENCES usuarios (organizacion_id, id)
);
CREATE INDEX ix_orden_historial_orden ON orden_etapas_historial (organizacion_id, orden_id, creado_en);

-- Antes de anotar una etapa: la orden no puede ser de una venta anulada (NX003) y la
-- etapa debe estar activa (NX006). Después: la etapa pasa a ser la actual de la orden
-- (SECURITY DEFINER: nalux_app no puede cambiar etapa_actual_id directamente).
CREATE FUNCTION registrar_etapa_orden() RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_estado varchar(10);
  v_activa boolean;
BEGIN
  IF NEW.organizacion_id IS DISTINCT FROM app_organizacion_actual() THEN
    RAISE EXCEPTION 'Sin contexto de organización';
  END IF;
  SELECT v.estado INTO v_estado
    FROM ordenes_trabajo o
    JOIN ventas v ON v.organizacion_id = o.organizacion_id AND v.id = o.venta_id
   WHERE o.organizacion_id = NEW.organizacion_id AND o.id = NEW.orden_id
     FOR UPDATE OF o;
  IF v_estado = 'anulada' THEN
    RAISE EXCEPTION 'La venta de esta orden está anulada' USING ERRCODE = 'NX003';
  END IF;
  SELECT e.activo INTO v_activa FROM etapas_orden e WHERE e.organizacion_id = NEW.organizacion_id AND e.id = NEW.etapa_id;
  IF v_activa IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'La etapa no está activa' USING ERRCODE = 'NX006';
  END IF;
  UPDATE ordenes_trabajo
     SET etapa_actual_id = NEW.etapa_id, etapa_actualizada_en = NEW.creado_en
   WHERE organizacion_id = NEW.organizacion_id AND id = NEW.orden_id;
  RETURN NEW;
END
$$;

CREATE TRIGGER tg_orden_historial_registrar
  BEFORE INSERT ON orden_etapas_historial
  FOR EACH ROW EXECUTE FUNCTION registrar_etapa_orden();

-- Los datos del laboratorio de una orden de venta anulada ya no cambian.
CREATE FUNCTION proteger_orden_anulada() RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM ventas v WHERE v.organizacion_id = NEW.organizacion_id AND v.id = NEW.venta_id AND v.estado = 'anulada') THEN
    RAISE EXCEPTION 'La venta de esta orden está anulada' USING ERRCODE = 'NX003';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER tg_ordenes_proteger
  BEFORE UPDATE OF laboratorio, montura, indicaciones, fecha_prometida ON ordenes_trabajo
  FOR EACH ROW EXECUTE FUNCTION proteger_orden_anulada();

-- ---------------------------------------------------------------------
-- 4. RLS
-- ---------------------------------------------------------------------
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['etapas_orden', 'ordenes_trabajo', 'orden_etapas_historial'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY aislamiento_organizacion ON %I
         USING (organizacion_id = app_organizacion_actual())
         WITH CHECK (organizacion_id = app_organizacion_actual())', t);
  END LOOP;
END
$$;

-- ---------------------------------------------------------------------
-- 5. Privilegios de nalux_app (sin DELETE: nada se borra)
-- ---------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nalux_app') THEN
    GRANT SELECT, INSERT, UPDATE ON etapas_orden TO nalux_app;
    -- La graduación copiada y la etapa actual no se cambian desde la API.
    GRANT SELECT, INSERT ON ordenes_trabajo TO nalux_app;
    GRANT UPDATE (laboratorio, montura, indicaciones, fecha_prometida) ON ordenes_trabajo TO nalux_app;
    GRANT SELECT, INSERT ON orden_etapas_historial TO nalux_app;
  ELSE
    RAISE NOTICE 'El usuario nalux_app no existe: ejecuta sql/00_crear_base_y_roles.sql y vuelve a migrar.';
  END IF;
END
$$;
