-- =====================================================================
-- Deshace V001 · Núcleo. BORRA las tablas del núcleo y todos sus datos.
-- Se ejecuta con: pnpm db:revertir
-- =====================================================================

DROP TABLE IF EXISTS auditoria;
DROP TABLE IF EXISTS contadores;
DROP TABLE IF EXISTS pacientes;
DROP TABLE IF EXISTS usuario_sucursales;
DROP TABLE IF EXISTS usuario_permisos;
DROP TABLE IF EXISTS rol_plantilla_permisos;
ALTER TABLE IF EXISTS usuarios DROP CONSTRAINT IF EXISTS fk_usuarios_rol_plantilla;
DROP TABLE IF EXISTS roles_plantilla;
DROP TABLE IF EXISTS permisos;
DROP TABLE IF EXISTS sucursales;
DROP TABLE IF EXISTS usuarios;
DROP TABLE IF EXISTS organizaciones;
DROP FUNCTION IF EXISTS app_organizacion_actual();
DROP TYPE IF EXISTS tipo_paciente;
DROP TYPE IF EXISTS tipo_sucursal;
-- La extensión citext se deja instalada.
