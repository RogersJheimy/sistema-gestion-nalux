-- =====================================================================
-- V011 · Caja (H9): movimientos de caja por sucursal y usuario
--
-- - Cada PAGO de una venta genera su INGRESO de caja y cada REVERSIÓN (al anular la
--   venta) su EGRESO, en la misma transacción: lo hace un trigger sobre `pagos`, así
--   ningún camino de la API puede olvidarlo. La API no puede escribir movimientos de
--   origen pago o reversión por su cuenta.
-- - K5 (Roger, 08/12/2026): el egreso de una reversión queda a nombre de quien anula,
--   en la sucursal donde se cobró el pago (es la fila de `pagos` de la reversión).
-- - Egresos manuales con tipo de un CATÁLOGO EDITABLE (sin valores en la migración;
--   los de ejemplo, solo en semillas/demo.sql), medio de pago y comprobante opcional
--   (número y/o archivo, K7).
-- - K6: un egreso manual mal registrado se ANULA con motivo (no se borra ni se edita);
--   deja de sumar. Los movimientos de pagos no se anulan aquí: se anula la venta.
-- - Apertura, cierre y arqueo: PENDIENTES de la dueña (no se implementan).
--
-- Se ejecuta con el usuario dueño (nalux): pnpm db:migrar
-- Para deshacer: V011__caja.down.sql (pnpm db:revertir)
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Tipos de egreso (catálogo editable)
-- ---------------------------------------------------------------------
CREATE TABLE tipos_egreso (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id uuid        NOT NULL REFERENCES organizaciones(id),
  nombre          varchar(60) NOT NULL CHECK (btrim(nombre) <> ''),
  activo          boolean     NOT NULL DEFAULT true,
  creado_en       timestamptz NOT NULL DEFAULT now(),
  actualizado_en  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_tipos_egreso_org_id UNIQUE (organizacion_id, id)
);
CREATE UNIQUE INDEX uq_tipos_egreso_nombre ON tipos_egreso (organizacion_id, sin_tildes(nombre));

-- ---------------------------------------------------------------------
-- 2. Movimientos de caja
-- ---------------------------------------------------------------------
CREATE TYPE tipo_movimiento_caja AS ENUM ('ingreso', 'egreso');
CREATE TYPE origen_movimiento_caja AS ENUM ('pago', 'reversion', 'egreso_manual');

CREATE TABLE movimientos_caja (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id    uuid          NOT NULL REFERENCES organizaciones(id),
  sucursal_id        uuid          NOT NULL,
  usuario_id         uuid          NOT NULL,
  tipo               tipo_movimiento_caja   NOT NULL,
  origen             origen_movimiento_caja NOT NULL,
  -- Siempre positivo: el signo lo da el tipo.
  monto              numeric(12,2) NOT NULL CHECK (monto > 0),
  medio_pago_id      uuid          NOT NULL,
  -- Pago o reversión de origen (uno a uno) y su venta.
  pago_id            uuid,
  venta_id           uuid,
  -- Egreso manual.
  tipo_egreso_id     uuid,
  descripcion        varchar(300)  CHECK (btrim(descripcion) <> ''),
  comprobante_numero varchar(60)   CHECK (btrim(comprobante_numero) <> ''),
  -- Archivo del comprobante en ARCHIVOS_DIR (ruta relativa generada por el servidor).
  comprobante_ruta   varchar(300),
  comprobante_tipo   varchar(40),
  comprobante_nombre varchar(200),
  -- Anulación de un egreso manual (K6).
  motivo_anulacion   varchar(300)  CHECK (btrim(motivo_anulacion) <> ''),
  anulado_en         timestamptz,
  anulado_por        uuid,
  creado_en          timestamptz   NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT uq_movimientos_caja_org_id UNIQUE (organizacion_id, id),
  CONSTRAINT uq_movimientos_caja_pago UNIQUE (organizacion_id, pago_id),
  CONSTRAINT fk_movimientos_caja_sucursal FOREIGN KEY (organizacion_id, sucursal_id) REFERENCES sucursales (organizacion_id, id),
  CONSTRAINT fk_movimientos_caja_usuario FOREIGN KEY (organizacion_id, usuario_id) REFERENCES usuarios (organizacion_id, id),
  CONSTRAINT fk_movimientos_caja_medio FOREIGN KEY (organizacion_id, medio_pago_id) REFERENCES medios_pago (organizacion_id, id),
  CONSTRAINT fk_movimientos_caja_pago FOREIGN KEY (organizacion_id, pago_id) REFERENCES pagos (organizacion_id, id),
  CONSTRAINT fk_movimientos_caja_venta FOREIGN KEY (organizacion_id, venta_id) REFERENCES ventas (organizacion_id, id),
  CONSTRAINT fk_movimientos_caja_tipo_egreso FOREIGN KEY (organizacion_id, tipo_egreso_id) REFERENCES tipos_egreso (organizacion_id, id),
  CONSTRAINT fk_movimientos_caja_anulado_por FOREIGN KEY (organizacion_id, anulado_por) REFERENCES usuarios (organizacion_id, id),
  CONSTRAINT ck_movimientos_caja_origen CHECK (
    (origen = 'pago' AND tipo = 'ingreso' AND pago_id IS NOT NULL AND venta_id IS NOT NULL AND tipo_egreso_id IS NULL) OR
    (origen = 'reversion' AND tipo = 'egreso' AND pago_id IS NOT NULL AND venta_id IS NOT NULL AND tipo_egreso_id IS NULL) OR
    (origen = 'egreso_manual' AND tipo = 'egreso' AND pago_id IS NULL AND venta_id IS NULL
       AND tipo_egreso_id IS NOT NULL AND descripcion IS NOT NULL)
  ),
  CONSTRAINT ck_movimientos_caja_comprobante CHECK ((comprobante_ruta IS NULL) = (comprobante_tipo IS NULL)),
  CONSTRAINT ck_movimientos_caja_anulacion CHECK (
    (anulado_en IS NULL AND anulado_por IS NULL AND motivo_anulacion IS NULL) OR
    (origen = 'egreso_manual' AND anulado_en IS NOT NULL AND anulado_por IS NOT NULL AND motivo_anulacion IS NOT NULL)
  )
);
CREATE INDEX ix_movimientos_caja_sucursal ON movimientos_caja (organizacion_id, sucursal_id, creado_en);
CREATE INDEX ix_movimientos_caja_usuario ON movimientos_caja (organizacion_id, usuario_id, creado_en);

-- Los pagos que ya existen pasan a caja (antes de crear la protección).
INSERT INTO movimientos_caja (organizacion_id, sucursal_id, usuario_id, tipo, origen, monto, medio_pago_id, pago_id, venta_id, creado_en)
SELECT p.organizacion_id, p.sucursal_id, p.usuario_id,
       CASE WHEN p.tipo = 'pago' THEN 'ingreso' ELSE 'egreso' END::tipo_movimiento_caja,
       CASE WHEN p.tipo = 'pago' THEN 'pago' ELSE 'reversion' END::origen_movimiento_caja,
       abs(p.monto), p.medio_pago_id, p.id, p.venta_id, p.creado_en
  FROM pagos p
 ORDER BY p.creado_en;

-- Cada pago genera su movimiento de caja (misma transacción).
CREATE FUNCTION registrar_pago_en_caja() RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO movimientos_caja (organizacion_id, sucursal_id, usuario_id, tipo, origen, monto, medio_pago_id, pago_id, venta_id, creado_en)
  VALUES (NEW.organizacion_id, NEW.sucursal_id, NEW.usuario_id,
          CASE WHEN NEW.tipo = 'pago' THEN 'ingreso' ELSE 'egreso' END::tipo_movimiento_caja,
          CASE WHEN NEW.tipo = 'pago' THEN 'pago' ELSE 'reversion' END::origen_movimiento_caja,
          abs(NEW.monto), NEW.medio_pago_id, NEW.id, NEW.venta_id, NEW.creado_en);
  RETURN NULL;
END
$$;

CREATE TRIGGER tg_pagos_caja
  AFTER INSERT ON pagos
  FOR EACH ROW EXECUTE FUNCTION registrar_pago_en_caja();

-- Los movimientos de pagos solo los escribe el trigger anterior (SQLSTATE NX007 si no).
-- Un movimiento solo cambia para anular un egreso manual, una vez (NX008).
CREATE FUNCTION proteger_movimiento_caja() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.origen <> 'egreso_manual' AND pg_trigger_depth() < 2 THEN
      RAISE EXCEPTION 'Los movimientos de pagos los registra la venta' USING ERRCODE = 'NX007';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.anulado_en IS NOT NULL OR OLD.origen <> 'egreso_manual' THEN
    RAISE EXCEPTION 'Este movimiento de caja ya no cambia' USING ERRCODE = 'NX008';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER tg_movimientos_caja_proteger
  BEFORE INSERT OR UPDATE ON movimientos_caja
  FOR EACH ROW EXECUTE FUNCTION proteger_movimiento_caja();

-- ---------------------------------------------------------------------
-- 3. Permiso del catálogo de tipos de egreso
-- ---------------------------------------------------------------------
INSERT INTO permisos (codigo, modulo, descripcion) VALUES
  ('caja.administrar', 'Caja', 'Administrar los catálogos de caja (tipos de egreso)');

-- ---------------------------------------------------------------------
-- 4. RLS
-- ---------------------------------------------------------------------
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['tipos_egreso', 'movimientos_caja'] LOOP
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
    GRANT SELECT, INSERT, UPDATE ON tipos_egreso TO nalux_app;
    GRANT SELECT, INSERT ON movimientos_caja TO nalux_app;
    GRANT UPDATE (motivo_anulacion, anulado_en, anulado_por) ON movimientos_caja TO nalux_app;
  ELSE
    RAISE NOTICE 'El usuario nalux_app no existe: ejecuta sql/00_crear_base_y_roles.sql y vuelve a migrar.';
  END IF;
END
$$;
