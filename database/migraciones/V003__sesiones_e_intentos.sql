-- =====================================================================
-- V003 · Sesiones del servidor y límite de intentos de ingreso (hito H1)
--
-- 1. sesiones: cada ingreso crea una fila; el JWT de la cookie lleva su id (sid).
--    La API acepta una petición solo si la sesión existe, no está cerrada y no venció.
--    Así "Salir" invalida la cookie de verdad (aunque alguien la haya copiado).
--    Tabla de negocio normal: organizacion_id, RLS y FK compuesta a usuarios.
--    nalux_app: SELECT, INSERT, UPDATE (cerrar). Sin DELETE: nada se borra.
--
-- 2. intentos_ingreso: intentos de ingreso (exitosos y fallidos) para bloquear
--    por cuenta y por IP. EXCEPCIÓN documentada a la regla de organizacion_id:
--    un intento con un identificador que no existe no pertenece a ninguna óptica.
--    nalux_app NO tiene privilegios sobre la tabla; solo usa dos funciones
--    SECURITY DEFINER (estado_bloqueo_ingreso y registrar_intento_ingreso).
--    "clave" es 'u:<usuario_id>' si la cuenta existe, o 'i:<sha256 del identificador>'
--    si no: el texto escrito nunca se guarda en claro.
--
-- Se ejecuta con el usuario dueño (nalux): pnpm db:migrar
-- Para deshacer: V003__sesiones_e_intentos.down.sql (pnpm db:revertir)
-- =====================================================================

-- ---------------------------------------------------------------------
-- sesiones
-- ---------------------------------------------------------------------
CREATE TABLE sesiones (
  id              uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id uuid         NOT NULL REFERENCES organizaciones(id),
  usuario_id      uuid         NOT NULL,
  creada_en       timestamptz  NOT NULL DEFAULT now(),
  expira_en       timestamptz  NOT NULL,
  cerrada_en      timestamptz,
  ip              inet,
  agente_usuario  varchar(300),
  CONSTRAINT uq_sesiones_org_id UNIQUE (organizacion_id, id),
  CONSTRAINT fk_sesiones_usuario FOREIGN KEY (organizacion_id, usuario_id)
    REFERENCES usuarios (organizacion_id, id),
  CONSTRAINT ck_sesiones_expira CHECK (expira_en > creada_en)
);
CREATE INDEX ix_sesiones_usuario ON sesiones (organizacion_id, usuario_id, creada_en);

ALTER TABLE sesiones ENABLE ROW LEVEL SECURITY;
CREATE POLICY aislamiento_organizacion ON sesiones
  USING (organizacion_id = app_organizacion_actual())
  WITH CHECK (organizacion_id = app_organizacion_actual());

-- ---------------------------------------------------------------------
-- intentos_ingreso (sin organizacion_id: ver encabezado)
-- ---------------------------------------------------------------------
CREATE TABLE intentos_ingreso (
  id        bigserial    PRIMARY KEY,
  clave     varchar(80)  NOT NULL,
  ip        inet,
  exitoso   boolean      NOT NULL,
  creado_en timestamptz  NOT NULL DEFAULT now()
);
CREATE INDEX ix_intentos_clave ON intentos_ingreso (clave, creado_en);
CREATE INDEX ix_intentos_ip ON intentos_ingreso (ip, creado_en) WHERE NOT exitoso;

-- Nadie fuera del dueño toca la tabla directamente.
REVOKE ALL ON intentos_ingreso FROM PUBLIC;
ALTER TABLE intentos_ingreso ENABLE ROW LEVEL SECURITY; -- sin políticas: nadie salvo el dueño ve filas

/**
 * Segundos que faltan para que la clave o la IP puedan intentar de nuevo (0 = sin bloqueo).
 * - Por clave: p_max_clave fallos dentro de la ventana, contados después del último ingreso exitoso.
 * - Por IP: p_max_ip fallos dentro de la ventana (un ingreso exitoso no los reinicia).
 * El bloqueo dura hasta que el más antiguo de esos fallos sale de la ventana.
 */
CREATE FUNCTION estado_bloqueo_ingreso(
  p_clave text, p_ip inet, p_ventana_segundos integer, p_max_clave integer, p_max_ip integer
) RETURNS integer
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ventana      interval := make_interval(secs => p_ventana_segundos);
  v_ultimo_exito timestamptz;
  v_hasta_clave  timestamptz;
  v_hasta_ip     timestamptz;
BEGIN
  SELECT max(creado_en) INTO v_ultimo_exito
    FROM intentos_ingreso WHERE clave = p_clave AND exitoso;

  SELECT CASE WHEN count(*) >= p_max_clave THEN min(f.creado_en) + v_ventana END INTO v_hasta_clave
    FROM (SELECT creado_en FROM intentos_ingreso
           WHERE clave = p_clave AND NOT exitoso
             AND creado_en > now() - v_ventana
             AND creado_en > coalesce(v_ultimo_exito, '-infinity')
           ORDER BY creado_en DESC
           LIMIT p_max_clave) f;

  IF p_ip IS NOT NULL THEN
    SELECT CASE WHEN count(*) >= p_max_ip THEN min(f.creado_en) + v_ventana END INTO v_hasta_ip
      FROM (SELECT creado_en FROM intentos_ingreso
             WHERE ip = p_ip AND NOT exitoso AND creado_en > now() - v_ventana
             ORDER BY creado_en DESC
             LIMIT p_max_ip) f;
  END IF;

  RETURN greatest(0, ceil(extract(epoch FROM greatest(v_hasta_clave, v_hasta_ip) - now())))::integer;
END
$$;

CREATE FUNCTION registrar_intento_ingreso(p_clave text, p_ip inet, p_exitoso boolean)
RETURNS void
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  INSERT INTO intentos_ingreso (clave, ip, exitoso) VALUES (p_clave, p_ip, p_exitoso)
$$;

REVOKE ALL ON FUNCTION estado_bloqueo_ingreso(text, inet, integer, integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION registrar_intento_ingreso(text, inet, boolean) FROM PUBLIC;

-- ---------------------------------------------------------------------
-- Privilegios mínimos del rol de la API
-- ---------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nalux_app') THEN
    GRANT SELECT, INSERT, UPDATE ON sesiones TO nalux_app;
    GRANT EXECUTE ON FUNCTION estado_bloqueo_ingreso(text, inet, integer, integer, integer) TO nalux_app;
    GRANT EXECUTE ON FUNCTION registrar_intento_ingreso(text, inet, boolean) TO nalux_app;
  ELSE
    RAISE NOTICE 'El usuario nalux_app no existe: ejecuta sql/00_crear_base_y_roles.sql y vuelve a migrar.';
  END IF;
END
$$;
