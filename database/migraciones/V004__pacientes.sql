-- =====================================================================
-- V004 · Pacientes completo (H3)
--
-- - Búsqueda sin tildes ni mayúsculas: extensiones unaccent y pg_trgm
--   (ambas "trusted": las crea el usuario dueño, sin superusuario),
--   función inmutable sin_tildes() e índice GIN trigram.
-- - Índice para avisar posibles duplicados por nombre + fecha de nacimiento.
-- - siguiente_contador(): numeración por óptica en la tabla contadores
--   (Nº HC, Nº de orden…). El formato del Nº HC está PENDIENTE de NALUX:
--   la función queda lista, pero el registro de pacientes todavía no la usa.
-- - La tabla pacientes no cambia: los campos extra de afiliación están pendientes.
--
-- Se ejecuta con el usuario dueño (nalux): pnpm db:migrar
-- Para deshacer: V004__pacientes.down.sql (pnpm db:revertir)
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Texto en minúsculas y sin tildes. IMMUTABLE (con diccionario explícito)
-- para poder usarla en índices; unaccent() sola es STABLE.
CREATE FUNCTION sin_tildes(texto text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
AS $$ SELECT lower(public.unaccent('public.unaccent'::regdictionary, texto)) $$;

-- Búsqueda del listado: nombres, apellidos, C.I. y celular en un solo texto.
-- El backend exige que CADA palabra buscada aparezca en ese texto (en cualquier orden)
-- y usa la MISMA expresión, para que el índice se use (pacientes.service.ts).
CREATE INDEX ix_pacientes_busqueda ON pacientes USING gin (
  sin_tildes(nombres || ' ' || apellidos || ' ' || coalesce(ci, '') || ' ' || coalesce(celular, '')) gin_trgm_ops
);

-- Posibles duplicados por nombre + fecha de nacimiento.
CREATE INDEX ix_pacientes_org_nacimiento ON pacientes (organizacion_id, fecha_nacimiento);

-- Siguiente número de un contador de la óptica actual (empieza en 1).
-- SECURITY INVOKER: corre con los privilegios y el RLS de quien la llama,
-- así que solo puede tocar los contadores de su propia óptica.
-- Dos transacciones simultáneas se serializan en la fila: nunca repiten número.
CREATE FUNCTION siguiente_contador(p_clave text) RETURNS bigint
LANGUAGE sql VOLATILE
AS $$
  INSERT INTO contadores AS c (organizacion_id, clave, valor)
  VALUES (app_organizacion_actual(), p_clave, 1)
  ON CONFLICT (organizacion_id, clave) DO UPDATE SET valor = c.valor + 1
  RETURNING c.valor
$$;

-- ---------------------------------------------------------------------
-- Privilegios de nalux_app: ya tiene SELECT, INSERT, UPDATE en pacientes
-- y contadores (sin DELETE: nada se borra). Solo se agregan las funciones.
-- ---------------------------------------------------------------------
REVOKE ALL ON FUNCTION sin_tildes(text), siguiente_contador(text) FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nalux_app') THEN
    GRANT EXECUTE ON FUNCTION sin_tildes(text), siguiente_contador(text) TO nalux_app;
  ELSE
    RAISE NOTICE 'El usuario nalux_app no existe: ejecuta sql/00_crear_base_y_roles.sql y vuelve a migrar.';
  END IF;
END
$$;
