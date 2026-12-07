-- =====================================================================
-- Deshace V007 · Consulta clínica (H6). Borra TODAS las consultas y medidas.
-- Los archivos de fotos en ARCHIVOS_DIR no se tocan (bórralos a mano si hace falta).
-- =====================================================================

DROP TABLE IF EXISTS medidas;
DROP TABLE IF EXISTS consulta_adjuntos;
DROP TABLE IF EXISTS consulta_notas;
DROP TABLE IF EXISTS consulta_refracciones;
DROP TABLE IF EXISTS consulta_valores;
DROP TABLE IF EXISTS consulta_antecedentes;
DROP TABLE IF EXISTS consultas;
DROP FUNCTION IF EXISTS proteger_consulta_cerrada();
DROP TYPE IF EXISTS origen_medida;
DROP TYPE IF EXISTS tipo_refraccion;
DROP TYPE IF EXISTS ojo_clinico;
DROP TYPE IF EXISTS estado_consulta;

-- Configuración clínica de las ópticas y auditoría del módulo.
UPDATE organizaciones SET configuracion = configuracion - 'clinica' WHERE configuracion ? 'clinica';
DELETE FROM auditoria
 WHERE entidad IN ('consulta', 'medida')
    OR accion IN ('ver_historia', 'ver_adjunto', 'imprimir_receta');
