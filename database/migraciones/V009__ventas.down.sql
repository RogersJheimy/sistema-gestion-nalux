-- =====================================================================
-- Deshace V009 · Ventas y pagos (H8, parte A). Borra ventas, líneas, pagos y medios de pago.
-- Los movimientos de stock de las ventas se conservan como salidas y entradas comunes
-- (el stock sigue cuadrando con sus movimientos); solo pierden la referencia a la venta.
-- =====================================================================

DROP INDEX IF EXISTS ix_movimientos_venta;
ALTER TABLE movimientos_stock
  DROP CONSTRAINT IF EXISTS fk_movimientos_venta,
  DROP COLUMN IF EXISTS venta_id;

DROP TABLE IF EXISTS pagos;
DROP TABLE IF EXISTS venta_lineas;
DROP TABLE IF EXISTS ventas;
DROP TABLE IF EXISTS medios_pago;
DROP FUNCTION IF EXISTS validar_pago();
DROP FUNCTION IF EXISTS comprobar_total_venta();
DROP FUNCTION IF EXISTS proteger_venta_anulada();
DROP TYPE IF EXISTS tipo_pago;
DROP TYPE IF EXISTS tipo_linea_venta;

DELETE FROM usuario_permisos WHERE permiso_codigo = 'ventas.administrar';
DELETE FROM rol_plantilla_permisos WHERE permiso_codigo = 'ventas.administrar';
DELETE FROM permisos WHERE codigo = 'ventas.administrar';

-- Numeración, configuración y auditoría del módulo.
DELETE FROM contadores WHERE clave = 'nro_venta';
UPDATE organizaciones SET configuracion = configuracion - 'ventas' WHERE configuracion ? 'ventas';
DELETE FROM auditoria WHERE entidad IN ('venta', 'medio_pago');
