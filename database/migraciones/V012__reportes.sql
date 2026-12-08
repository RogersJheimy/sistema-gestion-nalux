-- =====================================================================
-- V012 · Inicio y reportes (H10): solo índices para las agregaciones.
-- No hay tablas nuevas: los reportes se calculan en SQL sobre ventas, pagos,
-- movimientos de caja, pacientes y stock, siempre dentro de la óptica (RLS).
-- Se ejecuta con el usuario dueño (nalux): pnpm db:migrar
-- Para deshacer: V012__reportes.down.sql (pnpm db:revertir)
-- =====================================================================

-- Pacientes nuevos por periodo.
CREATE INDEX ix_pacientes_org_creado ON pacientes (organizacion_id, creado_en);
-- Rendimiento por vendedor.
CREATE INDEX ix_ventas_vendedor ON ventas (organizacion_id, vendedor_id, creado_en);
-- Productos y cristales vendidos.
CREATE INDEX ix_venta_lineas_variante ON venta_lineas (organizacion_id, variante_id) WHERE variante_id IS NOT NULL;
CREATE INDEX ix_venta_lineas_material ON venta_lineas (organizacion_id, material_id) WHERE material_id IS NOT NULL;
-- Cobrado por fecha en toda la óptica (el índice por sucursal ya existe).
CREATE INDEX ix_pagos_fecha ON pagos (organizacion_id, creado_en);
