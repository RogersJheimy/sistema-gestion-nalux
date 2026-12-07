-- =====================================================================
-- V005 · Administración (H4): usuarios, plantillas, sucursales, configuración
--        de la óptica y visor de auditoría
--
-- 1. roles_plantilla.activo: las plantillas se desactivan, no se borran
--    (usuarios.rol_plantilla_id las referencia). Desactivada = no se ofrece al crear usuarios.
-- 2. organizaciones: logo guardado en la base (bytea, PNG/JPEG/WebP, hasta 512 KB):
--    viaja con los respaldos y no depende del hosting (decisión D3, Roger 06/12/2026).
-- 3. RLS en organizaciones: hasta V004, nalux_app podía leer la fila de TODAS las ópticas.
--    Ahora solo ve la de la óptica de la petición. El login no cambia: usa
--    buscar_usuario_para_ingreso (SECURITY DEFINER del dueño, que no está sujeto a RLS).
-- 4. nalux_app sigue SIN UPDATE sobre organizaciones. Cambia SOLO la fila de su óptica, y
--    solo nombre, configuración y logo, con dos funciones SECURITY DEFINER limitadas a
--    app_organizacion_actual(). No pueden tocar slug, activo ni otra óptica.
-- 5. Permiso nuevo auditoria.ver (visor de auditoría, decisión D2). Ninguna plantilla lo marca.
-- 6. Índice de auditoría por usuario y fecha, para el filtro del visor.
--
-- Se ejecuta con el usuario dueño (nalux): pnpm db:migrar
-- Para deshacer: V005__administracion.down.sql (pnpm db:revertir)
-- =====================================================================

-- 1. Plantillas desactivables ------------------------------------------
ALTER TABLE roles_plantilla ADD COLUMN activo boolean NOT NULL DEFAULT true;

-- 2. Logo de la óptica ---------------------------------------------------
ALTER TABLE organizaciones
  ADD COLUMN logo                bytea,
  ADD COLUMN logo_tipo           varchar(20),
  ADD COLUMN logo_actualizado_en timestamptz,
  ADD CONSTRAINT ck_organizaciones_logo_tipo CHECK (logo_tipo IN ('image/png', 'image/jpeg', 'image/webp')),
  ADD CONSTRAINT ck_organizaciones_logo_tamano CHECK (octet_length(logo) <= 524288),
  ADD CONSTRAINT ck_organizaciones_logo_completo CHECK ((logo IS NULL) = (logo_tipo IS NULL));

-- 3. RLS en organizaciones (solo lectura para nalux_app) ------------------
ALTER TABLE organizaciones ENABLE ROW LEVEL SECURITY;
CREATE POLICY aislamiento_organizacion ON organizaciones
  FOR SELECT
  USING (id = app_organizacion_actual());

-- 4. Cambios de la PROPIA óptica ------------------------------------------
/**
 * Cambia nombre y configuración de la óptica de la petición (app.organizacion_actual).
 * p_configuracion se COMBINA con la existente (claves de primer nivel): las claves que la
 * API no envía se conservan. Devuelve false si no hay contexto o la óptica no existe.
 */
CREATE FUNCTION actualizar_organizacion_actual(p_nombre text, p_configuracion jsonb)
RETURNS boolean
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_org uuid := app_organizacion_actual();
BEGIN
  IF v_org IS NULL THEN
    RAISE EXCEPTION 'Sin contexto de organización';
  END IF;
  IF p_nombre IS NULL OR btrim(p_nombre) = '' OR length(p_nombre) > 150 THEN
    RAISE EXCEPTION 'Nombre de la óptica no válido';
  END IF;
  IF p_configuracion IS NULL OR jsonb_typeof(p_configuracion) <> 'object' THEN
    RAISE EXCEPTION 'Configuración no válida';
  END IF;
  UPDATE organizaciones
     SET nombre = p_nombre,
         configuracion = configuracion || p_configuracion,
         actualizado_en = now()
   WHERE id = v_org;
  RETURN FOUND;
END
$$;

/** Guarda (o quita, con NULL) el logo de la óptica de la petición. */
CREATE FUNCTION guardar_logo_organizacion_actual(p_logo bytea, p_tipo text)
RETURNS boolean
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_org uuid := app_organizacion_actual();
BEGIN
  IF v_org IS NULL THEN
    RAISE EXCEPTION 'Sin contexto de organización';
  END IF;
  UPDATE organizaciones
     SET logo = p_logo,
         logo_tipo = CASE WHEN p_logo IS NULL THEN NULL ELSE p_tipo END,
         logo_actualizado_en = CASE WHEN p_logo IS NULL THEN NULL ELSE now() END,
         actualizado_en = now()
   WHERE id = v_org;
  RETURN FOUND;
END
$$;

REVOKE ALL ON FUNCTION actualizar_organizacion_actual(text, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION guardar_logo_organizacion_actual(bytea, text) FROM PUBLIC;

-- 5. Permiso del visor de auditoría ---------------------------------------
INSERT INTO permisos (codigo, modulo, descripcion) VALUES
  ('auditoria.ver', 'Administración', 'Ver el registro de auditoría (quién hizo qué y cuándo)');

-- 6. Filtro por usuario del visor -----------------------------------------
CREATE INDEX ix_auditoria_usuario ON auditoria (organizacion_id, usuario_id, creado_en);

-- ---------------------------------------------------------------------
-- Privilegios de nalux_app: sin cambios en tablas (SELECT en organizaciones;
-- SELECT, INSERT, UPDATE en usuarios, sucursales y roles_plantilla, sin DELETE).
-- Solo se agregan las dos funciones.
-- ---------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nalux_app') THEN
    GRANT EXECUTE ON FUNCTION actualizar_organizacion_actual(text, jsonb) TO nalux_app;
    GRANT EXECUTE ON FUNCTION guardar_logo_organizacion_actual(bytea, text) TO nalux_app;
  ELSE
    RAISE NOTICE 'El usuario nalux_app no existe: ejecuta sql/00_crear_base_y_roles.sql y vuelve a migrar.';
  END IF;
END
$$;
