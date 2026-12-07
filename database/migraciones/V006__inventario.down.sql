-- =====================================================================
-- Deshace V006 · Inventario (H5). Borra TODO el inventario cargado.
-- =====================================================================

DROP TRIGGER IF EXISTS tg_movimientos_stock_aplicar ON movimientos_stock;
DROP FUNCTION IF EXISTS bloquear_stock(uuid, uuid);
DROP FUNCTION IF EXISTS aplicar_movimiento_stock();

DROP TABLE IF EXISTS movimientos_stock;
DROP TABLE IF EXISTS stock;
DROP TYPE IF EXISTS tipo_movimiento;
DROP TABLE IF EXISTS variantes;
DROP TABLE IF EXISTS productos;
DROP TABLE IF EXISTS proveedores;
DROP TABLE IF EXISTS catalogo_valores;
DROP TYPE IF EXISTS tipo_catalogo;
DROP TABLE IF EXISTS categorias;

-- Contador de códigos internos y auditoría del módulo (las tablas ya no existen).
DELETE FROM contadores WHERE clave = 'codigo_interno';
DELETE FROM auditoria WHERE entidad IN ('producto', 'categoria', 'catalogo_valor', 'proveedor', 'inventario');
