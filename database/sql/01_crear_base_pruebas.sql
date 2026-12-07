-- =====================================================================
-- NALUX · Base SOLO para las pruebas automáticas (desarrollo local)
--
-- Ejecutar UNA sola vez, conectado como superusuario (postgres), después de
-- 00_crear_base_y_roles.sql (los roles nalux y nalux_app ya existen: son del
-- servidor, no de una base):
--   psql -U postgres -f database/sql/01_crear_base_pruebas.sql
--
-- Las pruebas (pnpm test:e2e) la borran y la rehacen en cada corrida
-- (revierten todas las migraciones, migran y cargan la semilla), así que
-- lo que se cree a mano en nalux_dev nunca rompe las pruebas.
-- Los privilegios de nalux_app sobre tablas y funciones los dan las
-- migraciones, igual que en nalux_dev.
-- =====================================================================

CREATE DATABASE nalux_test OWNER nalux ENCODING 'UTF8' TEMPLATE template0;

GRANT CONNECT ON DATABASE nalux_test TO nalux_app;
