-- Deshace V014 · Revisión general: limpieza, privilegios e índices.
DROP FUNCTION IF EXISTS limpiar_tablas_sistema(int, int);

GRANT EXECUTE ON FUNCTION validar_pago() TO PUBLIC;
GRANT EXECUTE ON FUNCTION registrar_pago_en_caja() TO PUBLIC;
GRANT EXECUTE ON FUNCTION registrar_etapa_orden() TO PUBLIC;
GRANT EXECUTE ON FUNCTION proteger_venta_anulada() TO PUBLIC;
GRANT EXECUTE ON FUNCTION proteger_orden_anulada() TO PUBLIC;
GRANT EXECUTE ON FUNCTION proteger_movimiento_caja() TO PUBLIC;
GRANT EXECUTE ON FUNCTION comprobar_total_venta() TO PUBLIC;

DROP INDEX IF EXISTS ix_intentos_fecha;
DROP INDEX IF EXISTS ix_sesiones_vencimiento;
DROP INDEX IF EXISTS ix_movimientos_stock_usuario;
DROP INDEX IF EXISTS ix_pacientes_sucursal_registro;
DROP INDEX IF EXISTS ix_orden_etapas_historial_etapa;
DROP INDEX IF EXISTS ix_ordenes_trabajo_sucursal;
DROP INDEX IF EXISTS ix_consultas_sucursal;
DROP INDEX IF EXISTS ix_venta_lineas_medida;
DROP INDEX IF EXISTS ix_movimientos_caja_tipo_egreso;
DROP INDEX IF EXISTS ix_movimientos_caja_medio;
DROP INDEX IF EXISTS ix_movimientos_caja_venta;
DROP INDEX IF EXISTS ix_pagos_usuario;
DROP INDEX IF EXISTS ix_pagos_medio;
