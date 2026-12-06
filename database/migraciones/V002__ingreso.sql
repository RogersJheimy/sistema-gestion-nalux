-- =====================================================================
-- V002 · Ingreso al sistema (login)
--
-- 1. usuarios.nombre_usuario: alternativa al correo para ingresar
--    (pedido por Roger el 06/12/2026). Opcional y único en todo el sistema,
--    igual que el correo, porque al ingresar aún no se conoce la óptica.
--    No puede llevar "@": así se distingue de un correo.
--
-- 2. buscar_usuario_para_ingreso(identificador): la ÚNICA lectura de un usuario
--    antes de conocer su organización (docs/modelo-datos-nucleo.md, sección 6.6).
--    Es SECURITY DEFINER (se ejecuta con los permisos de su dueño, nalux, que no
--    está sujeto a RLS), pero solo devuelve una fila para un correo o usuario
--    exacto, con lo mínimo para validar la contraseña. Solo nalux_app la ejecuta.
--
-- Se ejecuta con el usuario dueño (nalux): pnpm db:migrar
-- Para deshacer: V002__ingreso.down.sql (pnpm db:revertir)
-- =====================================================================

ALTER TABLE usuarios ADD COLUMN nombre_usuario citext;
ALTER TABLE usuarios
  ADD CONSTRAINT uq_usuarios_nombre_usuario UNIQUE (nombre_usuario),
  ADD CONSTRAINT ck_usuarios_nombre_usuario CHECK (nombre_usuario::text ~ '^[A-Za-z0-9._-]{3,40}$');

CREATE FUNCTION buscar_usuario_para_ingreso(p_identificador text)
RETURNS TABLE (
  usuario_id          uuid,
  organizacion_id     uuid,
  hash_contrasena     text,
  usuario_activo      boolean,
  organizacion_activa boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT u.id, u.organizacion_id, u.hash_contrasena, u.activo, o.activo
    FROM usuarios u
    JOIN organizaciones o ON o.id = u.organizacion_id
   WHERE CASE
           WHEN position('@' IN p_identificador) > 0 THEN u.correo = p_identificador::citext
           ELSE u.nombre_usuario = p_identificador::citext
         END
   LIMIT 1
$$;

REVOKE ALL ON FUNCTION buscar_usuario_para_ingreso(text) FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nalux_app') THEN
    GRANT EXECUTE ON FUNCTION buscar_usuario_para_ingreso(text) TO nalux_app;
  ELSE
    RAISE NOTICE 'El usuario nalux_app no existe: ejecuta sql/00_crear_base_y_roles.sql y vuelve a migrar.';
  END IF;
END
$$;
