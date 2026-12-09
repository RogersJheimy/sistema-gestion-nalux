-- =====================================================================
-- V013 · Web institucional y catálogo (H12)
--
-- - La web pública es de UNA óptica, que fija la configuración del servidor
--   (WEB_ORGANIZACION en backend/.env, por su slug), nunca el visitante. La función
--   organizacion_web(slug) devuelve su id solo si la óptica está activa; después la API
--   trabaja con app.organizacion_actual como en cualquier petición, así que RLS aplica.
-- - Contenido institucional administrable (web.administrar): una fila por óptica en
--   web_contenido (JSON validado por la API). Sin textos de NALUX en la migración.
-- - Imágenes de la web (hero, nosotros, promociones y fotos de productos) en ARCHIVOS_DIR,
--   como las fotos de la consulta; la base guarda la ruta. Se desactivan, no se borran.
-- - Productos: se publican desde Inventario (publicado_web), con nombre y texto públicos
--   opcionales y precio de venta visible solo si la óptica lo marca. La web nunca
--   lee costos ni stock.
-- - Promociones con vigencia (desde/hasta, fechas de La Paz).
--
-- Se ejecuta con el usuario dueño (nalux): pnpm db:migrar
-- Para deshacer: V013__web.down.sql (pnpm db:revertir)
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Contenido institucional (una fila por óptica)
-- ---------------------------------------------------------------------
CREATE TABLE web_contenido (
  organizacion_id uuid PRIMARY KEY REFERENCES organizaciones(id),
  contenido       jsonb       NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(contenido) = 'object'),
  actualizado_en  timestamptz NOT NULL DEFAULT now(),
  actualizado_por uuid,
  CONSTRAINT fk_web_contenido_usuario FOREIGN KEY (organizacion_id, actualizado_por) REFERENCES usuarios (organizacion_id, id)
);

-- ---------------------------------------------------------------------
-- 2. Imágenes de la web y de los productos publicados
-- ---------------------------------------------------------------------
CREATE TABLE web_imagenes (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id uuid         NOT NULL REFERENCES organizaciones(id),
  producto_id     uuid,                 -- NULL: imagen institucional (hero, nosotros, promociones)
  ruta            varchar(300) NOT NULL CHECK (btrim(ruta) <> ''),
  tipo_mime       varchar(40)  NOT NULL CHECK (tipo_mime IN ('image/jpeg', 'image/png', 'image/webp')),
  tamano          integer      NOT NULL CHECK (tamano > 0),
  ancho           integer      CHECK (ancho > 0),
  alto            integer      CHECK (alto > 0),
  texto_alternativo varchar(160),
  posicion        integer      NOT NULL DEFAULT 0,
  activo          boolean      NOT NULL DEFAULT true,
  creado_en       timestamptz  NOT NULL DEFAULT now(),
  creado_por      uuid,
  CONSTRAINT uq_web_imagenes_org_id UNIQUE (organizacion_id, id),
  CONSTRAINT fk_web_imagenes_producto FOREIGN KEY (organizacion_id, producto_id) REFERENCES productos (organizacion_id, id),
  CONSTRAINT fk_web_imagenes_creado_por FOREIGN KEY (organizacion_id, creado_por) REFERENCES usuarios (organizacion_id, id)
);
CREATE INDEX ix_web_imagenes_producto ON web_imagenes (organizacion_id, producto_id, posicion) WHERE activo;

-- ---------------------------------------------------------------------
-- 3. Productos publicados
-- ---------------------------------------------------------------------
ALTER TABLE productos
  ADD COLUMN publicado_web      boolean      NOT NULL DEFAULT false,
  ADD COLUMN nombre_web         varchar(120) CHECK (nombre_web IS NULL OR btrim(nombre_web) <> ''),
  ADD COLUMN descripcion_web    varchar(1000),
  ADD COLUMN mostrar_precio_web boolean      NOT NULL DEFAULT false;
CREATE INDEX ix_productos_publicados ON productos (organizacion_id, categoria_id) WHERE publicado_web AND activo;

-- ---------------------------------------------------------------------
-- 4. Promociones
-- ---------------------------------------------------------------------
CREATE TABLE promociones (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id uuid          NOT NULL REFERENCES organizaciones(id),
  titulo          varchar(120)  NOT NULL CHECK (btrim(titulo) <> ''),
  descripcion     varchar(1000),
  condiciones     varchar(1000),
  vigente_desde   date          NOT NULL,
  vigente_hasta   date          NOT NULL,
  imagen_id       uuid,
  mostrar_cuenta_regresiva boolean NOT NULL DEFAULT true,
  activo          boolean       NOT NULL DEFAULT true,
  creado_en       timestamptz   NOT NULL DEFAULT now(),
  actualizado_en  timestamptz   NOT NULL DEFAULT now(),
  creado_por      uuid,
  CONSTRAINT uq_promociones_org_id UNIQUE (organizacion_id, id),
  CONSTRAINT ck_promociones_vigencia CHECK (vigente_hasta >= vigente_desde),
  CONSTRAINT fk_promociones_imagen FOREIGN KEY (organizacion_id, imagen_id) REFERENCES web_imagenes (organizacion_id, id),
  CONSTRAINT fk_promociones_creado_por FOREIGN KEY (organizacion_id, creado_por) REFERENCES usuarios (organizacion_id, id)
);
CREATE INDEX ix_promociones_vigencia ON promociones (organizacion_id, vigente_hasta) WHERE activo;

-- ---------------------------------------------------------------------
-- 5. Óptica de la web pública (por su slug, solo si está activa)
-- ---------------------------------------------------------------------
CREATE FUNCTION organizacion_web(p_slug text)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT id FROM organizaciones WHERE slug = p_slug AND activo
$$;
REVOKE ALL ON FUNCTION organizacion_web(text) FROM PUBLIC;

-- ---------------------------------------------------------------------
-- 6. RLS
-- ---------------------------------------------------------------------
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['web_contenido', 'web_imagenes', 'promociones'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY aislamiento_organizacion ON %I
         USING (organizacion_id = app_organizacion_actual())
         WITH CHECK (organizacion_id = app_organizacion_actual())', t);
  END LOOP;
END
$$;

-- ---------------------------------------------------------------------
-- 7. Privilegios de nalux_app (sin DELETE: nada se borra)
-- ---------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nalux_app') THEN
    GRANT SELECT, INSERT, UPDATE ON web_contenido TO nalux_app;
    GRANT SELECT, INSERT ON web_imagenes TO nalux_app;
    GRANT UPDATE (texto_alternativo, posicion, activo) ON web_imagenes TO nalux_app;
    GRANT SELECT, INSERT, UPDATE ON promociones TO nalux_app;
    GRANT EXECUTE ON FUNCTION organizacion_web(text) TO nalux_app;
  ELSE
    RAISE NOTICE 'El usuario nalux_app no existe: ejecuta sql/00_crear_base_y_roles.sql y vuelve a migrar.';
  END IF;
END
$$;
