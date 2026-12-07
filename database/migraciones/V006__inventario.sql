-- =====================================================================
-- V006 · Inventario (H5)
--
-- - Catálogos editables por óptica, SIN valores en la migración (los de ejemplo
--   están solo en semillas/demo.sql): categorías (con controla_stock: false =
--   "por pedido", como los lentes de contacto, I2), valores de catálogo
--   (tipo de montura, material, color, talla, marca) y proveedores (I5).
-- - Producto (modelo) con variantes (color, talla, código interno, código de
--   barras del fabricante, precios). I4.
-- - Stock por variante y sucursal. NUNCA se escribe directo: nalux_app solo
--   tiene SELECT sobre stock. Lo actualiza el trigger de movimientos_stock
--   (SECURITY DEFINER) dentro de la misma transacción. Sin stock negativo
--   (CHECK; decisión D1 de Roger, 06/12/2026).
-- - movimientos_stock: entrada, salida, ajuste y traspaso (dos filas con el
--   mismo traspaso_id). Solo se insertan: sin UPDATE ni DELETE para nalux_app.
-- - bloquear_stock(): bloquea la fila de stock para que el ajuste ("contamos N")
--   y las salidas calculen sobre un valor que nadie más está cambiando.
--
-- Se ejecuta con el usuario dueño (nalux): pnpm db:migrar
-- Para deshacer: V006__inventario.down.sql (pnpm db:revertir)
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Catálogos
-- ---------------------------------------------------------------------
CREATE TABLE categorias (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id uuid         NOT NULL REFERENCES organizaciones(id),
  nombre          varchar(80)  NOT NULL CHECK (btrim(nombre) <> ''),
  controla_stock  boolean      NOT NULL DEFAULT true,
  activo          boolean      NOT NULL DEFAULT true,
  creado_en       timestamptz  NOT NULL DEFAULT now(),
  actualizado_en  timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT uq_categorias_org_id UNIQUE (organizacion_id, id)
);
-- Sin tildes ni mayúsculas: "Metálico" y "metalico" son el mismo valor.
CREATE UNIQUE INDEX uq_categorias_org_nombre ON categorias (organizacion_id, sin_tildes(nombre));

CREATE TYPE tipo_catalogo AS ENUM ('tipo_montura', 'material', 'color', 'talla', 'marca');

CREATE TABLE catalogo_valores (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id uuid          NOT NULL REFERENCES organizaciones(id),
  catalogo        tipo_catalogo NOT NULL,
  nombre          varchar(80)   NOT NULL CHECK (btrim(nombre) <> ''),
  activo          boolean       NOT NULL DEFAULT true,
  creado_en       timestamptz   NOT NULL DEFAULT now(),
  actualizado_en  timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT uq_catalogo_valores_org_id UNIQUE (organizacion_id, id)
);
CREATE UNIQUE INDEX uq_catalogo_valores_nombre ON catalogo_valores (organizacion_id, catalogo, sin_tildes(nombre));

CREATE TABLE proveedores (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id uuid         NOT NULL REFERENCES organizaciones(id),
  nombre          varchar(120) NOT NULL CHECK (btrim(nombre) <> ''),
  contacto        varchar(120),
  telefono        varchar(30),
  notas           text,
  activo          boolean      NOT NULL DEFAULT true,
  creado_en       timestamptz  NOT NULL DEFAULT now(),
  actualizado_en  timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT uq_proveedores_org_id UNIQUE (organizacion_id, id)
);
CREATE UNIQUE INDEX uq_proveedores_org_nombre ON proveedores (organizacion_id, sin_tildes(nombre));

-- ---------------------------------------------------------------------
-- 2. Productos (modelo) y variantes
-- ---------------------------------------------------------------------
CREATE TABLE productos (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id uuid         NOT NULL REFERENCES organizaciones(id),
  codigo_modelo   varchar(40)  NOT NULL CHECK (btrim(codigo_modelo) <> ''),
  descripcion     varchar(200) NOT NULL CHECK (btrim(descripcion) <> ''),
  categoria_id    uuid         NOT NULL,
  tipo_montura_id uuid,
  material_id     uuid,
  marca_id        uuid,
  proveedor_id    uuid,
  activo          boolean      NOT NULL DEFAULT true,
  creado_en       timestamptz  NOT NULL DEFAULT now(),
  actualizado_en  timestamptz  NOT NULL DEFAULT now(),
  creado_por      uuid,
  CONSTRAINT uq_productos_org_id UNIQUE (organizacion_id, id),
  CONSTRAINT fk_productos_categoria FOREIGN KEY (organizacion_id, categoria_id) REFERENCES categorias (organizacion_id, id),
  CONSTRAINT fk_productos_tipo FOREIGN KEY (organizacion_id, tipo_montura_id) REFERENCES catalogo_valores (organizacion_id, id),
  CONSTRAINT fk_productos_material FOREIGN KEY (organizacion_id, material_id) REFERENCES catalogo_valores (organizacion_id, id),
  CONSTRAINT fk_productos_marca FOREIGN KEY (organizacion_id, marca_id) REFERENCES catalogo_valores (organizacion_id, id),
  CONSTRAINT fk_productos_proveedor FOREIGN KEY (organizacion_id, proveedor_id) REFERENCES proveedores (organizacion_id, id),
  CONSTRAINT fk_productos_creado_por FOREIGN KEY (organizacion_id, creado_por) REFERENCES usuarios (organizacion_id, id)
);
-- Los códigos se guardan recortados y en mayúsculas (el backend los normaliza).
CREATE UNIQUE INDEX uq_productos_org_codigo ON productos (organizacion_id, codigo_modelo);
CREATE INDEX ix_productos_busqueda ON productos USING gin (sin_tildes(codigo_modelo || ' ' || descripcion) gin_trgm_ops);
CREATE INDEX ix_productos_categoria ON productos (organizacion_id, categoria_id);

CREATE TABLE variantes (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id uuid          NOT NULL REFERENCES organizaciones(id),
  producto_id     uuid          NOT NULL,
  color_id        uuid,
  talla_id        uuid,
  codigo_interno  varchar(40)   NOT NULL CHECK (btrim(codigo_interno) <> ''),
  codigo_barras   varchar(60),
  precio_compra   numeric(12,2) CHECK (precio_compra >= 0),
  precio_venta    numeric(12,2) CHECK (precio_venta >= 0),
  stock_minimo    integer       CHECK (stock_minimo >= 0),
  activo          boolean       NOT NULL DEFAULT true,
  creado_en       timestamptz   NOT NULL DEFAULT now(),
  actualizado_en  timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT uq_variantes_org_id UNIQUE (organizacion_id, id),
  CONSTRAINT fk_variantes_producto FOREIGN KEY (organizacion_id, producto_id) REFERENCES productos (organizacion_id, id),
  CONSTRAINT fk_variantes_color FOREIGN KEY (organizacion_id, color_id) REFERENCES catalogo_valores (organizacion_id, id),
  CONSTRAINT fk_variantes_talla FOREIGN KEY (organizacion_id, talla_id) REFERENCES catalogo_valores (organizacion_id, id),
  -- Un mismo modelo no repite la combinación color + talla.
  CONSTRAINT uq_variantes_combinacion UNIQUE NULLS NOT DISTINCT (organizacion_id, producto_id, color_id, talla_id)
);
CREATE UNIQUE INDEX uq_variantes_org_codigo_interno ON variantes (organizacion_id, codigo_interno);
CREATE UNIQUE INDEX uq_variantes_org_codigo_barras ON variantes (organizacion_id, codigo_barras) WHERE codigo_barras IS NOT NULL;
CREATE INDEX ix_variantes_producto ON variantes (organizacion_id, producto_id);
CREATE INDEX ix_variantes_codigos ON variantes USING gin (sin_tildes(codigo_interno || ' ' || coalesce(codigo_barras, '')) gin_trgm_ops);

-- ---------------------------------------------------------------------
-- 3. Stock y movimientos
-- ---------------------------------------------------------------------
CREATE TABLE stock (
  organizacion_id uuid        NOT NULL REFERENCES organizaciones(id),
  variante_id     uuid        NOT NULL,
  sucursal_id     uuid        NOT NULL,
  cantidad        integer     NOT NULL DEFAULT 0,
  actualizado_en  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organizacion_id, variante_id, sucursal_id),
  CONSTRAINT ck_stock_no_negativo CHECK (cantidad >= 0),
  CONSTRAINT fk_stock_variante FOREIGN KEY (organizacion_id, variante_id) REFERENCES variantes (organizacion_id, id),
  CONSTRAINT fk_stock_sucursal FOREIGN KEY (organizacion_id, sucursal_id) REFERENCES sucursales (organizacion_id, id)
);
CREATE INDEX ix_stock_sucursal ON stock (organizacion_id, sucursal_id);

CREATE TYPE tipo_movimiento AS ENUM ('entrada', 'salida', 'ajuste', 'traspaso_salida', 'traspaso_entrada');

CREATE TABLE movimientos_stock (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id  uuid            NOT NULL REFERENCES organizaciones(id),
  variante_id      uuid            NOT NULL,
  sucursal_id      uuid            NOT NULL,
  tipo             tipo_movimiento NOT NULL,
  cantidad         integer         NOT NULL,
  -- Lo llena el trigger: el stock de esa variante en esa sucursal después del movimiento.
  stock_resultante integer,
  motivo           varchar(300),
  traspaso_id      uuid,
  usuario_id       uuid            NOT NULL,
  creado_en        timestamptz     NOT NULL DEFAULT now(),
  CONSTRAINT uq_movimientos_org_id UNIQUE (organizacion_id, id),
  CONSTRAINT fk_movimientos_variante FOREIGN KEY (organizacion_id, variante_id) REFERENCES variantes (organizacion_id, id),
  CONSTRAINT fk_movimientos_sucursal FOREIGN KEY (organizacion_id, sucursal_id) REFERENCES sucursales (organizacion_id, id),
  CONSTRAINT fk_movimientos_usuario FOREIGN KEY (organizacion_id, usuario_id) REFERENCES usuarios (organizacion_id, id),
  CONSTRAINT ck_movimientos_signo CHECK (
    (tipo IN ('entrada', 'traspaso_entrada') AND cantidad > 0) OR
    (tipo IN ('salida', 'traspaso_salida') AND cantidad < 0) OR
    (tipo = 'ajuste' AND cantidad <> 0)
  ),
  CONSTRAINT ck_movimientos_traspaso CHECK ((tipo IN ('traspaso_salida', 'traspaso_entrada')) = (traspaso_id IS NOT NULL))
);
CREATE INDEX ix_movimientos_variante ON movimientos_stock (organizacion_id, variante_id, creado_en);
CREATE INDEX ix_movimientos_sucursal ON movimientos_stock (organizacion_id, sucursal_id, creado_en);

-- Antes de guardar un movimiento: la categoría debe llevar stock; se suma al stock
-- de esa variante y sucursal (el CHECK de stock impide quedar en negativo) y se anota
-- el stock resultante. SECURITY DEFINER porque nalux_app no puede escribir stock;
-- la fila del movimiento ya pasó por RLS (WITH CHECK) con la óptica del contexto.
CREATE FUNCTION aplicar_movimiento_stock() RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_controla boolean;
  v_cantidad integer;
BEGIN
  IF NEW.organizacion_id IS DISTINCT FROM app_organizacion_actual() THEN
    RAISE EXCEPTION 'Sin contexto de organización';
  END IF;
  SELECT c.controla_stock INTO v_controla
    FROM variantes v
    JOIN productos p ON p.organizacion_id = v.organizacion_id AND p.id = v.producto_id
    JOIN categorias c ON c.organizacion_id = p.organizacion_id AND c.id = p.categoria_id
   WHERE v.organizacion_id = NEW.organizacion_id AND v.id = NEW.variante_id;
  IF v_controla IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'La categoría de este producto no lleva stock (es por pedido)' USING ERRCODE = 'NX001';
  END IF;

  -- Primero se asegura la fila (con 0) y después se suma. No se usa ON CONFLICT DO UPDATE
  -- con la cantidad: PostgreSQL evalúa el CHECK sobre la fila propuesta antes de ver el
  -- conflicto, y una salida (cantidad negativa) fallaría aunque haya stock.
  INSERT INTO stock (organizacion_id, variante_id, sucursal_id, cantidad)
  VALUES (NEW.organizacion_id, NEW.variante_id, NEW.sucursal_id, 0)
  ON CONFLICT DO NOTHING;
  UPDATE stock SET cantidad = cantidad + NEW.cantidad, actualizado_en = now()
   WHERE organizacion_id = NEW.organizacion_id AND variante_id = NEW.variante_id AND sucursal_id = NEW.sucursal_id
  RETURNING cantidad INTO v_cantidad;

  NEW.stock_resultante := v_cantidad;
  RETURN NEW;
END
$$;

CREATE TRIGGER tg_movimientos_stock_aplicar
  BEFORE INSERT ON movimientos_stock
  FOR EACH ROW EXECUTE FUNCTION aplicar_movimiento_stock();

-- Bloquea (FOR UPDATE, hasta el fin de la transacción) el stock de una variante en una
-- sucursal de la óptica actual y devuelve la cantidad (0 si nunca tuvo movimientos).
CREATE FUNCTION bloquear_stock(p_variante uuid, p_sucursal uuid) RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_org uuid := app_organizacion_actual();
  v_cantidad integer;
BEGIN
  IF v_org IS NULL THEN
    RAISE EXCEPTION 'Sin contexto de organización';
  END IF;
  INSERT INTO stock (organizacion_id, variante_id, sucursal_id, cantidad)
  VALUES (v_org, p_variante, p_sucursal, 0)
  ON CONFLICT DO NOTHING;
  SELECT cantidad INTO v_cantidad FROM stock
   WHERE organizacion_id = v_org AND variante_id = p_variante AND sucursal_id = p_sucursal
   FOR UPDATE;
  RETURN v_cantidad;
END
$$;

-- ---------------------------------------------------------------------
-- 4. RLS
-- ---------------------------------------------------------------------
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'categorias', 'catalogo_valores', 'proveedores', 'productos', 'variantes', 'stock', 'movimientos_stock'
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
-- 5. Privilegios de nalux_app (sin DELETE: nada se borra; stock solo lectura)
-- ---------------------------------------------------------------------
REVOKE ALL ON FUNCTION aplicar_movimiento_stock(), bloquear_stock(uuid, uuid) FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nalux_app') THEN
    GRANT SELECT, INSERT, UPDATE ON categorias, catalogo_valores, proveedores, productos, variantes TO nalux_app;
    GRANT SELECT ON stock TO nalux_app;
    GRANT SELECT, INSERT ON movimientos_stock TO nalux_app;
    GRANT EXECUTE ON FUNCTION bloquear_stock(uuid, uuid) TO nalux_app;
  ELSE
    RAISE NOTICE 'El usuario nalux_app no existe: ejecuta sql/00_crear_base_y_roles.sql y vuelve a migrar.';
  END IF;
END
$$;
