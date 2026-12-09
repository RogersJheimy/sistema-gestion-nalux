-- =====================================================================
-- Datos de prueba FICTICIOS (solo desarrollo). Ningún dato es de NALUX.
-- Dos ópticas de demostración para comprobar la separación por óptica.
--
-- Se ejecuta con el usuario dueño (nalux): pnpm db:semilla
-- Se puede ejecutar varias veces: no duplica filas (ON CONFLICT DO NOTHING).
--
-- Requiere las migraciones V002 (columna nombre_usuario), V003, V004, V005 (configuración y plantillas activas), V006 (inventario), V007 (consulta clínica) y V008 (cotizador).
-- Contraseña de desarrollo de TODOS los usuarios demo: Demo-2026!
-- (guardada como hash argon2id; solo para desarrollo local).
-- Ingreso por correo o por nombre de usuario, p. ej. admin@demo-norte.test o admin.norte.
-- El formato del Nº de historia clínica está pendiente de NALUX: se deja vacío.
-- =====================================================================

-- Ópticas -------------------------------------------------------------
-- configuracion (H4): datos de contacto ficticios y el sufijo de los nombres de usuario
-- (convención nombre.optica). Si la óptica ya existe, solo se agregan las claves que falten:
-- lo que se cambió a mano en Configuración se conserva.
INSERT INTO organizaciones (id, nombre, slug, configuracion) VALUES
  ('a0000000-0000-4000-8000-000000000001', 'Óptica Demo Norte', 'demo-norte',
   '{"sufijo_usuarios": "norte", "prefijo_codigos": "NT-", "contacto": {"telefono": "2-2000001", "whatsapp": "+591 70000100", "correo": "contacto@demo-norte.test", "direccion": "Av. Ficticia 100, La Paz", "sitio_web": "https://demo-norte.test"}}'),
  ('b0000000-0000-4000-8000-000000000001', 'Óptica Demo Sur',   'demo-sur',
   '{"sufijo_usuarios": "sur", "prefijo_codigos": "SR-", "contacto": {"telefono": "2-2000002", "whatsapp": null, "correo": "contacto@demo-sur.test", "direccion": "Calle Inventada 200, La Paz", "sitio_web": null}}')
ON CONFLICT (id) DO UPDATE SET configuracion = EXCLUDED.configuracion || organizaciones.configuracion;

-- Administradores generales (sin creado_por: son los primeros usuarios)
-- Si ya existen (semilla anterior), se actualizan su contraseña y su nombre de usuario.
INSERT INTO usuarios (id, organizacion_id, nombre_completo, correo, nombre_usuario, hash_contrasena, es_administrador_general) VALUES
  ('a0000000-0000-4000-8000-0000000000a1', 'a0000000-0000-4000-8000-000000000001',
   'Administradora Demo Norte', 'admin@demo-norte.test', 'admin.norte', '$argon2id$v=19$m=19456,t=2,p=1$quNgTK0PKiPhb2BlHAgkYQ$nI3tRYmp1XcZSbz3TbkuYQwSIPnGF73MvgQy07LhIIk', true),
  ('b0000000-0000-4000-8000-0000000000a1', 'b0000000-0000-4000-8000-000000000001',
   'Administrador Demo Sur', 'admin@demo-sur.test', 'admin.sur', '$argon2id$v=19$m=19456,t=2,p=1$quNgTK0PKiPhb2BlHAgkYQ$nI3tRYmp1XcZSbz3TbkuYQwSIPnGF73MvgQy07LhIIk', true)
ON CONFLICT (id) DO UPDATE SET hash_contrasena = EXCLUDED.hash_contrasena, nombre_usuario = EXCLUDED.nombre_usuario;

-- Sucursales y una campaña --------------------------------------------
INSERT INTO sucursales (id, organizacion_id, nombre, tipo, fecha_inicio, fecha_fin, creado_por) VALUES
  ('a0000000-0000-4000-8000-0000000000b1', 'a0000000-0000-4000-8000-000000000001',
   'Sucursal Central', 'sucursal', NULL, NULL, 'a0000000-0000-4000-8000-0000000000a1'),
  ('a0000000-0000-4000-8000-0000000000b2', 'a0000000-0000-4000-8000-000000000001',
   'Campaña Demo Enero', 'campana', '2027-01-10', '2027-01-20', 'a0000000-0000-4000-8000-0000000000a1'),
  -- Campaña ya terminada: queda en la base, pero no aparece en el selector de sucursal (H2).
  ('a0000000-0000-4000-8000-0000000000b3', 'a0000000-0000-4000-8000-000000000001',
   'Campaña Demo Pasada', 'campana', '2026-06-01', '2026-06-10', 'a0000000-0000-4000-8000-0000000000a1'),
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
   'Clínico', 'Pacientes e historias clínicas', 'a0000000-0000-4000-8000-0000000000a1'),
  -- Sur tiene su propia plantilla: sirve para probar que las plantillas no se cruzan entre ópticas (H4).
  ('b0000000-0000-4000-8000-0000000000c1', 'b0000000-0000-4000-8000-000000000001',
   'Vendedor', 'Pacientes y ventas', 'b0000000-0000-4000-8000-0000000000a1')
ON CONFLICT (id) DO NOTHING;

INSERT INTO rol_plantilla_permisos (organizacion_id, rol_plantilla_id, permiso_codigo) VALUES
  ('b0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-0000000000c1', 'pacientes.ver'),
  ('b0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-0000000000c1', 'pacientes.crear')
ON CONFLICT DO NOTHING;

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
INSERT INTO usuarios (id, organizacion_id, nombre_completo, correo, nombre_usuario, hash_contrasena, rol_plantilla_id, creado_por) VALUES
  ('a0000000-0000-4000-8000-0000000000a2', 'a0000000-0000-4000-8000-000000000001',
   'Vendedora Demo', 'vendedora@demo-norte.test', 'vendedora.norte', '$argon2id$v=19$m=19456,t=2,p=1$quNgTK0PKiPhb2BlHAgkYQ$nI3tRYmp1XcZSbz3TbkuYQwSIPnGF73MvgQy07LhIIk',
   'a0000000-0000-4000-8000-0000000000c2', 'a0000000-0000-4000-8000-0000000000a1')
ON CONFLICT (id) DO UPDATE SET hash_contrasena = EXCLUDED.hash_contrasena, nombre_usuario = EXCLUDED.nombre_usuario;

-- Un usuario desactivado en Norte: sirve para probar que no puede ingresar
INSERT INTO usuarios (id, organizacion_id, nombre_completo, correo, nombre_usuario, hash_contrasena, activo, creado_por) VALUES
  ('a0000000-0000-4000-8000-0000000000a3', 'a0000000-0000-4000-8000-000000000001',
   'Usuario Inactivo Demo', 'inactivo@demo-norte.test', 'inactivo.norte', '$argon2id$v=19$m=19456,t=2,p=1$quNgTK0PKiPhb2BlHAgkYQ$nI3tRYmp1XcZSbz3TbkuYQwSIPnGF73MvgQy07LhIIk', false,
   'a0000000-0000-4000-8000-0000000000a1')
ON CONFLICT (id) DO UPDATE SET hash_contrasena = EXCLUDED.hash_contrasena, nombre_usuario = EXCLUDED.nombre_usuario;

-- Un usuario activo sin permisos, reservado para la prueba automática de bloqueo
-- por intentos fallidos (backend/test). No lo uses para ingresar a mano.
INSERT INTO usuarios (id, organizacion_id, nombre_completo, correo, nombre_usuario, hash_contrasena, creado_por) VALUES
  ('a0000000-0000-4000-8000-0000000000a4', 'a0000000-0000-4000-8000-000000000001',
   'Usuario Bloqueo Demo', 'bloqueo@demo-norte.test', 'bloqueo.norte', '$argon2id$v=19$m=19456,t=2,p=1$quNgTK0PKiPhb2BlHAgkYQ$nI3tRYmp1XcZSbz3TbkuYQwSIPnGF73MvgQy07LhIIk',
   'a0000000-0000-4000-8000-0000000000a1')
ON CONFLICT (id) DO UPDATE SET hash_contrasena = EXCLUDED.hash_contrasena, nombre_usuario = EXCLUDED.nombre_usuario;

-- Personal clínico en Norte (plantilla Clínico): puede VER pacientes, pero no crearlos ni editarlos (H3)
INSERT INTO usuarios (id, organizacion_id, nombre_completo, correo, nombre_usuario, hash_contrasena, rol_plantilla_id, creado_por) VALUES
  ('a0000000-0000-4000-8000-0000000000a5', 'a0000000-0000-4000-8000-000000000001',
   'Clínico Demo', 'clinico@demo-norte.test', 'clinico.norte', '$argon2id$v=19$m=19456,t=2,p=1$quNgTK0PKiPhb2BlHAgkYQ$nI3tRYmp1XcZSbz3TbkuYQwSIPnGF73MvgQy07LhIIk',
   'a0000000-0000-4000-8000-0000000000c3', 'a0000000-0000-4000-8000-0000000000a1')
ON CONFLICT (id) DO UPDATE SET hash_contrasena = EXCLUDED.hash_contrasena, nombre_usuario = EXCLUDED.nombre_usuario;

INSERT INTO usuario_permisos (organizacion_id, usuario_id, permiso_codigo)
SELECT organizacion_id, 'a0000000-0000-4000-8000-0000000000a2'::uuid, permiso_codigo
FROM rol_plantilla_permisos
WHERE rol_plantilla_id = 'a0000000-0000-4000-8000-0000000000c2'
ON CONFLICT DO NOTHING;

INSERT INTO usuario_permisos (organizacion_id, usuario_id, permiso_codigo)
SELECT organizacion_id, 'a0000000-0000-4000-8000-0000000000a5'::uuid, permiso_codigo
FROM rol_plantilla_permisos
WHERE rol_plantilla_id = 'a0000000-0000-4000-8000-0000000000c3'
ON CONFLICT DO NOTHING;

INSERT INTO usuario_sucursales (organizacion_id, usuario_id, sucursal_id) VALUES
  ('a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000a1', 'a0000000-0000-4000-8000-0000000000b1'),
  ('a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000a1', 'a0000000-0000-4000-8000-0000000000b2'),
  ('a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000a2', 'a0000000-0000-4000-8000-0000000000b1'),
  ('a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000a5', 'a0000000-0000-4000-8000-0000000000b1'),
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

-- H3: un paciente con tildes (búsqueda sin tildes), registrado en la campaña pasada
-- (filtro por sucursal de registro), y uno desactivado (no se borra; filtro por estado).
INSERT INTO pacientes (id, organizacion_id, tipo, nombres, apellidos, ci, fecha_nacimiento, celular, direccion, ocupacion, sucursal_registro_id, activo, creado_por) VALUES
  ('a0000000-0000-4000-8000-0000000000d5', 'a0000000-0000-4000-8000-000000000001', 'propio',
   'José Ángel', 'Vargas Tórrez', '9000005', '1968-09-09', '70000005', 'Calle Ficticia 123', 'Jubilado',
   'a0000000-0000-4000-8000-0000000000b3', true, 'a0000000-0000-4000-8000-0000000000a1'),
  ('a0000000-0000-4000-8000-0000000000d6', 'a0000000-0000-4000-8000-000000000001', 'externo',
   'Rosa', 'Inactiva', '9000006', '1999-12-31', '70000006', NULL, 'Diseñadora',
   'a0000000-0000-4000-8000-0000000000b1', false, 'a0000000-0000-4000-8000-0000000000a1')
ON CONFLICT (id) DO NOTHING;

-- =====================================================================
-- Inventario (H5). Catálogos de EJEMPLO: la lista real de NALUX está pendiente
-- (tipos de montura, si los cristales llevan stock, gafas de sol y líquidos…).
-- =====================================================================
INSERT INTO categorias (id, organizacion_id, nombre, controla_stock) VALUES
  ('a0000000-0000-4000-8000-000000000c01', 'a0000000-0000-4000-8000-000000000001', 'Monturas', true),
  ('a0000000-0000-4000-8000-000000000c02', 'a0000000-0000-4000-8000-000000000001', 'Cristales', true),
  ('a0000000-0000-4000-8000-000000000c03', 'a0000000-0000-4000-8000-000000000001', 'Accesorios', true),
  -- Por pedido (I2): sin stock.
  ('a0000000-0000-4000-8000-000000000c04', 'a0000000-0000-4000-8000-000000000001', 'Lentes de contacto', false),
  ('b0000000-0000-4000-8000-000000000c01', 'b0000000-0000-4000-8000-000000000001', 'Monturas', true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO catalogo_valores (id, organizacion_id, catalogo, nombre) VALUES
  ('a0000000-0000-4000-8000-000000000d01', 'a0000000-0000-4000-8000-000000000001', 'tipo_montura', 'Completa'),
  ('a0000000-0000-4000-8000-000000000d02', 'a0000000-0000-4000-8000-000000000001', 'tipo_montura', 'Media montura'),
  ('a0000000-0000-4000-8000-000000000d03', 'a0000000-0000-4000-8000-000000000001', 'tipo_montura', 'Flotante'),
  ('a0000000-0000-4000-8000-000000000d11', 'a0000000-0000-4000-8000-000000000001', 'material', 'Acetato'),
  ('a0000000-0000-4000-8000-000000000d12', 'a0000000-0000-4000-8000-000000000001', 'material', 'TR90'),
  ('a0000000-0000-4000-8000-000000000d13', 'a0000000-0000-4000-8000-000000000001', 'material', 'Metálico'),
  ('a0000000-0000-4000-8000-000000000d21', 'a0000000-0000-4000-8000-000000000001', 'color', 'Negro'),
  ('a0000000-0000-4000-8000-000000000d22', 'a0000000-0000-4000-8000-000000000001', 'color', 'Carey'),
  ('a0000000-0000-4000-8000-000000000d23', 'a0000000-0000-4000-8000-000000000001', 'color', 'Dorado'),
  ('a0000000-0000-4000-8000-000000000d31', 'a0000000-0000-4000-8000-000000000001', 'talla', '52'),
  ('a0000000-0000-4000-8000-000000000d32', 'a0000000-0000-4000-8000-000000000001', 'talla', '54'),
  ('a0000000-0000-4000-8000-000000000d41', 'a0000000-0000-4000-8000-000000000001', 'marca', 'Marca Demo'),
  ('b0000000-0000-4000-8000-000000000d21', 'b0000000-0000-4000-8000-000000000001', 'color', 'Negro')
ON CONFLICT (id) DO NOTHING;

INSERT INTO proveedores (id, organizacion_id, nombre, contacto, telefono) VALUES
  ('a0000000-0000-4000-8000-000000000e01', 'a0000000-0000-4000-8000-000000000001', 'Distribuidora Ficticia', 'Ventas', '2-2000099')
ON CONFLICT (id) DO NOTHING;

INSERT INTO productos (id, organizacion_id, codigo_modelo, descripcion, categoria_id, tipo_montura_id, material_id, marca_id, proveedor_id, creado_por) VALUES
  ('a0000000-0000-4000-8000-000000000f01', 'a0000000-0000-4000-8000-000000000001', 'DEMO-100', 'Montura demo clásica',
   'a0000000-0000-4000-8000-000000000c01', 'a0000000-0000-4000-8000-000000000d01', 'a0000000-0000-4000-8000-000000000d11',
   'a0000000-0000-4000-8000-000000000d41', 'a0000000-0000-4000-8000-000000000e01', 'a0000000-0000-4000-8000-0000000000a1'),
  ('a0000000-0000-4000-8000-000000000f02', 'a0000000-0000-4000-8000-000000000001', 'DEMO-200', 'Montura demo liviana',
   'a0000000-0000-4000-8000-000000000c01', 'a0000000-0000-4000-8000-000000000d03', 'a0000000-0000-4000-8000-000000000d12',
   NULL, NULL, 'a0000000-0000-4000-8000-0000000000a1'),
  ('a0000000-0000-4000-8000-000000000f03', 'a0000000-0000-4000-8000-000000000001', 'EST-01', 'Estuche demo rígido',
   'a0000000-0000-4000-8000-000000000c03', NULL, NULL, NULL, 'a0000000-0000-4000-8000-000000000e01', 'a0000000-0000-4000-8000-0000000000a1'),
  ('a0000000-0000-4000-8000-000000000f04', 'a0000000-0000-4000-8000-000000000001', 'LC-MENSUAL', 'Lente de contacto demo mensual',
   'a0000000-0000-4000-8000-000000000c04', NULL, NULL, NULL, NULL, 'a0000000-0000-4000-8000-0000000000a1'),
  ('b0000000-0000-4000-8000-000000000f01', 'b0000000-0000-4000-8000-000000000001', 'SUR-1', 'Montura demo de Sur',
   'b0000000-0000-4000-8000-000000000c01', NULL, NULL, NULL, NULL, 'b0000000-0000-4000-8000-0000000000a1')
ON CONFLICT (id) DO NOTHING;

-- Precios ficticios en bolivianos. Stock mínimo para probar el filtro "stock bajo".
INSERT INTO variantes (id, organizacion_id, producto_id, color_id, talla_id, codigo_interno, codigo_barras, precio_compra, precio_venta, stock_minimo) VALUES
  ('a0000000-0000-4000-8000-000000000101', 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000f01',
   'a0000000-0000-4000-8000-000000000d21', 'a0000000-0000-4000-8000-000000000d31', 'NT-000001', '7790000000017', 120.00, 350.00, 2),
  ('a0000000-0000-4000-8000-000000000102', 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000f01',
   'a0000000-0000-4000-8000-000000000d22', 'a0000000-0000-4000-8000-000000000d31', 'NT-000002', NULL, 120.00, 350.00, 2),
  ('a0000000-0000-4000-8000-000000000103', 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000f02',
   'a0000000-0000-4000-8000-000000000d23', 'a0000000-0000-4000-8000-000000000d32', 'NT-000003', NULL, 95.50, 290.00, NULL),
  ('a0000000-0000-4000-8000-000000000104', 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000f03',
   NULL, NULL, 'NT-000004', NULL, 8.00, 25.00, 5),
  ('a0000000-0000-4000-8000-000000000105', 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000f04',
   NULL, NULL, 'NT-000005', NULL, 60.00, 150.00, NULL),
  ('b0000000-0000-4000-8000-000000000101', 'b0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000f01',
   'b0000000-0000-4000-8000-000000000d21', NULL, 'SR-000001', NULL, 100.00, 300.00, NULL)
ON CONFLICT (id) DO NOTHING;

INSERT INTO contadores (organizacion_id, clave, valor) VALUES
  ('a0000000-0000-4000-8000-000000000001', 'codigo_interno', 5),
  ('b0000000-0000-4000-8000-000000000001', 'codigo_interno', 1)
ON CONFLICT (organizacion_id, clave) DO UPDATE SET valor = GREATEST(contadores.valor, EXCLUDED.valor);

-- Stock inicial como movimientos de entrada (el stock solo cambia con movimientos).
-- El trigger exige el contexto de la óptica; solo se insertan si todavía no existen.
SELECT set_config('app.organizacion_actual', 'a0000000-0000-4000-8000-000000000001', true);
INSERT INTO movimientos_stock (id, organizacion_id, variante_id, sucursal_id, tipo, cantidad, motivo, usuario_id)
SELECT m.id::uuid, 'a0000000-0000-4000-8000-000000000001', m.variante::uuid, m.sucursal::uuid, 'entrada', m.cantidad, 'Stock inicial (semilla)',
       'a0000000-0000-4000-8000-0000000000a1'
  FROM (VALUES
    ('a0000000-0000-4000-8000-000000000201', 'a0000000-0000-4000-8000-000000000101', 'a0000000-0000-4000-8000-0000000000b1', 5),
    ('a0000000-0000-4000-8000-000000000202', 'a0000000-0000-4000-8000-000000000102', 'a0000000-0000-4000-8000-0000000000b1', 1),
    ('a0000000-0000-4000-8000-000000000203', 'a0000000-0000-4000-8000-000000000103', 'a0000000-0000-4000-8000-0000000000b1', 3),
    ('a0000000-0000-4000-8000-000000000204', 'a0000000-0000-4000-8000-000000000101', 'a0000000-0000-4000-8000-0000000000b2', 2),
    ('a0000000-0000-4000-8000-000000000205', 'a0000000-0000-4000-8000-000000000104', 'a0000000-0000-4000-8000-0000000000b1', 10)
  ) AS m(id, variante, sucursal, cantidad)
 WHERE NOT EXISTS (SELECT 1 FROM movimientos_stock x WHERE x.id = m.id::uuid);

SELECT set_config('app.organizacion_actual', 'b0000000-0000-4000-8000-000000000001', true);
INSERT INTO movimientos_stock (id, organizacion_id, variante_id, sucursal_id, tipo, cantidad, motivo, usuario_id)
SELECT 'b0000000-0000-4000-8000-000000000201', 'b0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000101',
       'b0000000-0000-4000-8000-0000000000b1', 'entrada', 4, 'Stock inicial (semilla)', 'b0000000-0000-4000-8000-0000000000a1'
 WHERE NOT EXISTS (SELECT 1 FROM movimientos_stock x WHERE x.id = 'b0000000-0000-4000-8000-000000000201');
SELECT set_config('app.organizacion_actual', '', true);

-- =====================================================================
-- Consulta clínica (H6). Valores clínicos FICTICIOS, solo para probar pantallas.
-- Una consulta cerrada se inserta como borrador, se completan sus secciones y
-- luego se cierra (el trigger impide tocar las secciones de una consulta cerrada).
-- Cada bloque se ejecuta una sola vez (si la consulta ya existe, no hace nada).
-- La presión intraocular queda desactivada (configuración clínica por defecto).
-- =====================================================================
DO $$
DECLARE
  org constant uuid := 'a0000000-0000-4000-8000-000000000001';
  c1  constant uuid := 'a0000000-0000-4000-8000-0000000000e1';
  c2  constant uuid := 'a0000000-0000-4000-8000-0000000000e2';
BEGIN
  IF NOT EXISTS (SELECT 1 FROM consultas WHERE id = c1) THEN
    -- Consulta cerrada de Ana Prueba, con su medida.
    INSERT INTO consultas (id, organizacion_id, paciente_id, sucursal_id, profesional_id, fecha_hora, motivo, diagnostico, tratamiento, control)
    VALUES (c1, org, 'a0000000-0000-4000-8000-0000000000d1', 'a0000000-0000-4000-8000-0000000000b1', 'a0000000-0000-4000-8000-0000000000a5',
            '2026-11-20 10:00-04', 'Visión borrosa de lejos (dato ficticio)', 'Diagnóstico de ejemplo (ficticio)',
            'Uso de lentes según la refracción final (ficticio)', 'Control de ejemplo (ficticio)');
    INSERT INTO consulta_antecedentes (organizacion_id, consulta_id, oculares, sistemicos, farmacologicos, familiares)
    VALUES (org, c1, 'Ninguno (ficticio)', 'Ninguno (ficticio)', 'Ninguno (ficticio)', 'Padre usa lentes (ficticio)');
    INSERT INTO consulta_valores (organizacion_id, consulta_id, seccion, campo, ojo, valor) VALUES
      (org, c1, 'agudeza_visual', 'av', 'od', '20/40'),
      (org, c1, 'agudeza_visual', 'av', 'oi', '20/30'),
      (org, c1, 'motilidad', 'motilidad', 'od', 'Conservada (ficticio)'),
      (org, c1, 'motilidad', 'motilidad', 'oi', 'Conservada (ficticio)'),
      (org, c1, 'queratometria', 'k1', 'od', '43.25'),
      (org, c1, 'queratometria', 'eje_k1', 'od', '180');
    INSERT INTO consulta_refracciones (organizacion_id, consulta_id, tipo, esfera_od, cilindro_od, eje_od, esfera_oi, cilindro_oi, eje_oi) VALUES
      (org, c1, 'autorrefractometria', -1.50, -0.50, 175, -1.25, -0.25, 10);
    INSERT INTO consulta_refracciones (organizacion_id, consulta_id, tipo, esfera_od, cilindro_od, eje_od, esfera_oi, cilindro_oi, eje_oi, dip_od, dip_oi, dip_total, add_od, add_oi) VALUES
      (org, c1, 'final', -1.25, -0.50, 180, -1.00, -0.25, 5, 31.0, 31.5, 62.5, NULL, NULL);
    UPDATE consultas SET estado = 'cerrada', cerrada_en = '2026-11-20 10:40-04', cerrada_por = 'a0000000-0000-4000-8000-0000000000a5' WHERE id = c1;
    INSERT INTO medidas (organizacion_id, paciente_id, origen, consulta_id, fecha, esfera_od, cilindro_od, eje_od, esfera_oi, cilindro_oi, eje_oi, dip_od, dip_oi, dip_total, creado_por)
    VALUES (org, 'a0000000-0000-4000-8000-0000000000d1', 'consulta', c1, '2026-11-20 10:40-04', -1.25, -0.50, 180, -1.00, -0.25, 5, 31.0, 31.5, 62.5,
            'a0000000-0000-4000-8000-0000000000a5');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM consultas WHERE id = c2) THEN
    -- Borrador de Luis Ejemplo (lo abrió el clínico: solo él o la administradora general lo editan).
    INSERT INTO consultas (id, organizacion_id, paciente_id, sucursal_id, profesional_id, fecha_hora, motivo)
    VALUES (c2, org, 'a0000000-0000-4000-8000-0000000000d2', 'a0000000-0000-4000-8000-0000000000b1', 'a0000000-0000-4000-8000-0000000000a5',
            '2026-12-05 16:00-04', 'Dolor de cabeza al leer (dato ficticio)');
    INSERT INTO consulta_antecedentes (organizacion_id, consulta_id) VALUES (org, c2);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM consultas WHERE id = 'b0000000-0000-4000-8000-0000000000e1') THEN
    -- Sur: una consulta cerrada, para las pruebas de aislamiento.
    INSERT INTO consultas (id, organizacion_id, paciente_id, sucursal_id, profesional_id, fecha_hora, motivo)
    VALUES ('b0000000-0000-4000-8000-0000000000e1', 'b0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-0000000000d1',
            'b0000000-0000-4000-8000-0000000000b1', 'b0000000-0000-4000-8000-0000000000a1', '2026-11-25 09:00-04', 'Consulta de Sur (dato ficticio)');
    INSERT INTO consulta_refracciones (organizacion_id, consulta_id, tipo, esfera_od, esfera_oi)
    VALUES ('b0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-0000000000e1', 'final', 0.50, 0.75);
    UPDATE consultas SET estado = 'cerrada', cerrada_en = '2026-11-25 09:30-04', cerrada_por = 'b0000000-0000-4000-8000-0000000000a1'
     WHERE id = 'b0000000-0000-4000-8000-0000000000e1';
    INSERT INTO medidas (organizacion_id, paciente_id, origen, consulta_id, fecha, esfera_od, esfera_oi, creado_por)
    VALUES ('b0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-0000000000d1', 'consulta', 'b0000000-0000-4000-8000-0000000000e1',
            '2026-11-25 09:30-04', 0.50, 0.75, 'b0000000-0000-4000-8000-0000000000a1');
  END IF;
END
$$;

-- =====================================================================
-- Cotizador (H7). Materiales, clasificaciones, rangos y precios FICTICIOS:
-- la tabla real de precios está pendiente de NALUX. Sirven solo para probar.
-- Rangos cerrados [desde, hasta] en pasos de 0.25, sin solaparse.
-- La regla del total queda SIN activar (configuración por defecto).
-- =====================================================================
INSERT INTO clasificaciones_cristal (id, organizacion_id, tipo, nombre) VALUES
  ('a0000000-0000-4000-8000-000000000321', 'a0000000-0000-4000-8000-000000000001', 'tipo_lente', 'Monofocal (ejemplo)'),
  ('a0000000-0000-4000-8000-000000000322', 'a0000000-0000-4000-8000-000000000001', 'tipo_lente', 'Bifocal (ejemplo)'),
  ('a0000000-0000-4000-8000-000000000323', 'a0000000-0000-4000-8000-000000000001', 'tratamiento', 'Antirreflejo (ejemplo)'),
  ('a0000000-0000-4000-8000-000000000324', 'a0000000-0000-4000-8000-000000000001', 'tratamiento', 'Fotocromático (ejemplo)')
ON CONFLICT (id) DO NOTHING;

INSERT INTO materiales_cristal (id, organizacion_id, codigo, nombre, tipo_lente_id, tratamiento_id, creado_por) VALUES
  ('a0000000-0000-4000-8000-000000000301', 'a0000000-0000-4000-8000-000000000001', '101', 'Material Demo Blanco',
   'a0000000-0000-4000-8000-000000000321', NULL, 'a0000000-0000-4000-8000-0000000000a1'),
  ('a0000000-0000-4000-8000-000000000302', 'a0000000-0000-4000-8000-000000000001', '102', 'Material Demo Antirreflejo',
   'a0000000-0000-4000-8000-000000000321', 'a0000000-0000-4000-8000-000000000323', 'a0000000-0000-4000-8000-0000000000a1'),
  ('a0000000-0000-4000-8000-000000000303', 'a0000000-0000-4000-8000-000000000001', '205', 'Material Demo Sin Tarifas',
   'a0000000-0000-4000-8000-000000000322', 'a0000000-0000-4000-8000-000000000324', 'a0000000-0000-4000-8000-0000000000a1'),
  ('b0000000-0000-4000-8000-000000000301', 'b0000000-0000-4000-8000-000000000001', '101', 'Material Demo Sur',
   NULL, NULL, 'b0000000-0000-4000-8000-0000000000a1')
ON CONFLICT (id) DO NOTHING;

INSERT INTO tarifas_cristal (id, organizacion_id, material_id, esfera_desde, esfera_hasta, cilindro_desde, cilindro_hasta, precio, vigente_desde) VALUES
  ('a0000000-0000-4000-8000-000000000311', 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000301', -2.00, 2.00, -2.00, 0.00, 100.00, '2026-01-01'),
  ('a0000000-0000-4000-8000-000000000312', 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000301', 2.25, 4.00, -2.00, 0.00, 150.00, '2026-01-01'),
  ('a0000000-0000-4000-8000-000000000313', 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000301', -4.00, -2.25, -2.00, 0.00, 150.00, '2026-01-01'),
  ('a0000000-0000-4000-8000-000000000314', 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000302', -2.00, 2.00, -2.00, 0.00, 220.00, '2026-01-01'),
  ('b0000000-0000-4000-8000-000000000311', 'b0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000301', -2.00, 2.00, -2.00, 0.00, 90.00, '2026-01-01')
ON CONFLICT (id) DO NOTHING;

-- Receta externa de María Demo (paciente externa de Norte): su última medida.
INSERT INTO medidas (id, organizacion_id, paciente_id, origen, fecha, fecha_receta, emitida_por, esfera_od, cilindro_od, eje_od, esfera_oi, cilindro_oi, eje_oi, dip_total, creado_por)
VALUES ('a0000000-0000-4000-8000-000000000331', 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000d3', 'receta_externa',
        '2026-11-28 11:00-04', '2026-11-27', 'Consultorio de ejemplo (ficticio)', 1.50, -0.75, 90, 1.25, NULL, NULL, 61.0,
        'a0000000-0000-4000-8000-0000000000a1')
ON CONFLICT (id) DO NOTHING;

-- =====================================================================
-- Ventas (H8). Medios de pago de EJEMPLO: la lista real está pendiente de NALUX
-- (se edita en Administración → Medios de pago). Una venta de ejemplo de Norte
-- solo con cristales (no mueve stock) y un anticipo, para ver el listado y el saldo.
-- =====================================================================
INSERT INTO medios_pago (id, organizacion_id, nombre) VALUES
  ('a0000000-0000-4000-8000-000000000401', 'a0000000-0000-4000-8000-000000000001', 'Efectivo (ejemplo)'),
  ('a0000000-0000-4000-8000-000000000402', 'a0000000-0000-4000-8000-000000000001', 'QR (ejemplo)'),
  ('a0000000-0000-4000-8000-000000000403', 'a0000000-0000-4000-8000-000000000001', 'Tarjeta (ejemplo)'),
  ('b0000000-0000-4000-8000-000000000401', 'b0000000-0000-4000-8000-000000000001', 'Efectivo (ejemplo)')
ON CONFLICT (id) DO NOTHING;

DO $$
DECLARE
  org   constant uuid := 'a0000000-0000-4000-8000-000000000001';
  venta constant uuid := 'a0000000-0000-4000-8000-000000000411';
BEGIN
  IF NOT EXISTS (SELECT 1 FROM ventas WHERE id = venta) THEN
    PERFORM set_config('app.organizacion_actual', org::text, true);
    INSERT INTO contadores (organizacion_id, clave, valor) VALUES (org, 'nro_venta', 1)
    ON CONFLICT (organizacion_id, clave) DO UPDATE SET valor = GREATEST(contadores.valor, EXCLUDED.valor);
    INSERT INTO ventas (id, organizacion_id, numero, sucursal_id, paciente_id, vendedor_id, total, creado_en)
    VALUES (venta, org, '000001', 'a0000000-0000-4000-8000-0000000000b1', 'a0000000-0000-4000-8000-0000000000d1',
            'a0000000-0000-4000-8000-0000000000a2', 200.00, '2026-12-01 10:30-04');
    INSERT INTO venta_lineas (organizacion_id, venta_id, orden, tipo, material_id, tarifa_id, ojo, esfera, cilindro, eje, descripcion, cantidad, precio_unitario) VALUES
      (org, venta, 1, 'cristal', 'a0000000-0000-4000-8000-000000000301', 'a0000000-0000-4000-8000-000000000311', 'OD', -1.00, -0.50, 180,
       'Cristal 101 · Material Demo Blanco · OD', 1, 100.00),
      (org, venta, 2, 'cristal', 'a0000000-0000-4000-8000-000000000301', 'a0000000-0000-4000-8000-000000000311', 'OI', -1.25, NULL, NULL,
       'Cristal 101 · Material Demo Blanco · OI', 1, 100.00);
    INSERT INTO pagos (organizacion_id, venta_id, sucursal_id, usuario_id, medio_pago_id, monto, creado_en)
    VALUES (org, venta, 'a0000000-0000-4000-8000-0000000000b1', 'a0000000-0000-4000-8000-0000000000a2',
            'a0000000-0000-4000-8000-000000000401', 100.00, '2026-12-01 10:31-04');
    PERFORM set_config('app.organizacion_actual', '', true);
  END IF;
END
$$;

-- =====================================================================
-- Órdenes de trabajo (H8). Etapas de EJEMPLO: las reales están pendientes de
-- NALUX (se editan en Administración → Etapas de orden). La venta de ejemplo de
-- Norte tiene su orden en la primera etapa.
-- =====================================================================
INSERT INTO etapas_orden (id, organizacion_id, nombre, posicion, cierra_orden) VALUES
  ('a0000000-0000-4000-8000-000000000421', 'a0000000-0000-4000-8000-000000000001', 'Encargado (ejemplo)', 1, false),
  ('a0000000-0000-4000-8000-000000000422', 'a0000000-0000-4000-8000-000000000001', 'En laboratorio (ejemplo)', 2, false),
  ('a0000000-0000-4000-8000-000000000423', 'a0000000-0000-4000-8000-000000000001', 'Listo para entregar (ejemplo)', 3, false),
  ('a0000000-0000-4000-8000-000000000424', 'a0000000-0000-4000-8000-000000000001', 'Entregado (ejemplo)', 4, true),
  ('b0000000-0000-4000-8000-000000000421', 'b0000000-0000-4000-8000-000000000001', 'Recibido (ejemplo)', 1, false),
  ('b0000000-0000-4000-8000-000000000422', 'b0000000-0000-4000-8000-000000000001', 'Entregado (ejemplo)', 2, true)
ON CONFLICT (id) DO NOTHING;

DO $$
DECLARE
  org   constant uuid := 'a0000000-0000-4000-8000-000000000001';
  orden constant uuid := 'a0000000-0000-4000-8000-000000000431';
BEGIN
  IF NOT EXISTS (SELECT 1 FROM ordenes_trabajo WHERE id = orden) THEN
    PERFORM set_config('app.organizacion_actual', org::text, true);
    INSERT INTO contadores (organizacion_id, clave, valor) VALUES (org, 'nro_orden', 1)
    ON CONFLICT (organizacion_id, clave) DO UPDATE SET valor = GREATEST(contadores.valor, EXCLUDED.valor);
    INSERT INTO ordenes_trabajo (id, organizacion_id, numero, venta_id, sucursal_id, paciente_id,
                                 esfera_od, cilindro_od, eje_od, esfera_oi, dip_total,
                                 laboratorio, montura, indicaciones, fecha_prometida, creado_por, creado_en)
    VALUES (orden, org, '000001', 'a0000000-0000-4000-8000-000000000411', 'a0000000-0000-4000-8000-0000000000b1',
            'a0000000-0000-4000-8000-0000000000d1', -1.00, -0.50, 180, -1.25, 62.0,
            'Laboratorio de ejemplo (ficticio)', 'Montura propia del cliente', 'Indicaciones de ejemplo', '2026-12-10',
            'a0000000-0000-4000-8000-0000000000a2', '2026-12-01 10:30-04');
    INSERT INTO orden_etapas_historial (organizacion_id, orden_id, etapa_id, usuario_id, nota, creado_en)
    VALUES (org, orden, 'a0000000-0000-4000-8000-000000000421', 'a0000000-0000-4000-8000-0000000000a2', 'Orden creada', '2026-12-01 10:30-04');
    PERFORM set_config('app.organizacion_actual', '', true);
  END IF;
END
$$;

-- =====================================================================
-- Caja (H9). Tipos de egreso de EJEMPLO: la lista real está pendiente de NALUX.
-- El ingreso del anticipo de la venta 000001 lo crea el trigger de pagos (V011).
-- =====================================================================
INSERT INTO tipos_egreso (id, organizacion_id, nombre) VALUES
  ('a0000000-0000-4000-8000-000000000441', 'a0000000-0000-4000-8000-000000000001', 'Gastos menores (ejemplo)'),
  ('a0000000-0000-4000-8000-000000000442', 'a0000000-0000-4000-8000-000000000001', 'Compra de insumos (ejemplo)'),
  ('b0000000-0000-4000-8000-000000000441', 'b0000000-0000-4000-8000-000000000001', 'Gastos menores (ejemplo)')
ON CONFLICT (id) DO NOTHING;

-- Un egreso manual de Norte (Central, administradora, efectivo).
INSERT INTO movimientos_caja (id, organizacion_id, sucursal_id, usuario_id, tipo, origen, monto, medio_pago_id,
                              tipo_egreso_id, descripcion, comprobante_numero, creado_en)
VALUES ('a0000000-0000-4000-8000-000000000451', 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000b1',
        'a0000000-0000-4000-8000-0000000000a1', 'egreso', 'egreso_manual', 20.00, 'a0000000-0000-4000-8000-000000000401',
        'a0000000-0000-4000-8000-000000000441', 'Artículos de limpieza (ejemplo)', 'REC-001', '2026-12-01 12:00-04')
ON CONFLICT (id) DO NOTHING;

-- =====================================================================
-- Reportes (H10, E2): categoría que cuenta como "monturas vendidas" en Norte (de ejemplo;
-- por defecto no hay ninguna y la tarjeta no aparece). Sur queda sin configurar.
-- =====================================================================
UPDATE organizaciones
   SET configuracion = configuracion || '{"reportes": {"categoria_monturas_id": "a0000000-0000-4000-8000-000000000c01"}}'::jsonb
 WHERE id = 'a0000000-0000-4000-8000-000000000001';

-- =====================================================================
-- Web (H12): Norte publica dos monturas (una con precio) y deja el estuche sin publicar;
-- Sur publica su montura. Contenido y promociones FICTICIOS, para las pruebas.
-- =====================================================================
UPDATE productos SET publicado_web = true, nombre_web = 'Clásica Norte (ejemplo)', mostrar_precio_web = true,
       descripcion_web = 'Montura de ejemplo para las pruebas de la web.'
 WHERE id = 'a0000000-0000-4000-8000-000000000f01';
UPDATE productos SET publicado_web = true WHERE id = 'a0000000-0000-4000-8000-000000000f02';
UPDATE productos SET publicado_web = true, nombre_web = 'Montura Sur (ejemplo)' WHERE id = 'b0000000-0000-4000-8000-000000000f01';

INSERT INTO web_contenido (organizacion_id, contenido) VALUES
  ('a0000000-0000-4000-8000-000000000001',
   '{"heroe": {"antetitulo": "Óptica Demo Norte", "titulo": "Web de ejemplo Norte", "subtitulo": "Texto ficticio de las pruebas.", "imagenId": null},
     "contacto": {"whatsapp": "59170000100", "mensajeWhatsapp": null, "telefono": "2-2000001", "correo": "contacto@demo-norte.test",
                  "direccion": "Av. Ficticia 100, La Paz", "referencia": null},
     "horarios": [{"dias": "Lunes a viernes", "horas": "9:00 a 19:00 (ejemplo)"}]}'),
  ('b0000000-0000-4000-8000-000000000001',
   '{"heroe": {"antetitulo": "Óptica Demo Sur", "titulo": "Web de ejemplo Sur", "subtitulo": null, "imagenId": null}}')
ON CONFLICT (organizacion_id) DO NOTHING;

INSERT INTO promociones (id, organizacion_id, titulo, descripcion, vigente_desde, vigente_hasta) VALUES
  ('a0000000-0000-4000-8000-000000000461', 'a0000000-0000-4000-8000-000000000001', 'Promoción vigente Norte (ejemplo)',
   'Promoción ficticia de las pruebas.', CURRENT_DATE - 1, CURRENT_DATE + 30),
  ('a0000000-0000-4000-8000-000000000462', 'a0000000-0000-4000-8000-000000000001', 'Promoción terminada Norte (ejemplo)',
   NULL, DATE '2026-01-01', DATE '2026-01-31'),
  ('b0000000-0000-4000-8000-000000000461', 'b0000000-0000-4000-8000-000000000001', 'Promoción Sur (ejemplo)',
   NULL, CURRENT_DATE - 1, CURRENT_DATE + 30)
ON CONFLICT (id) DO NOTHING;
