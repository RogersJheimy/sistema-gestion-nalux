-- =====================================================================
-- Deshace V011 · Caja (H9). Borra los movimientos de caja y los tipos de egreso.
-- Los pagos de las ventas no cambian (la caja se puede volver a generar desde ellos).
-- Los archivos de comprobantes en ARCHIVOS_DIR no se borran.
-- =====================================================================

DROP TRIGGER IF EXISTS tg_pagos_caja ON pagos;
DROP TABLE IF EXISTS movimientos_caja;
DROP TABLE IF EXISTS tipos_egreso;
DROP FUNCTION IF EXISTS registrar_pago_en_caja();
DROP FUNCTION IF EXISTS proteger_movimiento_caja();
DROP TYPE IF EXISTS origen_movimiento_caja;
DROP TYPE IF EXISTS tipo_movimiento_caja;

DELETE FROM usuario_permisos WHERE permiso_codigo = 'caja.administrar';
DELETE FROM rol_plantilla_permisos WHERE permiso_codigo = 'caja.administrar';
DELETE FROM permisos WHERE codigo = 'caja.administrar';

DELETE FROM auditoria WHERE entidad IN ('caja', 'movimiento_caja', 'tipo_egreso');
