-- =====================================================================
-- NALUX · Crear la base de PRODUCCIÓN y sus dos usuarios (H11)
--
-- Ejecutar UNA sola vez en el servidor, como superusuario, pasando las contraseñas
-- como variables (no se escriben en ningún archivo ni quedan en el historial si se
-- usa "read -s"; ver docs/despliegue.md):
--
--   sudo -u postgres psql -v ON_ERROR_STOP=1 \
--     -v clave_duenio="$CLAVE_DUENIO" -v clave_app="$CLAVE_APP" \
--     -f database/sql/00_produccion.sql
--
-- Diferencias con 00_crear_base_y_roles.sql (desarrollo): base "nalux" (no termina en
-- _dev ni _test: la semilla de demostración se niega a cargarse en ella), contraseñas
-- fuertes recibidas por variable y sin acceso del público a la base.
-- Después: pnpm db:migrar (con database/.env del servidor) y pnpm db:crear-organizacion.
-- NUNCA pnpm db:semilla en producción.
-- =====================================================================
\if :{?clave_duenio}
\else
  \echo 'Falta -v clave_duenio=...'
  \quit
\endif
\if :{?clave_app}
\else
  \echo 'Falta -v clave_app=...'
  \quit
\endif

-- Dueño de las tablas: solo lo usan las migraciones, el script de la organización y los respaldos.
CREATE ROLE nalux LOGIN PASSWORD :'clave_duenio';

-- Usuario de la API: no es dueño de las tablas y no puede saltarse Row Level Security.
CREATE ROLE nalux_app LOGIN PASSWORD :'clave_app'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;

CREATE DATABASE nalux OWNER nalux ENCODING 'UTF8' TEMPLATE template0;

REVOKE ALL ON DATABASE nalux FROM PUBLIC;
GRANT CONNECT ON DATABASE nalux TO nalux_app;
