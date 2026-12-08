-- =====================================================================
-- Deshace V010 · Órdenes de trabajo (H8, parte B). Borra órdenes, su historial y las etapas.
-- Las ventas no cambian.
-- =====================================================================

DROP TABLE IF EXISTS orden_etapas_historial;
DROP TABLE IF EXISTS ordenes_trabajo;
DROP TABLE IF EXISTS etapas_orden;
DROP FUNCTION IF EXISTS registrar_etapa_orden();
DROP FUNCTION IF EXISTS proteger_orden_anulada();

DELETE FROM contadores WHERE clave = 'nro_orden';
UPDATE organizaciones SET configuracion = jsonb_set(configuracion, '{ventas}', (configuracion->'ventas') - 'prefijo_orden')
 WHERE configuracion->'ventas' ? 'prefijo_orden';
DELETE FROM auditoria WHERE entidad IN ('orden', 'etapa_orden');
