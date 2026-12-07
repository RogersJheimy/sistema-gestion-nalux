-- Deshace V005__administracion.sql
DROP INDEX IF EXISTS ix_auditoria_usuario;

DELETE FROM usuario_permisos WHERE permiso_codigo = 'auditoria.ver';
DELETE FROM rol_plantilla_permisos WHERE permiso_codigo = 'auditoria.ver';
DELETE FROM permisos WHERE codigo = 'auditoria.ver';

DROP FUNCTION IF EXISTS guardar_logo_organizacion_actual(bytea, text);
DROP FUNCTION IF EXISTS actualizar_organizacion_actual(text, jsonb);

DROP POLICY IF EXISTS aislamiento_organizacion ON organizaciones;
ALTER TABLE organizaciones DISABLE ROW LEVEL SECURITY;

ALTER TABLE organizaciones
  DROP CONSTRAINT IF EXISTS ck_organizaciones_logo_completo,
  DROP CONSTRAINT IF EXISTS ck_organizaciones_logo_tamano,
  DROP CONSTRAINT IF EXISTS ck_organizaciones_logo_tipo,
  DROP COLUMN IF EXISTS logo_actualizado_en,
  DROP COLUMN IF EXISTS logo_tipo,
  DROP COLUMN IF EXISTS logo;

ALTER TABLE roles_plantilla DROP COLUMN IF EXISTS activo;
