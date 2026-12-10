-- =====================================================================
-- V014 · Revisión general (10/12/2026): índices, privilegios y limpieza.
--   B7  Índices para claves foráneas que se usan en filtros y uniones.
--   B4  Las funciones de trigger dejan de ser ejecutables por PUBLIC (los triggers siguen
--       disparándose: PostgreSQL no comprueba EXECUTE al disparar un trigger).
--   M6  limpiar_tablas_sistema(): borra intentos de ingreso y sesiones viejas. Solo la
--       ejecuta el dueño (cron, despliegue/limpieza.sh); nalux_app no tiene EXECUTE.
--       La auditoría NO se toca: su retención la decide la dueña.
-- Se ejecuta con el usuario dueño (nalux): pnpm db:migrar
-- Para deshacer: V014__revision_general.down.sql (pnpm db:revertir)
-- =====================================================================

-- B7 · Índices.
CREATE INDEX ix_pagos_medio ON pagos (organizacion_id, medio_pago_id);
CREATE INDEX ix_pagos_usuario ON pagos (organizacion_id, usuario_id, creado_en);
CREATE INDEX ix_movimientos_caja_venta ON movimientos_caja (organizacion_id, venta_id) WHERE venta_id IS NOT NULL;
CREATE INDEX ix_movimientos_caja_medio ON movimientos_caja (organizacion_id, medio_pago_id) WHERE medio_pago_id IS NOT NULL;
CREATE INDEX ix_movimientos_caja_tipo_egreso ON movimientos_caja (organizacion_id, tipo_egreso_id) WHERE tipo_egreso_id IS NOT NULL;
CREATE INDEX ix_venta_lineas_medida ON venta_lineas (organizacion_id, medida_id) WHERE medida_id IS NOT NULL;
CREATE INDEX ix_consultas_sucursal ON consultas (organizacion_id, sucursal_id, creado_en);
CREATE INDEX ix_ordenes_trabajo_sucursal ON ordenes_trabajo (organizacion_id, sucursal_id);
CREATE INDEX ix_orden_etapas_historial_etapa ON orden_etapas_historial (organizacion_id, etapa_id);
CREATE INDEX ix_pacientes_sucursal_registro ON pacientes (organizacion_id, sucursal_registro_id);
CREATE INDEX ix_movimientos_stock_usuario ON movimientos_stock (organizacion_id, usuario_id, creado_en);
CREATE INDEX ix_sesiones_vencimiento ON sesiones (expira_en);
CREATE INDEX ix_intentos_fecha ON intentos_ingreso (creado_en);

-- B4 · Funciones de trigger sin EXECUTE para PUBLIC.
REVOKE EXECUTE ON FUNCTION comprobar_total_venta() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION proteger_movimiento_caja() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION proteger_orden_anulada() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION proteger_venta_anulada() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION registrar_etapa_orden() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION registrar_pago_en_caja() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION validar_pago() FROM PUBLIC;

-- M6 · Limpieza periódica de tablas de sistema.
CREATE FUNCTION limpiar_tablas_sistema(p_dias_intentos int DEFAULT 30, p_dias_sesiones int DEFAULT 90)
RETURNS TABLE (intentos_borrados bigint, sesiones_borradas bigint)
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_intentos bigint;
  v_sesiones bigint;
BEGIN
  IF p_dias_intentos < 1 OR p_dias_sesiones < 1 THEN
    RAISE EXCEPTION 'Los días a conservar deben ser 1 o más';
  END IF;
  -- Los intentos solo cuentan dentro de la ventana de bloqueo (15 minutos por defecto).
  DELETE FROM intentos_ingreso WHERE creado_en < now() - make_interval(days => p_dias_intentos);
  GET DIAGNOSTICS v_intentos = ROW_COUNT;
  -- Una sesión cerrada o vencida no vuelve a servir (SesionGuard la rechaza).
  DELETE FROM sesiones
   WHERE coalesce(least(cerrada_en, expira_en), expira_en) < now() - make_interval(days => p_dias_sesiones);
  GET DIAGNOSTICS v_sesiones = ROW_COUNT;
  RETURN QUERY SELECT v_intentos, v_sesiones;
END;
$$;
REVOKE EXECUTE ON FUNCTION limpiar_tablas_sistema(int, int) FROM PUBLIC;
