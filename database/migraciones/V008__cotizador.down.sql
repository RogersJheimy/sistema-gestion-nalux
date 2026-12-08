-- =====================================================================
-- Deshace V008 · Cotizador (H7). Borra materiales, tarifas y las recetas externas.
-- =====================================================================

DROP TABLE IF EXISTS tarifas_cristal;
DROP TABLE IF EXISTS materiales_cristal;
DROP TABLE IF EXISTS clasificaciones_cristal;
DROP TYPE IF EXISTS tipo_clasificacion_cristal;

-- Las recetas externas necesitan fecha_receta: sin la columna, no se pueden conservar.
DELETE FROM medidas WHERE origen = 'receta_externa';
DROP INDEX IF EXISTS ix_medidas_ultima;
ALTER TABLE medidas
  DROP CONSTRAINT IF EXISTS ck_medidas_receta,
  DROP COLUMN IF EXISTS activo,
  DROP COLUMN IF EXISTS emitida_por,
  DROP COLUMN IF EXISTS fecha_receta;

-- La extensión btree_gist se deja (no tiene datos y otra migración podría usarla).

-- Configuración y auditoría del módulo.
UPDATE organizaciones SET configuracion = configuracion - 'cotizador' WHERE configuracion ? 'cotizador';
DELETE FROM auditoria
 WHERE entidad IN ('material_cristal', 'tarifa_cristal', 'clasificacion_cristal', 'cotizador')
    OR accion IN ('usar_medida', 'registrar_receta_externa', 'anular_medida');
