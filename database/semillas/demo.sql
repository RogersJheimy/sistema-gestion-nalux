-- =====================================================================
-- Datos de prueba FICTICIOS (solo desarrollo). Ningún dato es de NALUX.
-- Dos ópticas de demostración para comprobar la separación por óptica.
--
-- Se ejecuta con el usuario dueño (nalux): pnpm db:semilla
-- Se puede ejecutar varias veces: no duplica filas (ON CONFLICT DO NOTHING).
--
-- Las contraseñas de los usuarios aún no sirven para ingresar: el login
-- se implementa en el siguiente paso y ahí se asignarán contraseñas reales.
-- El formato del Nº de historia clínica está pendiente de NALUX: se deja vacío.
-- =====================================================================

-- Ópticas -------------------------------------------------------------
INSERT INTO organizaciones (id, nombre, slug) VALUES
  ('a0000000-0000-4000-8000-000000000001', 'Óptica Demo Norte', 'demo-norte'),
  ('b0000000-0000-4000-8000-000000000001', 'Óptica Demo Sur',   'demo-sur')
ON CONFLICT (id) DO NOTHING;

-- Administradores generales (sin creado_por: son los primeros usuarios)
INSERT INTO usuarios (id, organizacion_id, nombre_completo, correo, hash_contrasena, es_administrador_general) VALUES
  ('a0000000-0000-4000-8000-0000000000a1', 'a0000000-0000-4000-8000-000000000001',
   'Administradora Demo Norte', 'admin@demo-norte.test', '!pendiente-login', true),
  ('b0000000-0000-4000-8000-0000000000a1', 'b0000000-0000-4000-8000-000000000001',
   'Administrador Demo Sur', 'admin@demo-sur.test', '!pendiente-login', true)
ON CONFLICT (id) DO NOTHING;

-- Sucursales y una campaña --------------------------------------------
INSERT INTO sucursales (id, organizacion_id, nombre, tipo, fecha_inicio, fecha_fin, creado_por) VALUES
  ('a0000000-0000-4000-8000-0000000000b1', 'a0000000-0000-4000-8000-000000000001',
   'Sucursal Central', 'sucursal', NULL, NULL, 'a0000000-0000-4000-8000-0000000000a1'),
  ('a0000000-0000-4000-8000-0000000000b2', 'a0000000-0000-4000-8000-000000000001',
   'Campaña Demo Enero', 'campana', '2027-01-10', '2027-01-20', 'a0000000-0000-4000-8000-0000000000a1'),
  ('b0000000-0000-4000-8000-0000000000b1', 'b0000000-0000-4000-8000-000000000001',
   'Sucursal Única', 'sucursal', NULL, NULL, 'b0000000-0000-4000-8000-0000000000a1')
ON CONFLICT (id) DO NOTHING;

-- Plantillas de rol (borrador, a validar con NALUX) -------------------
INSERT INTO roles_plantilla (id, organizacion_id, nombre, descripcion, creado_por) VALUES
  ('a0000000-0000-4000-8000-0000000000c1', 'a0000000-0000-4000-8000-000000000001',
   'Administrador de sucursal', 'Ventas, órdenes e inventario de su sucursal', 'a0000000-0000-4000-8000-0000000000a1'),
  ('a0000000-0000-4000-8000-0000000000c2', 'a0000000-0000-4000-8000-000000000001',
   'Vendedor', 'Pacientes, cotizador, ventas y su propia caja', 'a0000000-0000-4000-8000-0000000000a1'),
  ('a0000000-0000-4000-8000-0000000000c3', 'a0000000-0000-4000-8000-000000000001',
   'Clínico', 'Pacientes e historias clínicas', 'a0000000-0000-4000-8000-0000000000a1')
ON CONFLICT (id) DO NOTHING;

INSERT INTO rol_plantilla_permisos (organizacion_id, rol_plantilla_id, permiso_codigo)
SELECT 'a0000000-0000-4000-8000-000000000001'::uuid, r.rol::uuid, p.codigo
FROM (VALUES
  ('a0000000-0000-4000-8000-0000000000c1', ARRAY['pacientes.ver','pacientes.crear','pacientes.editar','clinica.ver',
     'cotizador.usar','inventario.ver','inventario.editar','ventas.ver','ventas.registrar','ventas.anular','caja.ver_propia']),
  ('a0000000-0000-4000-8000-0000000000c2', ARRAY['pacientes.ver','pacientes.crear','pacientes.editar',
     'cotizador.usar','inventario.ver','ventas.ver','ventas.registrar','caja.ver_propia']),
  ('a0000000-0000-4000-8000-0000000000c3', ARRAY['pacientes.ver','clinica.ver','clinica.registrar'])
) AS r(rol, codigos)
CROSS JOIN LATERAL unnest(r.codigos) AS p(codigo)
ON CONFLICT DO NOTHING;

-- Una vendedora en Norte, con los permisos de su plantilla -----------
INSERT INTO usuarios (id, organizacion_id, nombre_completo, correo, hash_contrasena, rol_plantilla_id, creado_por) VALUES
  ('a0000000-0000-4000-8000-0000000000a2', 'a0000000-0000-4000-8000-000000000001',
   'Vendedora Demo', 'vendedora@demo-norte.test', '!pendiente-login',
   'a0000000-0000-4000-8000-0000000000c2', 'a0000000-0000-4000-8000-0000000000a1')
ON CONFLICT (id) DO NOTHING;

INSERT INTO usuario_permisos (organizacion_id, usuario_id, permiso_codigo)
SELECT organizacion_id, 'a0000000-0000-4000-8000-0000000000a2'::uuid, permiso_codigo
FROM rol_plantilla_permisos
WHERE rol_plantilla_id = 'a0000000-0000-4000-8000-0000000000c2'
ON CONFLICT DO NOTHING;

INSERT INTO usuario_sucursales (organizacion_id, usuario_id, sucursal_id) VALUES
  ('a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000a1', 'a0000000-0000-4000-8000-0000000000b1'),
  ('a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000a1', 'a0000000-0000-4000-8000-0000000000b2'),
  ('a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000a2', 'a0000000-0000-4000-8000-0000000000b1'),
  ('b0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-0000000000a1', 'b0000000-0000-4000-8000-0000000000b1')
ON CONFLICT DO NOTHING;

-- Pacientes ficticios --------------------------------------------------
INSERT INTO pacientes (id, organizacion_id, tipo, nombres, apellidos, ci, fecha_nacimiento, celular, ocupacion, sucursal_registro_id, creado_por) VALUES
  ('a0000000-0000-4000-8000-0000000000d1', 'a0000000-0000-4000-8000-000000000001', 'propio',
   'Ana', 'Prueba', '9000001', '1990-03-14', '70000001', 'Docente', 'a0000000-0000-4000-8000-0000000000b1', 'a0000000-0000-4000-8000-0000000000a2'),
  ('a0000000-0000-4000-8000-0000000000d2', 'a0000000-0000-4000-8000-000000000001', 'propio',
   'Luis', 'Ejemplo', '9000002', '1985-07-02', '70000002', 'Contador', 'a0000000-0000-4000-8000-0000000000b1', 'a0000000-0000-4000-8000-0000000000a2'),
  ('a0000000-0000-4000-8000-0000000000d3', 'a0000000-0000-4000-8000-000000000001', 'externo',
   'María', 'Demo', '9000003', '2001-11-20', '70000003', 'Estudiante', 'a0000000-0000-4000-8000-0000000000b1', 'a0000000-0000-4000-8000-0000000000a2'),
  ('a0000000-0000-4000-8000-0000000000d4', 'a0000000-0000-4000-8000-000000000001', 'propio',
   'Carlos', 'Ficticio', NULL, '1972-01-30', '70000004', 'Comerciante', 'a0000000-0000-4000-8000-0000000000b2', 'a0000000-0000-4000-8000-0000000000a1'),
  ('b0000000-0000-4000-8000-0000000000d1', 'b0000000-0000-4000-8000-000000000001', 'externo',
   'Sofía', 'Muestra', '9000001', '1995-05-05', '70000011', 'Ingeniera', 'b0000000-0000-4000-8000-0000000000b1', 'b0000000-0000-4000-8000-0000000000a1')
ON CONFLICT (id) DO NOTHING;
