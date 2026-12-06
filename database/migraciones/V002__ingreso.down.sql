-- Deshace V002__ingreso.sql
DROP FUNCTION IF EXISTS buscar_usuario_para_ingreso(text);
ALTER TABLE usuarios DROP CONSTRAINT IF EXISTS ck_usuarios_nombre_usuario;
ALTER TABLE usuarios DROP CONSTRAINT IF EXISTS uq_usuarios_nombre_usuario;
ALTER TABLE usuarios DROP COLUMN IF EXISTS nombre_usuario;
