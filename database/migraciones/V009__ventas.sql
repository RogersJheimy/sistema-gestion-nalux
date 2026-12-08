-- =====================================================================
-- V009 · Ventas y pagos (H8, parte A)
--
-- - Medios de pago: CATÁLOGO EDITABLE por óptica (la lista real está pendiente
--   de la dueña). SIN valores en la migración: los de ejemplo están solo en
--   semillas/demo.sql.
-- - Ventas (V2–V4, V6): sucursal, paciente opcional y vendedor (el usuario de la
--   sesión). Número correlativo por óptica (contadores.nro_venta) con prefijo
--   opcional en la configuración. Una venta no se borra ni se edita: solo se ANULA
--   (estado, motivo, quién y cuándo).
-- - Líneas: producto con stock (descuenta con un movimiento), producto por pedido
--   (categoría sin stock, I2), cristal (material del cotizador, una línea por ojo,
--   con la medida copiada) y servicio (texto y precio libres). El total de la
--   venta es la suma de sus líneas: lo comprueba la base al terminar la transacción.
-- - Pagos (V1): varios por venta (anticipo y saldo). Solo se insertan. Al anular la
--   venta, cada pago recibe una fila de REVERSIÓN (monto negativo): así la caja (H9)
--   podrá registrar el ingreso de cada pago y el egreso de cada reversión. La base
--   impide pagar más que el total y pagar una venta anulada.
-- - Movimientos de stock: columna venta_id (salida al vender, entrada al anular).
-- - Permiso nuevo ventas.administrar (catálogo de medios de pago). Ninguna
--   plantilla lo marca.
--
-- Se ejecuta con el usuario dueño (nalux): pnpm db:migrar
-- Para deshacer: V009__ventas.down.sql (pnpm db:revertir)
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Medios de pago (catálogo editable)
-- ---------------------------------------------------------------------
CREATE TABLE medios_pago (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id uuid        NOT NULL REFERENCES organizaciones(id),
  nombre          varchar(60) NOT NULL CHECK (btrim(nombre) <> ''),
  activo          boolean     NOT NULL DEFAULT true,
  creado_en       timestamptz NOT NULL DEFAULT now(),
  actualizado_en  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_medios_pago_org_id UNIQUE (organizacion_id, id)
);
CREATE UNIQUE INDEX uq_medios_pago_nombre ON medios_pago (organizacion_id, sin_tildes(nombre));

-- ---------------------------------------------------------------------
-- 2. Ventas
-- ---------------------------------------------------------------------
CREATE TABLE ventas (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id  uuid          NOT NULL REFERENCES organizaciones(id),
  numero           varchar(30)   NOT NULL,
  sucursal_id      uuid          NOT NULL,
  paciente_id      uuid,
  vendedor_id      uuid          NOT NULL,
  total            numeric(12,2) NOT NULL CHECK (total >= 0),
  estado           varchar(10)   NOT NULL DEFAULT 'vigente' CHECK (estado IN ('vigente', 'anulada')),
  motivo_anulacion varchar(300),
  anulada_en       timestamptz,
  anulada_por      uuid,
  creado_en        timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT uq_ventas_org_id UNIQUE (organizacion_id, id),
  CONSTRAINT uq_ventas_numero UNIQUE (organizacion_id, numero),
  CONSTRAINT fk_ventas_sucursal FOREIGN KEY (organizacion_id, sucursal_id) REFERENCES sucursales (organizacion_id, id),
  CONSTRAINT fk_ventas_paciente FOREIGN KEY (organizacion_id, paciente_id) REFERENCES pacientes (organizacion_id, id),
  CONSTRAINT fk_ventas_vendedor FOREIGN KEY (organizacion_id, vendedor_id) REFERENCES usuarios (organizacion_id, id),
  CONSTRAINT fk_ventas_anulada_por FOREIGN KEY (organizacion_id, anulada_por) REFERENCES usuarios (organizacion_id, id),
  CONSTRAINT ck_ventas_anulacion CHECK (
    (estado = 'vigente' AND anulada_en IS NULL AND anulada_por IS NULL AND motivo_anulacion IS NULL) OR
    (estado = 'anulada' AND anulada_en IS NOT NULL AND anulada_por IS NOT NULL AND btrim(motivo_anulacion) <> '')
  )
);
CREATE INDEX ix_ventas_fecha ON ventas (organizacion_id, creado_en DESC);
CREATE INDEX ix_ventas_sucursal ON ventas (organizacion_id, sucursal_id, creado_en DESC);
CREATE INDEX ix_ventas_paciente ON ventas (organizacion_id, paciente_id, creado_en DESC) WHERE paciente_id IS NOT NULL;

-- ---------------------------------------------------------------------
-- 3. Líneas de venta
-- ---------------------------------------------------------------------
CREATE TYPE tipo_linea_venta AS ENUM ('producto', 'por_pedido', 'cristal', 'servicio');

CREATE TABLE venta_lineas (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id uuid             NOT NULL REFERENCES organizaciones(id),
  venta_id        uuid             NOT NULL,
  orden           smallint         NOT NULL CHECK (orden >= 1),
  tipo            tipo_linea_venta NOT NULL,
  -- producto y por_pedido
  variante_id     uuid,
  -- cristal: material, tarifa usada, ojo y medida copiada (la medida del paciente puede anularse después)
  material_id     uuid,
  tarifa_id       uuid,
  ojo             char(2) CHECK (ojo IN ('OD', 'OI')),
  esfera          numeric(5,2),
  cilindro        numeric(5,2),
  eje             smallint,
  medida_id       uuid,
  descripcion     varchar(300)     NOT NULL CHECK (btrim(descripcion) <> ''),
  cantidad        integer          NOT NULL CHECK (cantidad > 0),
  precio_unitario numeric(12,2)    NOT NULL CHECK (precio_unitario >= 0),
  subtotal        numeric(12,2)    GENERATED ALWAYS AS (cantidad * precio_unitario) STORED,
  CONSTRAINT uq_venta_lineas_org_id UNIQUE (organizacion_id, id),
  CONSTRAINT uq_venta_lineas_orden UNIQUE (organizacion_id, venta_id, orden),
  CONSTRAINT fk_venta_lineas_venta FOREIGN KEY (organizacion_id, venta_id) REFERENCES ventas (organizacion_id, id),
  CONSTRAINT fk_venta_lineas_variante FOREIGN KEY (organizacion_id, variante_id) REFERENCES variantes (organizacion_id, id),
  CONSTRAINT fk_venta_lineas_material FOREIGN KEY (organizacion_id, material_id) REFERENCES materiales_cristal (organizacion_id, id),
  CONSTRAINT fk_venta_lineas_tarifa FOREIGN KEY (organizacion_id, tarifa_id) REFERENCES tarifas_cristal (organizacion_id, id),
  CONSTRAINT fk_venta_lineas_medida FOREIGN KEY (organizacion_id, medida_id) REFERENCES medidas (organizacion_id, id),
  CONSTRAINT ck_venta_lineas_tipo CHECK (
    (tipo IN ('producto', 'por_pedido') AND variante_id IS NOT NULL AND material_id IS NULL AND ojo IS NULL) OR
    (tipo = 'cristal' AND variante_id IS NULL AND material_id IS NOT NULL AND tarifa_id IS NOT NULL AND ojo IS NOT NULL AND cantidad = 1) OR
    (tipo = 'servicio' AND variante_id IS NULL AND material_id IS NULL AND ojo IS NULL AND medida_id IS NULL)
  )
);
CREATE INDEX ix_venta_lineas_venta ON venta_lineas (organizacion_id, venta_id);

-- El total de la venta debe ser la suma de sus líneas y tener al menos una. Se comprueba
-- al terminar la transacción (la venta se inserta antes que sus líneas), tanto al crear la
-- venta como al insertar una línea: nalux_app no puede cambiar el total, así que una línea
-- agregada después de crear la venta rompe la suma y se rechaza.
CREATE FUNCTION comprobar_total_venta() RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_venta  uuid;
  v_total  numeric(12,2);
  v_suma   numeric(12,2);
  v_lineas integer;
BEGIN
  -- Cada rama solo lee el campo que existe en su tabla.
  IF TG_TABLE_NAME = 'ventas' THEN
    v_venta := NEW.id;
  ELSE
    v_venta := NEW.venta_id;
  END IF;
  SELECT v.total INTO v_total FROM ventas v WHERE v.organizacion_id = NEW.organizacion_id AND v.id = v_venta;
  SELECT coalesce(sum(l.subtotal), 0), count(*) INTO v_suma, v_lineas
    FROM venta_lineas l WHERE l.organizacion_id = NEW.organizacion_id AND l.venta_id = v_venta;
  IF v_lineas = 0 THEN
    RAISE EXCEPTION 'La venta no tiene líneas' USING ERRCODE = 'NX005';
  END IF;
  IF v_total IS DISTINCT FROM v_suma THEN
    RAISE EXCEPTION 'El total de la venta (%) no es la suma de sus líneas (%)', v_total, v_suma USING ERRCODE = 'NX005';
  END IF;
  RETURN NULL;
END
$$;

CREATE CONSTRAINT TRIGGER tg_ventas_total
  AFTER INSERT ON ventas
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION comprobar_total_venta();

CREATE CONSTRAINT TRIGGER tg_venta_lineas_total
  AFTER INSERT ON venta_lineas
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION comprobar_total_venta();

-- Una venta anulada no vuelve a cambiar; solo se pasa de vigente a anulada.
CREATE FUNCTION proteger_venta_anulada() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.estado = 'anulada' THEN
    RAISE EXCEPTION 'La venta % ya está anulada', OLD.numero USING ERRCODE = 'NX003';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER tg_ventas_proteger
  BEFORE UPDATE ON ventas
  FOR EACH ROW EXECUTE FUNCTION proteger_venta_anulada();

-- ---------------------------------------------------------------------
-- 4. Pagos (anticipo, saldo y reversiones)
-- ---------------------------------------------------------------------
CREATE TYPE tipo_pago AS ENUM ('pago', 'reversion');

CREATE TABLE pagos (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id   uuid          NOT NULL REFERENCES organizaciones(id),
  venta_id          uuid          NOT NULL,
  -- Donde se cobró (o se devolvió): la caja de esa sucursal (H9).
  sucursal_id       uuid          NOT NULL,
  usuario_id        uuid          NOT NULL,
  medio_pago_id     uuid          NOT NULL,
  tipo              tipo_pago     NOT NULL DEFAULT 'pago',
  monto             numeric(12,2) NOT NULL,
  pago_revertido_id uuid,
  -- clock_timestamp: varios pagos de una misma transacción (anticipo en dos medios,
  -- reversiones al anular) quedan en el orden en que se registraron.
  creado_en         timestamptz   NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT uq_pagos_org_id UNIQUE (organizacion_id, id),
  CONSTRAINT fk_pagos_venta FOREIGN KEY (organizacion_id, venta_id) REFERENCES ventas (organizacion_id, id),
  CONSTRAINT fk_pagos_sucursal FOREIGN KEY (organizacion_id, sucursal_id) REFERENCES sucursales (organizacion_id, id),
  CONSTRAINT fk_pagos_usuario FOREIGN KEY (organizacion_id, usuario_id) REFERENCES usuarios (organizacion_id, id),
  CONSTRAINT fk_pagos_medio FOREIGN KEY (organizacion_id, medio_pago_id) REFERENCES medios_pago (organizacion_id, id),
  CONSTRAINT fk_pagos_revertido FOREIGN KEY (organizacion_id, pago_revertido_id) REFERENCES pagos (organizacion_id, id),
  -- Un pago se revierte una sola vez.
  CONSTRAINT uq_pagos_revertido UNIQUE (organizacion_id, pago_revertido_id),
  CONSTRAINT ck_pagos_tipo CHECK (
    (tipo = 'pago' AND monto > 0 AND pago_revertido_id IS NULL) OR
    (tipo = 'reversion' AND monto < 0 AND pago_revertido_id IS NOT NULL)
  )
);
CREATE INDEX ix_pagos_venta ON pagos (organizacion_id, venta_id);
CREATE INDEX ix_pagos_sucursal ON pagos (organizacion_id, sucursal_id, creado_en);

-- Antes de guardar un pago: bloquea la venta (dos cobros a la vez no pasan el total),
-- rechaza pagar una venta anulada o pagar de más, y exige que la reversión sea el
-- monto exacto, en negativo, de un pago de la misma venta.
CREATE FUNCTION validar_pago() RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_estado  varchar(10);
  v_total   numeric(12,2);
  v_pagado  numeric(12,2);
  v_orig    record;
BEGIN
  IF NEW.organizacion_id IS DISTINCT FROM app_organizacion_actual() THEN
    RAISE EXCEPTION 'Sin contexto de organización';
  END IF;
  SELECT v.estado, v.total INTO v_estado, v_total
    FROM ventas v WHERE v.organizacion_id = NEW.organizacion_id AND v.id = NEW.venta_id
    FOR UPDATE;
  IF NEW.tipo = 'pago' THEN
    IF v_estado = 'anulada' THEN
      RAISE EXCEPTION 'La venta está anulada: no admite pagos' USING ERRCODE = 'NX003';
    END IF;
    SELECT coalesce(sum(p.monto), 0) INTO v_pagado
      FROM pagos p WHERE p.organizacion_id = NEW.organizacion_id AND p.venta_id = NEW.venta_id;
    IF v_pagado + NEW.monto > v_total THEN
      RAISE EXCEPTION 'El pago (%) supera el saldo (%)', NEW.monto, v_total - v_pagado USING ERRCODE = 'NX004';
    END IF;
  ELSE
    SELECT p.venta_id, p.monto, p.tipo INTO v_orig
      FROM pagos p WHERE p.organizacion_id = NEW.organizacion_id AND p.id = NEW.pago_revertido_id;
    IF v_orig.venta_id IS DISTINCT FROM NEW.venta_id OR v_orig.tipo <> 'pago' OR NEW.monto <> -v_orig.monto THEN
      RAISE EXCEPTION 'La reversión debe ser el monto exacto de un pago de la misma venta' USING ERRCODE = 'NX004';
    END IF;
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER tg_pagos_validar
  BEFORE INSERT ON pagos
  FOR EACH ROW EXECUTE FUNCTION validar_pago();

-- ---------------------------------------------------------------------
-- 5. Movimientos de stock de una venta
-- ---------------------------------------------------------------------
ALTER TABLE movimientos_stock
  ADD COLUMN venta_id uuid,
  ADD CONSTRAINT fk_movimientos_venta FOREIGN KEY (organizacion_id, venta_id) REFERENCES ventas (organizacion_id, id);
CREATE INDEX ix_movimientos_venta ON movimientos_stock (organizacion_id, venta_id) WHERE venta_id IS NOT NULL;

-- ---------------------------------------------------------------------
-- 6. Permiso del catálogo de medios de pago
-- ---------------------------------------------------------------------
INSERT INTO permisos (codigo, modulo, descripcion) VALUES
  ('ventas.administrar', 'Ventas y órdenes', 'Administrar los catálogos de ventas (medios de pago)');

-- ---------------------------------------------------------------------
-- 7. RLS
-- ---------------------------------------------------------------------
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['medios_pago', 'ventas', 'venta_lineas', 'pagos'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY aislamiento_organizacion ON %I
         USING (organizacion_id = app_organizacion_actual())
         WITH CHECK (organizacion_id = app_organizacion_actual())', t);
  END LOOP;
END
$$;

-- ---------------------------------------------------------------------
-- 8. Privilegios de nalux_app (sin DELETE: nada se borra)
-- ---------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nalux_app') THEN
    GRANT SELECT, INSERT, UPDATE ON medios_pago TO nalux_app;
    -- Una venta solo se anula: UPDATE únicamente de las columnas de anulación.
    GRANT SELECT, INSERT ON ventas TO nalux_app;
    GRANT UPDATE (estado, motivo_anulacion, anulada_en, anulada_por) ON ventas TO nalux_app;
    -- Líneas y pagos: solo se insertan.
    GRANT SELECT, INSERT ON venta_lineas, pagos TO nalux_app;
  ELSE
    RAISE NOTICE 'El usuario nalux_app no existe: ejecuta sql/00_crear_base_y_roles.sql y vuelve a migrar.';
  END IF;
END
$$;
