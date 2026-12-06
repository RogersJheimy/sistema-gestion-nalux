-- =====================================================================
-- NALUX · Crear la base de datos y sus dos usuarios (SOLO desarrollo local)
--
-- Ejecutar UNA sola vez, conectado como superusuario (postgres),
-- en pgAdmin (Query Tool sobre la base "postgres") o en psql:
--   psql -U postgres -f database/sql/00_crear_base_y_roles.sql
--
-- Requiere PostgreSQL 13 o superior.
-- Las contraseñas son de desarrollo y coinciden con database/.env.example
-- y backend/.env.example. En producción se usan otras.
-- =====================================================================

-- Dueño de las tablas: lo usan solo las migraciones.
CREATE ROLE nalux LOGIN PASSWORD 'nalux_dev_local';

-- Usuario del backend: no es dueño de las tablas y no puede saltarse
-- Row Level Security, así que solo ve los datos de su óptica.
CREATE ROLE nalux_app LOGIN PASSWORD 'nalux_app_dev'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;

CREATE DATABASE nalux_dev OWNER nalux ENCODING 'UTF8' TEMPLATE template0;

GRANT CONNECT ON DATABASE nalux_dev TO nalux_app;
