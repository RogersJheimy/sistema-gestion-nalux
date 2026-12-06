-- Deshace V004__pacientes.sql
DROP FUNCTION IF EXISTS siguiente_contador(text);
DROP INDEX IF EXISTS ix_pacientes_org_nacimiento;
DROP INDEX IF EXISTS ix_pacientes_busqueda;
DROP FUNCTION IF EXISTS sin_tildes(text);
DROP EXTENSION IF EXISTS pg_trgm;
DROP EXTENSION IF EXISTS unaccent;
