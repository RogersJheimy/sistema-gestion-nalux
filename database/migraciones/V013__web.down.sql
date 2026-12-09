-- =====================================================================
-- Deshace V013 · Web institucional y catálogo (H12). Borra contenido, imágenes y promociones
-- de la web y las columnas de publicación de los productos. Los archivos de ARCHIVOS_DIR
-- no se borran.
-- =====================================================================
DROP TABLE IF EXISTS promociones;
DROP TABLE IF EXISTS web_imagenes;
DROP TABLE IF EXISTS web_contenido;
DROP FUNCTION IF EXISTS organizacion_web(text);
DROP INDEX IF EXISTS ix_productos_publicados;
ALTER TABLE productos
  DROP COLUMN IF EXISTS publicado_web,
  DROP COLUMN IF EXISTS nombre_web,
  DROP COLUMN IF EXISTS descripcion_web,
  DROP COLUMN IF EXISTS mostrar_precio_web;
DELETE FROM auditoria WHERE entidad IN ('web', 'web_imagen', 'promocion');
