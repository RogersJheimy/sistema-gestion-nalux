-- Deshace V003__sesiones_e_intentos.sql
DROP FUNCTION IF EXISTS registrar_intento_ingreso(text, inet, boolean);
DROP FUNCTION IF EXISTS estado_bloqueo_ingreso(text, inet, integer, integer, integer);
DROP TABLE IF EXISTS intentos_ingreso;
DROP TABLE IF EXISTS sesiones;
