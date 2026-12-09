-- =====================================================================
-- Datos de la DEMOSTRACIÓN para la dueña (FICTICIOS; ningún dato es de NALUX).
--
-- Una óptica aparte, "Óptica Demo", con historia de ~8 semanas hasta hoy para que el inicio,
-- la caja y los reportes muestren cifras. No toca Óptica Demo Norte ni Sur (las de las pruebas).
--   pnpm db:semilla-demo      (solo en bases que terminan en _dev; ver scripts/db.mjs)
-- Se carga una sola vez: si "Óptica Demo" ya existe, no hace nada.
--   pnpm db:semilla-demo -- --rehacer   borra SOLO "Óptica Demo" (con el usuario dueño) y la vuelve a cargar:
--   sirve para dejarla limpia antes de cada demostración (lo que se registró en vivo desaparece).
-- Las fechas son relativas al día en que se carga (hoy en La Paz).
--
-- Usuarios (contraseña de desarrollo de todos: Demo-2026!):
--   admin.demo         administradora general
--   optometrista.demo  plantilla Optometrista (pacientes, historia clínica, cotizador)
--   vendedora.demo     plantilla Vendedora (pacientes, cotizador, ventas, su caja)
--   encargada.demo     plantilla Encargada de sucursal (ventas, anular, caja de sucursal, egresos, reportes)
--
-- Precios, materiales, rangos, etapas, medios de pago y tipos de egreso son de EJEMPLO:
-- los reales están pendientes de la dueña (docs/guion-demo.md).
-- =====================================================================
DO $demo$
DECLARE
  org      constant uuid := 'c0000000-0000-4000-8000-000000000001';
  clave    constant text := '$argon2id$v=19$m=19456,t=2,p=1$quNgTK0PKiPhb2BlHAgkYQ$nI3tRYmp1XcZSbz3TbkuYQwSIPnGF73MvgQy07LhIIk';
  u_admin  constant uuid := 'c0000000-0000-4000-8000-0000000000a1';
  u_opto   constant uuid := 'c0000000-0000-4000-8000-0000000000a2';
  u_vend   constant uuid := 'c0000000-0000-4000-8000-0000000000a3';
  u_enc    constant uuid := 'c0000000-0000-4000-8000-0000000000a4';
  s_centro constant uuid := 'c0000000-0000-4000-8000-0000000000b1';
  s_plaza  constant uuid := 'c0000000-0000-4000-8000-0000000000b2';
  s_camp   constant uuid := 'c0000000-0000-4000-8000-0000000000b3';
  r_opto   constant uuid := 'c0000000-0000-4000-8000-0000000000c1';
  r_vend   constant uuid := 'c0000000-0000-4000-8000-0000000000c2';
  r_enc    constant uuid := 'c0000000-0000-4000-8000-0000000000c3';
  cat_mont constant uuid := 'c0000000-0000-4000-8000-000000000c01';
  hoy      constant date := (now() AT TIME ZONE 'America/La_Paz')::date;

  pacientes_ids uuid[] := '{}';
  variantes_ids uuid[] := '{}';
  materiales_ids uuid[] := '{}';
  medios_ids uuid[] := '{}';
  etapas_ids uuid[] := '{}';
  tipos_egreso_ids uuid[] := '{}';
  r record;
  m record;
  t_od record;
  t_oi record;
  v_id uuid;
  o_id uuid;
  c_id uuid;
  med_id uuid;
  momento timestamptz;
  n_venta integer := 0;
  n_orden integer := 0;
  numero text;
  total numeric(12,2);
  precio_var numeric(12,2);
  desc_var text;
  anticipo numeric(12,2);
  lineas integer;
  e integer;
  tabla text;
BEGIN
  IF EXISTS (SELECT 1 FROM organizaciones WHERE id = org) AND current_setting('nalux.rehacer_demo', true) = 'si' THEN
    -- Orden que respeta las claves foráneas. Solo filas de esta óptica.
    UPDATE usuarios SET rol_plantilla_id = NULL WHERE organizacion_id = org;
    FOREACH tabla IN ARRAY ARRAY['auditoria', 'sesiones', 'promociones', 'web_imagenes', 'web_contenido', 'orden_etapas_historial', 'ordenes_trabajo', 'movimientos_caja', 'pagos',
                                 'venta_lineas', 'movimientos_stock', 'stock', 'ventas', 'consulta_adjuntos', 'consulta_notas',
                                 'consulta_valores', 'consulta_refracciones', 'consulta_antecedentes', 'medidas', 'consultas',
                                 'tarifas_cristal', 'materiales_cristal', 'clasificaciones_cristal', 'variantes', 'productos',
                                 'catalogo_valores', 'categorias', 'proveedores', 'medios_pago', 'etapas_orden', 'tipos_egreso',
                                 'contadores', 'pacientes', 'usuario_permisos', 'usuario_sucursales', 'rol_plantilla_permisos',
                                 'sucursales', 'roles_plantilla', 'usuarios']
    LOOP
      EXECUTE format('DELETE FROM %I WHERE organizacion_id = $1', tabla) USING org;
    END LOOP;
    DELETE FROM organizaciones WHERE id = org;
    RAISE NOTICE 'Óptica Demo borrada; se vuelve a cargar.';
  END IF;
  IF EXISTS (SELECT 1 FROM organizaciones WHERE id = org) THEN
    RAISE NOTICE 'Óptica Demo ya existe: no se cambia nada.';
    RETURN;
  END IF;
  PERFORM set_config('app.organizacion_actual', org::text, true);

  -- Óptica, usuarios, sucursales y campaña ----------------------------------
  INSERT INTO organizaciones (id, nombre, slug, configuracion) VALUES
    (org, 'Óptica Demo', 'optica-demo',
     '{"sufijo_usuarios": "demo", "prefijo_codigos": "OD-",
       "contacto": {"telefono": "2-2000003", "whatsapp": "+591 70000300", "correo": "contacto@optica-demo.test",
                    "direccion": "Av. Demostración 300, La Paz", "sitio_web": null},
       "reportes": {"categoria_monturas_id": "c0000000-0000-4000-8000-000000000c01"}}');

  INSERT INTO usuarios (id, organizacion_id, nombre_completo, correo, nombre_usuario, hash_contrasena, es_administrador_general, creado_en) VALUES
    (u_admin, org, 'Lucía Administradora (demo)', 'admin@optica-demo.test', 'admin.demo', clave, true, now() - interval '70 days');

  INSERT INTO sucursales (id, organizacion_id, nombre, tipo, fecha_inicio, fecha_fin, creado_por) VALUES
    (s_centro, org, 'Sucursal Centro', 'sucursal', NULL, NULL, u_admin),
    (s_plaza,  org, 'Sucursal Plaza',  'sucursal', NULL, NULL, u_admin),
    (s_camp,   org, 'Campaña Colegio Demo', 'campana', hoy - 5, hoy + 20, u_admin);

  INSERT INTO roles_plantilla (id, organizacion_id, nombre, descripcion, creado_por) VALUES
    (r_opto, org, 'Optometrista', 'Pacientes, historia clínica y cotizador (ejemplo)', u_admin),
    (r_vend, org, 'Vendedora', 'Pacientes, cotizador, ventas y su propia caja (ejemplo)', u_admin),
    (r_enc,  org, 'Encargada de sucursal', 'Ventas, anulaciones, caja de la sucursal, egresos y reportes (ejemplo)', u_admin);

  INSERT INTO rol_plantilla_permisos (organizacion_id, rol_plantilla_id, permiso_codigo)
  SELECT org, x.rol, unnest(x.codigos)
    FROM (VALUES
      (r_opto, ARRAY['pacientes.ver','pacientes.crear','pacientes.editar','clinica.ver','clinica.registrar','cotizador.usar']),
      (r_vend, ARRAY['pacientes.ver','pacientes.crear','pacientes.editar','cotizador.usar','inventario.ver',
                     'ventas.ver','ventas.registrar','caja.ver_propia']),
      (r_enc,  ARRAY['pacientes.ver','pacientes.crear','pacientes.editar','cotizador.usar','inventario.ver','inventario.editar',
                     'ventas.ver','ventas.registrar','ventas.anular','caja.ver_propia','caja.ver_sucursal',
                     'caja.registrar_egreso','reportes.ver'])
    ) AS x(rol, codigos);

  INSERT INTO usuarios (id, organizacion_id, nombre_completo, correo, nombre_usuario, hash_contrasena, rol_plantilla_id, creado_por, creado_en) VALUES
    (u_opto, org, 'Daniel Optometrista (demo)', 'optometrista@optica-demo.test', 'optometrista.demo', clave, r_opto, u_admin, now() - interval '69 days'),
    (u_vend, org, 'Carla Vendedora (demo)',     'vendedora@optica-demo.test',    'vendedora.demo',    clave, r_vend, u_admin, now() - interval '69 days'),
    (u_enc,  org, 'Paola Encargada (demo)',     'encargada@optica-demo.test',    'encargada.demo',    clave, r_enc,  u_admin, now() - interval '69 days');

  INSERT INTO usuario_permisos (organizacion_id, usuario_id, permiso_codigo)
  SELECT org, x.usuario, p.permiso_codigo
    FROM (VALUES (u_opto, r_opto), (u_vend, r_vend), (u_enc, r_enc)) AS x(usuario, rol)
    JOIN rol_plantilla_permisos p ON p.organizacion_id = org AND p.rol_plantilla_id = x.rol;

  INSERT INTO usuario_sucursales (organizacion_id, usuario_id, sucursal_id) VALUES
    (org, u_admin, s_centro), (org, u_admin, s_plaza), (org, u_admin, s_camp),
    (org, u_opto, s_centro), (org, u_opto, s_plaza), (org, u_opto, s_camp),
    (org, u_vend, s_centro), (org, u_vend, s_camp),
    (org, u_enc, s_plaza), (org, u_enc, s_centro);

  INSERT INTO auditoria (organizacion_id, usuario_id, accion, entidad, entidad_id, detalle, creado_en)
  SELECT org, u_admin, 'crear', 'usuario', x.id, jsonb_build_object('nombre_usuario', x.nu), now() - interval '69 days'
    FROM (VALUES (u_opto, 'optometrista.demo'), (u_vend, 'vendedora.demo'), (u_enc, 'encargada.demo')) AS x(id, nu);

  -- Inventario de ejemplo ----------------------------------------------------
  INSERT INTO categorias (id, organizacion_id, nombre, controla_stock) VALUES
    (cat_mont, org, 'Monturas', true),
    ('c0000000-0000-4000-8000-000000000c02', org, 'Gafas de sol', true),
    ('c0000000-0000-4000-8000-000000000c03', org, 'Accesorios', true),
    ('c0000000-0000-4000-8000-000000000c04', org, 'Lentes de contacto', false);

  INSERT INTO catalogo_valores (id, organizacion_id, catalogo, nombre) VALUES
    ('c0000000-0000-4000-8000-000000000d01', org, 'tipo_montura', 'Completa'),
    ('c0000000-0000-4000-8000-000000000d02', org, 'tipo_montura', 'Media montura'),
    ('c0000000-0000-4000-8000-000000000d03', org, 'tipo_montura', 'Flotante'),
    ('c0000000-0000-4000-8000-000000000d11', org, 'material', 'Acetato'),
    ('c0000000-0000-4000-8000-000000000d12', org, 'material', 'TR90'),
    ('c0000000-0000-4000-8000-000000000d13', org, 'material', 'Metal'),
    ('c0000000-0000-4000-8000-000000000d21', org, 'color', 'Negro'),
    ('c0000000-0000-4000-8000-000000000d22', org, 'color', 'Carey'),
    ('c0000000-0000-4000-8000-000000000d23', org, 'color', 'Dorado'),
    ('c0000000-0000-4000-8000-000000000d24', org, 'color', 'Plateado'),
    ('c0000000-0000-4000-8000-000000000d25', org, 'color', 'Azul'),
    ('c0000000-0000-4000-8000-000000000d31', org, 'talla', '48'),
    ('c0000000-0000-4000-8000-000000000d32', org, 'talla', '52'),
    ('c0000000-0000-4000-8000-000000000d33', org, 'talla', '54'),
    ('c0000000-0000-4000-8000-000000000d41', org, 'marca', 'Marca Demo'),
    ('c0000000-0000-4000-8000-000000000d42', org, 'marca', 'Visión Demo');

  INSERT INTO proveedores (id, organizacion_id, nombre, contacto, telefono) VALUES
    ('c0000000-0000-4000-8000-000000000e01', org, 'Distribuidora Demo', 'Ventas', '2-2000399');

  INSERT INTO productos (id, organizacion_id, codigo_modelo, descripcion, categoria_id, tipo_montura_id, material_id, marca_id, proveedor_id, creado_por) VALUES
    ('c0000000-0000-4000-8000-000000000f01', org, 'MD-101', 'Montura clásica', cat_mont,
     'c0000000-0000-4000-8000-000000000d01', 'c0000000-0000-4000-8000-000000000d11', 'c0000000-0000-4000-8000-000000000d41', 'c0000000-0000-4000-8000-000000000e01', u_admin),
    ('c0000000-0000-4000-8000-000000000f02', org, 'MD-202', 'Montura liviana', cat_mont,
     'c0000000-0000-4000-8000-000000000d03', 'c0000000-0000-4000-8000-000000000d12', 'c0000000-0000-4000-8000-000000000d42', 'c0000000-0000-4000-8000-000000000e01', u_admin),
    ('c0000000-0000-4000-8000-000000000f03', org, 'MD-303', 'Montura metálica', cat_mont,
     'c0000000-0000-4000-8000-000000000d02', 'c0000000-0000-4000-8000-000000000d13', 'c0000000-0000-4000-8000-000000000d41', 'c0000000-0000-4000-8000-000000000e01', u_admin),
    ('c0000000-0000-4000-8000-000000000f04', org, 'MD-404', 'Montura infantil', cat_mont,
     'c0000000-0000-4000-8000-000000000d01', 'c0000000-0000-4000-8000-000000000d12', 'c0000000-0000-4000-8000-000000000d42', NULL, u_admin),
    ('c0000000-0000-4000-8000-000000000f05', org, 'GS-01', 'Gafas de sol polarizadas', 'c0000000-0000-4000-8000-000000000c02',
     NULL, NULL, 'c0000000-0000-4000-8000-000000000d42', 'c0000000-0000-4000-8000-000000000e01', u_admin),
    ('c0000000-0000-4000-8000-000000000f06', org, 'AC-01', 'Estuche rígido', 'c0000000-0000-4000-8000-000000000c03',
     NULL, NULL, NULL, 'c0000000-0000-4000-8000-000000000e01', u_admin),
    ('c0000000-0000-4000-8000-000000000f07', org, 'AC-02', 'Paño de microfibra', 'c0000000-0000-4000-8000-000000000c03',
     NULL, NULL, NULL, NULL, u_admin),
    ('c0000000-0000-4000-8000-000000000f08', org, 'LC-01', 'Lente de contacto mensual', 'c0000000-0000-4000-8000-000000000c04',
     NULL, NULL, NULL, NULL, u_admin);

  -- Variantes: precios FICTICIOS en bolivianos. Orden del arreglo variantes_ids = orden de esta lista.
  FOR r IN
    SELECT * FROM (VALUES
      (1,  'f01', 'd21', 'd32', 120.00, 350.00, 2),
      (2,  'f01', 'd22', 'd32', 120.00, 350.00, 2),
      (3,  'f02', 'd25', 'd32',  95.00, 290.00, 2),
      (4,  'f02', 'd21', 'd32',  95.00, 290.00, 2),
      (5,  'f03', 'd23', 'd33', 150.00, 420.00, 1),
      (6,  'f03', 'd24', 'd33', 150.00, 420.00, 1),
      (7,  'f04', 'd25', 'd31',  70.00, 220.00, 2),
      (8,  'f05', 'd21', NULL,  160.00, 480.00, 1),
      (9,  'f06', NULL,  NULL,    8.00,  25.00, 5),
      (10, 'f07', NULL,  NULL,    3.00,  10.00, 10),
      (11, 'f08', NULL,  NULL,   60.00, 150.00, NULL)
    ) AS x(n, prod, color, talla, compra, venta, minimo)
  LOOP
    v_id := ('c0000000-0000-4000-8000-0000000001' || lpad(r.n::text, 2, '0'))::uuid;
    INSERT INTO variantes (id, organizacion_id, producto_id, color_id, talla_id, codigo_interno, precio_compra, precio_venta, stock_minimo)
    VALUES (v_id, org, ('c0000000-0000-4000-8000-000000000' || r.prod)::uuid,
            CASE WHEN r.color IS NULL THEN NULL ELSE ('c0000000-0000-4000-8000-000000000' || r.color)::uuid END,
            CASE WHEN r.talla IS NULL THEN NULL ELSE ('c0000000-0000-4000-8000-000000000' || r.talla)::uuid END,
            'OD-' || lpad(r.n::text, 6, '0'), r.compra, r.venta, r.minimo);
    variantes_ids := variantes_ids || v_id;
  END LOOP;
  INSERT INTO contadores (organizacion_id, clave, valor) VALUES (org, 'codigo_interno', 11);

  -- Stock inicial (el stock solo cambia con movimientos). Por pedido (11) no lleva stock.
  FOR r IN
    SELECT * FROM (VALUES (1, 6, 3), (2, 4, 2), (3, 6, 4), (4, 5, 3), (5, 3, 2), (6, 2, 2),
                          (7, 4, 2), (8, 4, 3), (9, 20, 10), (10, 40, 20)) AS x(n, centro, plaza)
  LOOP
    INSERT INTO movimientos_stock (organizacion_id, variante_id, sucursal_id, tipo, cantidad, motivo, usuario_id, creado_en) VALUES
      (org, variantes_ids[r.n], s_centro, 'entrada', r.centro, 'Stock inicial (demo)', u_admin, now() - interval '65 days'),
      (org, variantes_ids[r.n], s_plaza,  'entrada', r.plaza,  'Stock inicial (demo)', u_admin, now() - interval '65 days');
  END LOOP;
  -- Un traspaso de Centro a Plaza.
  v_id := gen_random_uuid();
  INSERT INTO movimientos_stock (organizacion_id, variante_id, sucursal_id, tipo, cantidad, motivo, traspaso_id, usuario_id, creado_en) VALUES
    (org, variantes_ids[1], s_centro, 'traspaso_salida', -1, 'Reposición de Plaza (demo)', v_id, u_enc, now() - interval '30 days'),
    (org, variantes_ids[1], s_plaza,  'traspaso_entrada', 1, 'Reposición de Plaza (demo)', v_id, u_enc, now() - interval '30 days');

  -- Cotizador de ejemplo ----------------------------------------------------
  INSERT INTO clasificaciones_cristal (id, organizacion_id, tipo, nombre) VALUES
    ('c0000000-0000-4000-8000-000000000321', org, 'tipo_lente', 'Monofocal (ejemplo)'),
    ('c0000000-0000-4000-8000-000000000322', org, 'tipo_lente', 'Bifocal (ejemplo)'),
    ('c0000000-0000-4000-8000-000000000323', org, 'tipo_lente', 'Progresivo (ejemplo)'),
    ('c0000000-0000-4000-8000-000000000324', org, 'tratamiento', 'Antirreflejo (ejemplo)'),
    ('c0000000-0000-4000-8000-000000000325', org, 'tratamiento', 'Fotocromático (ejemplo)'),
    ('c0000000-0000-4000-8000-000000000326', org, 'tratamiento', 'Filtro de luz azul (ejemplo)');

  -- Materiales con cuatro rangos que no se solapan; precio por ojo = base × factor del rango.
  FOR r IN
    SELECT * FROM (VALUES
      (1, '101', 'Orgánico blanco (ejemplo)',            '321', NULL,  80.00),
      (2, '102', 'Orgánico antirreflejo (ejemplo)',      '321', '324', 150.00),
      (3, '103', 'Policarbonato luz azul (ejemplo)',     '321', '326', 190.00),
      (4, '201', 'Bifocal antirreflejo (ejemplo)',       '322', '324', 260.00),
      (5, '301', 'Progresivo fotocromático (ejemplo)',   '323', '325', 520.00)
    ) AS x(n, codigo, nombre, tipo, trat, base)
  LOOP
    v_id := ('c0000000-0000-4000-8000-00000000030' || r.n)::uuid;
    INSERT INTO materiales_cristal (id, organizacion_id, codigo, nombre, tipo_lente_id, tratamiento_id, creado_por)
    VALUES (v_id, org, r.codigo, r.nombre, ('c0000000-0000-4000-8000-000000000' || r.tipo)::uuid,
            CASE WHEN r.trat IS NULL THEN NULL ELSE ('c0000000-0000-4000-8000-000000000' || r.trat)::uuid END, u_admin);
    materiales_ids := materiales_ids || v_id;
    INSERT INTO tarifas_cristal (organizacion_id, material_id, esfera_desde, esfera_hasta, cilindro_desde, cilindro_hasta, precio, vigente_desde) VALUES
      (org, v_id, -2.00,  2.00, -2.00,  0.00, r.base,        hoy - 90),
      (org, v_id,  2.25,  4.00, -2.00,  0.00, r.base * 1.25, hoy - 90),
      (org, v_id, -4.00, -2.25, -2.00,  0.00, r.base * 1.25, hoy - 90),
      (org, v_id, -4.00,  4.00, -4.00, -2.25, r.base * 1.50, hoy - 90);
  END LOOP;

  -- Catálogos de ventas y caja de ejemplo -------------------------------------
  FOR r IN SELECT * FROM (VALUES (1, 'Efectivo (ejemplo)'), (2, 'QR (ejemplo)'), (3, 'Tarjeta (ejemplo)'), (4, 'Transferencia (ejemplo)')) AS x(n, nombre) LOOP
    v_id := ('c0000000-0000-4000-8000-00000000040' || r.n)::uuid;
    INSERT INTO medios_pago (id, organizacion_id, nombre) VALUES (v_id, org, r.nombre);
    medios_ids := medios_ids || v_id;
  END LOOP;
  FOR r IN SELECT * FROM (VALUES (1, 'Encargado (ejemplo)', false), (2, 'En laboratorio (ejemplo)', false),
                                 (3, 'Listo para entregar (ejemplo)', false), (4, 'Entregado (ejemplo)', true)) AS x(n, nombre, cierra) LOOP
    v_id := ('c0000000-0000-4000-8000-00000000042' || r.n)::uuid;
    INSERT INTO etapas_orden (id, organizacion_id, nombre, posicion, cierra_orden) VALUES (v_id, org, r.nombre, r.n, r.cierra);
    etapas_ids := etapas_ids || v_id;
  END LOOP;
  FOR r IN SELECT * FROM (VALUES (1, 'Gastos menores (ejemplo)'), (2, 'Compra de insumos (ejemplo)'), (3, 'Transporte (ejemplo)')) AS x(n, nombre) LOOP
    v_id := ('c0000000-0000-4000-8000-00000000044' || r.n)::uuid;
    INSERT INTO tipos_egreso (id, organizacion_id, nombre) VALUES (v_id, org, r.nombre);
    tipos_egreso_ids := tipos_egreso_ids || v_id;
  END LOOP;

  -- 25 pacientes ficticios (propios y externos), registrados a lo largo de 8 semanas -----------
  FOR r IN
    SELECT * FROM (VALUES
      (1,  'propio',  'Mariela',        'Choque Vargas',      '8000101', '1988-04-12', 'Docente',                'C', 56),
      (2,  'propio',  'Jorge Luis',     'Mamani Rocha',       '8000102', '1975-09-30', 'Chofer',                 'C', 54),
      (3,  'externo', 'Valeria',        'Aguilar Peña',       '8000103', '1996-02-18', 'Estudiante',             'C', 52),
      (4,  'propio',  'Roberto',        'Salazar Quispe',     '8000104', '1962-11-05', 'Comerciante',            'P', 50),
      (5,  'propio',  'Camila',         'Flores Ticona',      NULL,      '2014-06-21', 'Escolar',                'C', 47),
      (6,  'externo', 'Hugo',           'Fernández Lima',     '8000106', '1980-01-14', 'Ingeniero',              'P', 45),
      (7,  'propio',  'Silvia',         'Ramos Copa',         '8000107', '1970-07-07', 'Enfermera',              'C', 42),
      (8,  'propio',  'Diego',          'Paredes Ortiz',      '8000108', '1999-12-01', 'Programador',            'P', 40),
      (9,  'externo', 'Gabriela',       'Torrez Huanca',      '8000109', '1985-03-25', 'Contadora',              'C', 37),
      (10, 'propio',  'Marco Antonio',  'Villca Cruz',        '8000110', '1958-08-16', 'Jubilado',               'C', 35),
      (11, 'propio',  'Fernanda',       'Gutiérrez Alanoca',  '8000111', '1992-10-03', 'Abogada',                'P', 33),
      (12, 'externo', 'Ramiro',         'Condori Mendoza',    '8000112', '1968-05-28', 'Agricultor',             'C', 30),
      (13, 'propio',  'Patricia',       'Quiroga Soliz',      '8000113', '1979-02-09', 'Secretaria',             'C', 28),
      (14, 'propio',  'Andrés',         'Calle Huarachi',     '8000114', '2001-09-17', 'Estudiante',             'P', 25),
      (15, 'externo', 'Elena',          'Rojas Arce',         '8000115', '1955-12-24', 'Ama de casa',            'C', 22),
      (16, 'propio',  'Óscar',          'Limachi Poma',       '8000116', '1983-04-30', 'Electricista',           'C', 19),
      (17, 'propio',  'Natalia',        'Vásquez Rivero',     '8000117', '1994-08-11', 'Diseñadora',             'P', 16),
      (18, 'externo', 'Wilson',         'Apaza Chura',        '8000118', '1972-03-03', 'Mecánico',               'C', 13),
      (19, 'propio',  'Daniela',        'Mercado Salinas',    '8000119', '1987-06-15', 'Odontóloga',             'C', 10),
      (20, 'propio',  'Iván',           'Tapia Guzmán',       '8000120', '1965-01-20', 'Taxista',                'P',  8),
      (21, 'propio',  'Sofía',          'Huanca Laura',       NULL,      '2012-11-02', 'Escolar',                'K',  4),
      (22, 'propio',  'Mateo',          'Cusi Mamani',        NULL,      '2011-03-14', 'Escolar',                'K',  3),
      (23, 'externo', 'Rosa María',     'Blanco Ortega',      '8000123', '1977-07-22', 'Profesora',              'K',  2),
      (24, 'propio',  'Julio César',    'Nina Quispe',        '8000124', '1990-09-09', 'Arquitecto',             'C',  1),
      (25, 'propio',  'Carmen',         'Saavedra Paz',       '8000125', '1960-05-05', 'Jubilada',               'C',  0)
    ) AS x(n, tipo, nombres, apellidos, ci, nacimiento, ocupacion, suc, dias)
  LOOP
    v_id := ('c0000000-0000-4000-8000-0000000005' || lpad(r.n::text, 2, '0'))::uuid;
    momento := least(((hoy - r.dias)::timestamp + time '09:15' + (r.n % 6) * interval '50 minutes') AT TIME ZONE 'America/La_Paz',
                     now() - interval '3 hours');
    INSERT INTO pacientes (id, organizacion_id, tipo, nombres, apellidos, ci, fecha_nacimiento, celular, ocupacion,
                           sucursal_registro_id, creado_por, creado_en, actualizado_en)
    VALUES (v_id, org, r.tipo::tipo_paciente, r.nombres, r.apellidos, r.ci, r.nacimiento::date, '710001' || lpad(r.n::text, 2, '0'), r.ocupacion,
            CASE r.suc WHEN 'C' THEN s_centro WHEN 'P' THEN s_plaza ELSE s_camp END,
            CASE WHEN r.suc = 'P' THEN u_enc WHEN r.tipo = 'propio' THEN u_opto ELSE u_vend END, momento, momento);
    INSERT INTO auditoria (organizacion_id, usuario_id, accion, entidad, entidad_id, detalle, creado_en)
    VALUES (org, CASE WHEN r.suc = 'P' THEN u_enc WHEN r.tipo = 'propio' THEN u_opto ELSE u_vend END, 'crear', 'paciente', v_id,
            jsonb_build_object('sucursal_registro_id', CASE r.suc WHEN 'C' THEN s_centro WHEN 'P' THEN s_plaza ELSE s_camp END), momento);
    pacientes_ids := pacientes_ids || v_id;
  END LOOP;

  -- Consultas cerradas de los pacientes propios (valores FICTICIOS) y su medida final ----------
  -- (paciente, esf OD, cil OD, eje OD, esf OI, cil OI, eje OI, ADD, DIP)
  FOR r IN
    SELECT * FROM (VALUES
      (1,  -1.25, -0.50, 180, -1.00, -0.25,  10, NULL::numeric, 62.0),
      (2,   1.50, -0.75,  90,  1.75, -0.50,  85, 2.00, 64.0),
      (4,   2.50,  NULL, NULL, 2.25,  NULL, NULL, 2.50, 63.5),
      (5,  -0.75,  NULL, NULL,-0.50,  NULL, NULL, NULL, 54.0),
      (7,  -2.75, -1.00, 170, -3.00, -1.25,   5, NULL, 61.0),
      (8,  -1.00, -2.50,  15, -0.75, -2.75, 165, NULL, 65.0),
      (10,  3.00, -0.50, 100,  3.25, -0.75,  80, 2.75, 62.5),
      (11, -0.50, -0.25, 180, -0.50,  NULL, NULL, NULL, 60.0),
      (13, -1.75,  NULL, NULL,-2.00, -0.50,  10, 1.00, 61.5),
      (14, -3.50, -0.75, 175, -3.25, -0.50,   5, NULL, 63.0),
      (16,  0.75, -0.50,  90,  1.00,  NULL, NULL, 1.50, 64.5),
      (17, -1.50, -1.25,  20, -1.25, -1.00, 160, NULL, 59.5),
      (19, -0.25,  NULL, NULL, 0.00, -0.50, 180, NULL, 60.5),
      (20,  2.00, -1.00,  95,  2.25, -1.00,  85, 2.50, 66.0),
      (21, -1.00,  NULL, NULL,-1.25,  NULL, NULL, NULL, 55.0),
      (22,  0.50, -0.50,  90,  0.75, -0.25,  90, NULL, 56.0),
      (24, -1.25, -0.75,  10, -1.00, -0.50, 170, NULL, 63.0)
    ) AS x(pac, eod, cod, xod, eoi, coi, xoi, adicion, dip)
  LOOP
    SELECT p.id, p.sucursal_registro_id, p.creado_en INTO m FROM pacientes p WHERE p.id = pacientes_ids[r.pac];
    c_id := gen_random_uuid();
    momento := m.creado_en + interval '20 minutes';
    INSERT INTO consultas (id, organizacion_id, paciente_id, sucursal_id, profesional_id, fecha_hora, motivo, diagnostico, tratamiento, control, creado_en)
    VALUES (c_id, org, m.id, m.sucursal_registro_id, u_opto, momento,
            CASE WHEN r.adicion IS NOT NULL THEN 'Dificultad para leer de cerca (dato ficticio)' ELSE 'Visión borrosa de lejos (dato ficticio)' END,
            'Diagnóstico de ejemplo (ficticio)', 'Uso de lentes según la refracción final (ficticio)', 'Control en 12 meses (ficticio)', momento);
    INSERT INTO consulta_antecedentes (organizacion_id, consulta_id, oculares, sistemicos, farmacologicos, familiares)
    VALUES (org, c_id, 'Ninguno (ficticio)', 'Ninguno (ficticio)', 'Ninguno (ficticio)', 'Ninguno (ficticio)');
    INSERT INTO consulta_valores (organizacion_id, consulta_id, seccion, campo, ojo, valor) VALUES
      (org, c_id, 'agudeza_visual', 'av', 'od', '20/40'),
      (org, c_id, 'agudeza_visual', 'av', 'oi', '20/30'),
      (org, c_id, 'motilidad', 'motilidad', 'od', 'Conservada (ficticio)'),
      (org, c_id, 'motilidad', 'motilidad', 'oi', 'Conservada (ficticio)');
    INSERT INTO consulta_refracciones (organizacion_id, consulta_id, tipo, esfera_od, cilindro_od, eje_od, esfera_oi, cilindro_oi, eje_oi) VALUES
      (org, c_id, 'autorrefractometria', r.eod - 0.25, r.cod, r.xod, r.eoi - 0.25, r.coi, r.xoi);
    INSERT INTO consulta_refracciones (organizacion_id, consulta_id, tipo, esfera_od, cilindro_od, eje_od, esfera_oi, cilindro_oi, eje_oi, dip_total, add_od, add_oi) VALUES
      (org, c_id, 'final', r.eod, r.cod, r.xod, r.eoi, r.coi, r.xoi, r.dip, r.adicion, r.adicion);
    UPDATE consultas SET estado = 'cerrada', cerrada_en = momento + interval '35 minutes', cerrada_por = u_opto, actualizado_en = momento + interval '35 minutes'
     WHERE id = c_id;
    med_id := gen_random_uuid();
    INSERT INTO medidas (id, organizacion_id, paciente_id, origen, consulta_id, fecha, esfera_od, cilindro_od, eje_od, esfera_oi, cilindro_oi, eje_oi,
                         dip_total, add_od, add_oi, creado_por, creado_en)
    VALUES (med_id, org, m.id, 'consulta', c_id, momento + interval '35 minutes', r.eod, r.cod, r.xod, r.eoi, r.coi, r.xoi,
            r.dip, r.adicion, r.adicion, u_opto, momento + interval '35 minutes');
    INSERT INTO auditoria (organizacion_id, usuario_id, accion, entidad, entidad_id, detalle, creado_en) VALUES
      (org, u_opto, 'crear', 'consulta', c_id, jsonb_build_object('paciente_id', m.id), momento),
      (org, u_opto, 'cerrar', 'consulta', c_id, jsonb_build_object('medida_id', med_id), momento + interval '35 minutes');
  END LOOP;

  -- Dos consultas en borrador del optometrista (para "Para continuar" del inicio).
  FOR r IN SELECT * FROM (VALUES (18), (25)) AS x(pac) LOOP
    SELECT p.id, p.sucursal_registro_id, p.creado_en INTO m FROM pacientes p WHERE p.id = pacientes_ids[r.pac];
    c_id := gen_random_uuid();
    INSERT INTO consultas (id, organizacion_id, paciente_id, sucursal_id, profesional_id, fecha_hora, motivo, creado_en)
    VALUES (c_id, org, m.id, m.sucursal_registro_id, u_opto, m.creado_en + interval '15 minutes', 'Molestias al usar la computadora (dato ficticio)',
            m.creado_en + interval '15 minutes');
    INSERT INTO consulta_antecedentes (organizacion_id, consulta_id) VALUES (org, c_id);
    INSERT INTO auditoria (organizacion_id, usuario_id, accion, entidad, entidad_id, detalle, creado_en)
    VALUES (org, u_opto, 'crear', 'consulta', c_id, jsonb_build_object('paciente_id', m.id), m.creado_en + interval '15 minutes');
  END LOOP;

  -- Recetas externas de los pacientes externos -------------------------------------------------
  FOR r IN
    SELECT * FROM (VALUES
      (3,  -2.00, -0.50, 180, -1.75, -0.50, 175, NULL::numeric, 60.0),
      (6,   1.25,  NULL, NULL, 1.50,  NULL, NULL, 1.75, 65.0),
      (9,  -0.75, -0.75,  90, -1.00, -0.50,  80, NULL, 61.0),
      (12,  2.75, -1.00,  95,  2.50, -0.75,  90, 2.50, 64.0),
      (15,  1.75,  NULL, NULL, 2.00,  NULL, NULL, 2.75, 60.5),
      (18, -1.25, -0.25, 170, -1.50,  NULL, NULL, NULL, 63.0),
      (23, -0.50,  NULL, NULL,-0.75, -0.25,  10, 1.25, 59.0)
    ) AS x(pac, eod, cod, xod, eoi, coi, xoi, adicion, dip)
  LOOP
    SELECT p.id, p.creado_en INTO m FROM pacientes p WHERE p.id = pacientes_ids[r.pac];
    med_id := gen_random_uuid();
    INSERT INTO medidas (id, organizacion_id, paciente_id, origen, fecha, fecha_receta, emitida_por, esfera_od, cilindro_od, eje_od,
                         esfera_oi, cilindro_oi, eje_oi, dip_total, add_od, add_oi, creado_por, creado_en)
    VALUES (med_id, org, m.id, 'receta_externa', ((m.creado_en AT TIME ZONE 'America/La_Paz')::date - 3 + time '12:00') AT TIME ZONE 'America/La_Paz',
            (m.creado_en AT TIME ZONE 'America/La_Paz')::date - 3, 'Consultorio externo de ejemplo (ficticio)',
            r.eod, r.cod, r.xod, r.eoi, r.coi, r.xoi, r.dip, r.adicion, r.adicion, u_vend, m.creado_en + interval '5 minutes');
    INSERT INTO auditoria (organizacion_id, usuario_id, accion, entidad, entidad_id, detalle, creado_en)
    VALUES (org, u_vend, 'registrar_receta_externa', 'paciente', m.id, jsonb_build_object('medida_id', med_id), m.creado_en + interval '5 minutes');
  END LOOP;

  -- Ventas con cristales (y montura), anticipo, orden de trabajo y, en las más antiguas, pago del saldo -----------
  -- pac: paciente; mat: material; var: montura (0 = montura propia); serv: con servicio;
  -- ant: anticipo (fracción del total); saldo: días después en que se pagó el saldo (NULL = pendiente);
  -- etapa: etapa actual de la orden; medio: medio del anticipo; quien: 'V' vendedora, 'E' encargada.
  FOR r IN
    SELECT * FROM (VALUES
      (1,  1, 1, false, 0.5, 6,    4, 1, 'V'),
      (2,  5, 5, false, 0.5, 8,    4, 2, 'V'),
      (3,  2, 3, false, 0.5, 5,    4, 1, 'V'),
      (4,  4, 6, true,  0.4, 7,    4, 3, 'E'),
      (5,  3, 7, false, 0.5, 6,    4, 1, 'V'),
      (6,  2, 0, false, 1.0, NULL, 4, 2, 'E'),
      (7,  2, 2, false, 0.5, 5,    4, 4, 'V'),
      (8,  3, 4, false, 0.5, 9,    4, 2, 'E'),
      (9,  1, 3, false, 0.5, 6,    4, 1, 'V'),
      (10, 5, 5, true,  0.5, 7,    4, 1, 'V'),
      (12, 4, 1, false, 0.5, 6,    4, 2, 'V'),
      (13, 2, 2, false, 0.5, 5,    4, 1, 'V'),
      (14, 3, 4, false, 0.5, NULL, 3, 3, 'E'),
      (16, 4, 0, false, 0.5, 6,    4, 1, 'V'),
      (17, 2, 3, false, 0.5, NULL, 3, 2, 'E'),
      (19, 1, 1, false, 0.5, NULL, 3, 1, 'V'),
      (20, 2, 0, false, 0.5, NULL, 2, 4, 'E'),
      (21, 1, 0, false, 0.5, NULL, 2, 1, 'V'),
      (22, 2, 0, false, 0.5, NULL, 1, 2, 'V'),
      (23, 3, 0, false, 0.5, NULL, 1, 2, 'V'),
      (24, 2, 2, false, 0.5, NULL, 1, 2, 'V')
    ) AS x(pac, mat, var, serv, ant, saldo, etapa, medio, quien)
  LOOP
    SELECT p.id, p.sucursal_registro_id, p.creado_en INTO m FROM pacientes p WHERE p.id = pacientes_ids[r.pac];
    SELECT * INTO med_id FROM (SELECT md.id FROM medidas md WHERE md.paciente_id = m.id ORDER BY md.fecha DESC LIMIT 1) s;
    momento := m.creado_en + interval '75 minutes';
    v_id := gen_random_uuid();
    n_venta := n_venta + 1;
    numero := lpad(n_venta::text, 6, '0');

    SELECT t.id, t.precio, md.esfera_od AS esfera, md.cilindro_od AS cilindro, md.eje_od AS eje INTO t_od
      FROM medidas md JOIN tarifas_cristal t ON t.material_id = materiales_ids[r.mat] AND t.activo
       AND md.esfera_od BETWEEN t.esfera_desde AND t.esfera_hasta AND coalesce(md.cilindro_od, 0) BETWEEN t.cilindro_desde AND t.cilindro_hasta
     WHERE md.id = med_id;
    SELECT t.id, t.precio, md.esfera_oi AS esfera, md.cilindro_oi AS cilindro, md.eje_oi AS eje INTO t_oi
      FROM medidas md JOIN tarifas_cristal t ON t.material_id = materiales_ids[r.mat] AND t.activo
       AND md.esfera_oi BETWEEN t.esfera_desde AND t.esfera_hasta AND coalesce(md.cilindro_oi, 0) BETWEEN t.cilindro_desde AND t.cilindro_hasta
     WHERE md.id = med_id;
    IF t_od.id IS NULL OR t_oi.id IS NULL THEN
      RAISE EXCEPTION 'Demo: sin tarifa para la medida del paciente %', r.pac;
    END IF;

    precio_var := 0;
    IF r.var > 0 THEN
      SELECT va.precio_venta, concat_ws(' · ', va.codigo_interno || ' · ' || p.descripcion, co.nombre, ta.nombre)
        INTO precio_var, desc_var
        FROM variantes va JOIN productos p ON p.id = va.producto_id
        LEFT JOIN catalogo_valores co ON co.id = va.color_id LEFT JOIN catalogo_valores ta ON ta.id = va.talla_id
       WHERE va.id = variantes_ids[r.var];
    END IF;
    total := t_od.precio + t_oi.precio + precio_var + CASE WHEN r.serv THEN 40 ELSE 0 END;

    INSERT INTO ventas (id, organizacion_id, numero, sucursal_id, paciente_id, vendedor_id, total, creado_en)
    VALUES (v_id, org, numero, m.sucursal_registro_id, m.id, CASE r.quien WHEN 'E' THEN u_enc ELSE u_vend END, total, momento);
    lineas := 0;
    INSERT INTO venta_lineas (organizacion_id, venta_id, orden, tipo, material_id, tarifa_id, ojo, esfera, cilindro, eje, medida_id, descripcion, cantidad, precio_unitario)
    SELECT org, v_id, x.o, 'cristal', mc.id, x.tarifa, x.ojo, x.esfera, x.cilindro, x.eje, med_id,
           'Cristal ' || mc.codigo || ' · ' || mc.nombre || ' · ' || x.ojo, 1, x.precio
      FROM materiales_cristal mc,
           (VALUES (1, 'OD', t_od.id, t_od.esfera, t_od.cilindro, t_od.eje, t_od.precio),
                   (2, 'OI', t_oi.id, t_oi.esfera, t_oi.cilindro, t_oi.eje, t_oi.precio)) AS x(o, ojo, tarifa, esfera, cilindro, eje, precio)
     WHERE mc.id = materiales_ids[r.mat];
    lineas := 2;
    IF r.var > 0 THEN
      lineas := lineas + 1;
      INSERT INTO venta_lineas (organizacion_id, venta_id, orden, tipo, variante_id, descripcion, cantidad, precio_unitario)
      VALUES (org, v_id, lineas, 'producto', variantes_ids[r.var], desc_var, 1, precio_var);
      INSERT INTO movimientos_stock (organizacion_id, variante_id, sucursal_id, tipo, cantidad, motivo, usuario_id, venta_id, creado_en)
      VALUES (org, variantes_ids[r.var], m.sucursal_registro_id, 'salida', -1, 'Venta ' || numero,
              CASE r.quien WHEN 'E' THEN u_enc ELSE u_vend END, v_id, momento);
    END IF;
    IF r.serv THEN
      lineas := lineas + 1;
      INSERT INTO venta_lineas (organizacion_id, venta_id, orden, tipo, descripcion, cantidad, precio_unitario)
      VALUES (org, v_id, lineas, 'servicio', 'Armado y ajuste (ejemplo)', 1, 40);
    END IF;

    -- Orden de trabajo con la medida copiada.
    o_id := gen_random_uuid();
    n_orden := n_orden + 1;
    INSERT INTO ordenes_trabajo (id, organizacion_id, numero, venta_id, sucursal_id, paciente_id, medida_id,
                                 esfera_od, cilindro_od, eje_od, add_od, esfera_oi, cilindro_oi, eje_oi, add_oi, dip_total,
                                 laboratorio, montura, indicaciones, fecha_prometida, creado_por, creado_en)
    SELECT o_id, org, lpad(n_orden::text, 6, '0'), v_id, m.sucursal_registro_id, m.id, md.id,
           md.esfera_od, md.cilindro_od, md.eje_od, md.add_od, md.esfera_oi, md.cilindro_oi, md.eje_oi, md.add_oi, md.dip_total,
           'Laboratorio de ejemplo (ficticio)', CASE WHEN r.var > 0 THEN desc_var ELSE 'Montura propia del cliente' END,
           CASE WHEN md.add_od IS NOT NULL THEN 'Centrar para lectura (ejemplo)' ELSE NULL END,
           (momento AT TIME ZONE 'America/La_Paz')::date + 5, CASE r.quien WHEN 'E' THEN u_enc ELSE u_vend END, momento
      FROM medidas md WHERE md.id = med_id;
    FOR e IN 1..r.etapa LOOP
      INSERT INTO orden_etapas_historial (organizacion_id, orden_id, etapa_id, usuario_id, nota, creado_en)
      VALUES (org, o_id, etapas_ids[e], CASE r.quien WHEN 'E' THEN u_enc ELSE u_vend END,
              CASE WHEN e = 1 THEN 'Orden creada' END,
              CASE WHEN e = 1 THEN momento
                   WHEN e = 4 THEN momento + make_interval(days => coalesce(r.saldo, 5))
                   ELSE least(momento + make_interval(days => e - 1), now() - interval '1 hour') END);
      IF e > 1 THEN
        INSERT INTO auditoria (organizacion_id, usuario_id, accion, entidad, entidad_id, detalle, creado_en)
        VALUES (org, CASE r.quien WHEN 'E' THEN u_enc ELSE u_vend END, 'cambiar_etapa', 'orden', o_id,
                jsonb_build_object('numero', lpad(n_orden::text, 6, '0')),
                CASE WHEN e = 4 THEN momento + make_interval(days => coalesce(r.saldo, 5))
                     ELSE least(momento + make_interval(days => e - 1), now() - interval '1 hour') END);
      END IF;
    END LOOP;

    -- Anticipo al vender y, si corresponde, el saldo al entregar (el trigger lo lleva a caja).
    anticipo := round(total * r.ant / 10) * 10;
    IF anticipo > total THEN anticipo := total; END IF;
    INSERT INTO pagos (organizacion_id, venta_id, sucursal_id, usuario_id, medio_pago_id, monto, creado_en)
    VALUES (org, v_id, m.sucursal_registro_id, CASE r.quien WHEN 'E' THEN u_enc ELSE u_vend END, medios_ids[r.medio], anticipo,
            momento + interval '2 minutes');
    IF r.saldo IS NOT NULL AND anticipo < total THEN
      INSERT INTO pagos (organizacion_id, venta_id, sucursal_id, usuario_id, medio_pago_id, monto, creado_en)
      VALUES (org, v_id, m.sucursal_registro_id, CASE r.quien WHEN 'E' THEN u_enc ELSE u_vend END, medios_ids[1 + (r.pac % 4)],
              total - anticipo, momento + make_interval(days => r.saldo) + interval '3 minutes');
      INSERT INTO auditoria (organizacion_id, usuario_id, accion, entidad, entidad_id, detalle, creado_en)
      VALUES (org, CASE r.quien WHEN 'E' THEN u_enc ELSE u_vend END, 'registrar_pago', 'venta', v_id,
              jsonb_build_object('numero', numero, 'monto', total - anticipo), momento + make_interval(days => r.saldo) + interval '3 minutes');
    END IF;
    INSERT INTO auditoria (organizacion_id, usuario_id, accion, entidad, entidad_id, detalle, creado_en) VALUES
      (org, CASE r.quien WHEN 'E' THEN u_enc ELSE u_vend END, 'crear', 'venta', v_id,
       jsonb_build_object('numero', numero, 'total', total, 'lineas', lineas, 'anticipo', anticipo), momento),
      (org, CASE r.quien WHEN 'E' THEN u_enc ELSE u_vend END, 'crear', 'orden', o_id,
       jsonb_build_object('numero', lpad(n_orden::text, 6, '0'), 'venta_id', v_id, 'con_medida', true), momento);
  END LOOP;

  -- Ventas directas de mostrador (sin paciente ni orden), pagadas al contado ----------------------------------
  FOR r IN
    SELECT * FROM (VALUES
      (8,  1, 44, 'C', 1), (9,  2, 38, 'P', 2), (10, 3, 31, 'C', 1), (11, 1, 24, 'C', 3),
      (8,  1, 17, 'P', 1), (9,  1, 11, 'C', 2), (10, 2, 6, 'C', 1), (9, 1, 2, 'P', 1), (8, 1, 0, 'C', 2)
    ) AS x(var, cant, dias, suc, medio)
  LOOP
    v_id := gen_random_uuid();
    n_venta := n_venta + 1;
    numero := lpad(n_venta::text, 6, '0');
    momento := ((hoy - r.dias)::timestamp + time '16:40') AT TIME ZONE 'America/La_Paz';
    IF momento > now() THEN momento := now() - interval '10 minutes'; END IF;
    SELECT va.precio_venta, concat_ws(' · ', va.codigo_interno || ' · ' || p.descripcion, co.nombre, ta.nombre)
      INTO precio_var, desc_var
      FROM variantes va JOIN productos p ON p.id = va.producto_id
      LEFT JOIN catalogo_valores co ON co.id = va.color_id LEFT JOIN catalogo_valores ta ON ta.id = va.talla_id
     WHERE va.id = variantes_ids[r.var];
    total := precio_var * r.cant;
    INSERT INTO ventas (id, organizacion_id, numero, sucursal_id, vendedor_id, total, creado_en)
    VALUES (v_id, org, numero, CASE r.suc WHEN 'C' THEN s_centro ELSE s_plaza END, CASE r.suc WHEN 'C' THEN u_vend ELSE u_enc END, total, momento);
    INSERT INTO venta_lineas (organizacion_id, venta_id, orden, tipo, variante_id, descripcion, cantidad, precio_unitario)
    VALUES (org, v_id, 1, CASE WHEN r.var = 11 THEN 'por_pedido' ELSE 'producto' END::tipo_linea_venta, variantes_ids[r.var], desc_var, r.cant, precio_var);
    IF r.var <> 11 THEN
      INSERT INTO movimientos_stock (organizacion_id, variante_id, sucursal_id, tipo, cantidad, motivo, usuario_id, venta_id, creado_en)
      VALUES (org, variantes_ids[r.var], CASE r.suc WHEN 'C' THEN s_centro ELSE s_plaza END, 'salida', -r.cant, 'Venta ' || numero,
              CASE r.suc WHEN 'C' THEN u_vend ELSE u_enc END, v_id, momento);
    END IF;
    INSERT INTO pagos (organizacion_id, venta_id, sucursal_id, usuario_id, medio_pago_id, monto, creado_en)
    VALUES (org, v_id, CASE r.suc WHEN 'C' THEN s_centro ELSE s_plaza END, CASE r.suc WHEN 'C' THEN u_vend ELSE u_enc END,
            medios_ids[r.medio], total, momento + interval '1 minute');
    INSERT INTO auditoria (organizacion_id, usuario_id, accion, entidad, entidad_id, detalle, creado_en)
    VALUES (org, CASE r.suc WHEN 'C' THEN u_vend ELSE u_enc END, 'crear', 'venta', v_id,
            jsonb_build_object('numero', numero, 'total', total, 'lineas', 1, 'anticipo', total), momento);
  END LOOP;

  INSERT INTO contadores (organizacion_id, clave, valor) VALUES (org, 'nro_venta', n_venta), (org, 'nro_orden', n_orden);

  -- Egresos manuales de caja ------------------------------------------------------------------------
  FOR r IN
    SELECT * FROM (VALUES
      (1, 'C', 35.00, 'Artículos de limpieza (ejemplo)', 'REC-1001', 40),
      (2, 'P', 120.00, 'Líquido y paños para la vitrina (ejemplo)', 'FAC-2002', 26),
      (3, 'C', 20.00, 'Envío de trabajos al laboratorio (ejemplo)', NULL, 12),
      (1, 'P', 15.00, 'Agua y café para la sucursal (ejemplo)', NULL, 3)
    ) AS x(tipo, suc, monto, descripcion, comprobante, dias)
  LOOP
    momento := ((hoy - r.dias)::timestamp + time '13:10') AT TIME ZONE 'America/La_Paz';
    v_id := gen_random_uuid();
    INSERT INTO movimientos_caja (id, organizacion_id, sucursal_id, usuario_id, tipo, origen, monto, medio_pago_id,
                                  tipo_egreso_id, descripcion, comprobante_numero, creado_en)
    VALUES (v_id, org, CASE r.suc WHEN 'C' THEN s_centro ELSE s_plaza END, CASE r.suc WHEN 'C' THEN u_admin ELSE u_enc END,
            'egreso', 'egreso_manual', r.monto, medios_ids[1], tipos_egreso_ids[r.tipo], r.descripcion, r.comprobante, momento);
    INSERT INTO auditoria (organizacion_id, usuario_id, accion, entidad, entidad_id, detalle, creado_en)
    VALUES (org, CASE r.suc WHEN 'C' THEN u_admin ELSE u_enc END, 'registrar_egreso', 'caja', v_id,
            jsonb_build_object('monto', r.monto, 'comprobante', r.comprobante IS NOT NULL), momento);
  END LOOP;

  -- Web (H12): catálogo publicado (sin fotos: la web dibuja una montura), contenido y promociones FICTICIOS.
  UPDATE productos SET publicado_web = true, mostrar_precio_web = true
   WHERE organizacion_id = org AND codigo_modelo IN ('MD-101', 'MD-202', 'MD-303', 'MD-404', 'GS-01', 'AC-01');
  UPDATE productos SET nombre_web = 'Clásica Demo', descripcion_web = 'Montura de acetato de ejemplo, en dos colores.' WHERE id = 'c0000000-0000-4000-8000-000000000f01';
  UPDATE productos SET nombre_web = 'Liviana Demo', mostrar_precio_web = false WHERE id = 'c0000000-0000-4000-8000-000000000f02';
  UPDATE productos SET nombre_web = 'Metálica Demo' WHERE id = 'c0000000-0000-4000-8000-000000000f03';
  UPDATE productos SET nombre_web = 'Infantil Demo' WHERE id = 'c0000000-0000-4000-8000-000000000f04';
  UPDATE productos SET nombre_web = 'Sol Polarizada Demo' WHERE id = 'c0000000-0000-4000-8000-000000000f05';

  INSERT INTO web_contenido (organizacion_id, contenido, actualizado_por) VALUES (org, jsonb_build_object(
    'heroe', jsonb_build_object('antetitulo', 'Óptica · Demo', 'titulo', 'Ver bien, verse mejor',
      'subtitulo', 'Texto de ejemplo de la óptica de la demostración. Cada óptica escribe el suyo desde el sistema.', 'imagenId', NULL),
    'servicios', jsonb_build_array(
      jsonb_build_object('icono', 'ojo', 'titulo', 'Consulta visual', 'texto', 'Servicio de ejemplo de la demostración.'),
      jsonb_build_object('icono', 'lentes', 'titulo', 'Lentes a medida', 'texto', 'Servicio de ejemplo de la demostración.'),
      jsonb_build_object('icono', 'lentes_contacto', 'titulo', 'Lentes de contacto', 'texto', 'Servicio de ejemplo de la demostración.'),
      jsonb_build_object('icono', 'herramienta', 'titulo', 'Ajuste y mantenimiento', 'texto', 'Servicio de ejemplo de la demostración.')),
    'catalogo', jsonb_build_object('titulo', 'Monturas y gafas', 'texto', 'Productos de ejemplo publicados desde Inventario.', 'imagenId', NULL),
    'nosotros', jsonb_build_object('titulo', 'Óptica Demo', 'texto', 'Texto de ejemplo de la sección "Nosotros". La óptica real escribe aquí su historia desde el sistema.', 'imagenId', NULL),
    'contacto', jsonb_build_object('whatsapp', '59170000399', 'mensajeWhatsapp', 'Hola, quisiera agendar una cita.',
      'telefono', '2-2000300', 'correo', 'contacto@optica-demo.test', 'direccion', 'Av. Ficticia 300, La Paz', 'referencia', 'Datos de ejemplo'),
    'mapa', jsonb_build_object('enlace', NULL, 'incrustado', NULL),
    'horarios', jsonb_build_array(
      jsonb_build_object('dias', 'Lunes a viernes', 'horas', '9:00 a 19:00 (ejemplo)'),
      jsonb_build_object('dias', 'Sábados', 'horas', '9:00 a 13:00 (ejemplo)')),
    'redes', jsonb_build_object('facebook', NULL, 'instagram', NULL, 'tiktok', NULL),
    'seo', jsonb_build_object('titulo', NULL, 'descripcion', NULL)), u_admin);

  INSERT INTO promociones (organizacion_id, titulo, descripcion, condiciones, vigente_desde, vigente_hasta, creado_por) VALUES
    (org, 'Campaña escolar (ejemplo)', 'Promoción ficticia de la demostración.', 'Condiciones de ejemplo.', hoy - 3, hoy + 12, u_admin),
    (org, 'Segunda montura (ejemplo)', 'Promoción ficticia de la demostración.', NULL, hoy - 10, hoy + 40, u_admin),
    (org, 'Promoción pasada (ejemplo)', 'No aparece en la web: ya terminó.', NULL, hoy - 60, hoy - 30, u_admin);

  PERFORM set_config('app.organizacion_actual', '', true);
  RAISE NOTICE 'Óptica Demo cargada: 25 pacientes, % ventas, % órdenes.', n_venta, n_orden;
END
$demo$;
