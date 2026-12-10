# Óptica NALUX: modelo del dominio y núcleo de la base de datos (v1)

Base: requisitos-nalux.md (v1). PostgreSQL + TypeORM con migraciones.
Alcance de este documento:
- **Modelo del dominio completo**: entidades y relaciones, sin columnas. Sirve para validar con la dueña.
- **Diseño detallado del núcleo**: organización, sucursales, usuarios, permisos, pacientes y auditoría. Es lo único que ya no depende de respuestas pendientes.

Los módulos clínico, cotizador, inventario, ventas y caja se detallarán uno por uno, cuando la dueña entregue su información.

---

## 1. Decisiones de diseño

| # | Decisión | Motivo |
|---|---|---|
| D1 | Todas las tablas de negocio llevan `organizacion_id` | El sistema podrá usarse en otras ópticas sin mezclar datos |
| D2 | PostgreSQL **Row Level Security** filtra por `organizacion_id`, usando `app.organizacion_actual` fijada en cada petición | Segunda barrera: si el código olvida un filtro, la base no devuelve datos de otra óptica |
| D3 | Identificadores `uuid` (`gen_random_uuid()`) | No se pueden adivinar ni recorrer; sirven para varias ópticas |
| D4 | Los números visibles (Nº HC, Nº de orden) salen de una tabla de **contadores por organización** | Cada óptica tiene su propia numeración; el formato lo define la dueña |
| D5 | **Las campañas son sucursales** con `tipo = 'campana'` y fechas opcionales | Lo pidió la dueña (02:34): reportes y caja por campaña sin crear otro concepto |
| D6 | Los **permisos se guardan por usuario**; los roles son **plantillas** que los premarcan | La dueña quiere marcar secciones al crear cada usuario (19:29) |
| D7 | Nada se borra físicamente: pacientes y usuarios se **desactivan** | Conserva el historial, las ventas y la caja |
| D8 | Acciones sensibles se registran en **auditoría** | Saber quién vio o cambió una historia clínica, un precio o la caja |
| D9 | Columnas comunes: `id`, `organizacion_id`, `creado_en`, `actualizado_en`, `creado_por` | Uniformidad y trazabilidad |
| D10 | Nombres de tablas y columnas en **español, snake_case** | Coinciden con el vocabulario de la óptica |
| D11 | El login es por **correo o nombre de usuario, ambos únicos en todo el sistema**. Convención del nombre de usuario: `nombre.optica` (`admin.norte`, `vendedora.norte`) | El usuario entra sin elegir óptica; la organización sale de su cuenta. La convención evita choques entre ópticas (Roger, 06/12/2026) |
| D12 | **Sesiones del servidor**: cada ingreso crea una fila en `sesiones` y el JWT lleva su id | "Salir" invalida la cookie de verdad; permite cerrar sesiones de un usuario más adelante |
| D13 | **Límite de intentos fallidos** por cuenta y por IP, en la tabla de sistema `intentos_ingreso` | Frena la adivinación de contraseñas; sobrevive a reinicios y funciona con varias instancias |
| D14 | "Salir" cierra **solo la sesión de ese navegador**; el **administrador general** ve todas las sucursales activas de su óptica | Confirmado por Roger (06/12/2026), igual que D12 y D13 con 5 fallos por cuenta y 50 por IP |
| D15 | **Sucursal activa** por petición: el frontend la envía en el encabezado `X-Sucursal-Id` y `SucursalGuard` comprueba que sea activa, vigente y del usuario (o de su óptica, si es administrador general). No se guarda en la base | La caja y las ventas (H8–H9) necesitan saber en qué sucursal se trabaja; validarla en cada petición evita confiar en el navegador. La organización sigue saliendo solo de la sesión |
| D16 | **Vigente** = `activo` y (`fecha_fin` vacía o desde hoy, en `ZONA_HORARIA`, por defecto America/La_Paz). Solo las vigentes se ofrecen y se aceptan como sucursal activa | Decisión de Roger (06/12/2026), pendiente de validar con la dueña (requisitos R7) |
| D17 | **Búsqueda sin tildes** con `unaccent` + `pg_trgm` e índice por expresión (V004); cada palabra buscada debe aparecer | En Bolivia se escriben nombres con y sin tilde ("José"/"Jose"); el índice mantiene la búsqueda rápida con miles de pacientes |
| D18 | **Exportaciones generadas en la API** (Excel con exceljs, PDF con pdfkit) con los mismos filtros y permisos del listado, y auditadas | La API decide qué datos salen (por ejemplo, costos solo con `inventario.ver_costos` en H5); el navegador nunca recibe más de lo que puede ver |

---

## 2. Modelo del dominio (todas las entidades)

Leyenda: **[N]** núcleo, detallado en este documento · **[P]** pendiente de información de la dueña.

```mermaid
flowchart LR
  subgraph Nucleo[Núcleo]
    ORG[Organización] --> SUC[Sucursal / Campaña]
    ORG --> USU[Usuario]
    USU --- PERM[Permisos del usuario]
    USU --- USUSUC[Sucursales del usuario]
    ORG --> PAC[Paciente propio / externo]
  end

  subgraph Clinica[Consulta clínica - P]
    PAC --> CON[Consulta]
    CON --> EVA[Evaluaciones OD / OI / AO]
    CON --> REF[Refracciones: anterior, autorefracto, final]
    PAC --> MED[Medida / receta]
    REF -. final .-> MED
  end

  subgraph Cotizador[Cotizador - P]
    MAT[Material de cristal] --> TAR[Tarifa por rango de medida]
  end

  subgraph Inventario[Inventario - P]
    CAT[Categoría] --> PRO[Producto / modelo]
    PRO --> VAR[Variante: color, talla, código]
    VAR --> STK[Stock por sucursal]
    VAR --> MOV[Movimiento de stock]
  end

  subgraph Ventas[Ventas y órdenes - P]
    VEN[Venta] --> DET[Detalle de venta]
    VEN --> PAG[Pago: anticipo / saldo]
    VEN --> ORD[Orden de trabajo]
    DET -. producto .-> VAR
    DET -. material .-> MAT
    ORD -. usa .-> MED
  end

  subgraph Caja[Caja - P]
    CJ[Movimiento de caja]
  end

  PAC --> VEN
  PAG --> CJ
  SUC --> VEN
  SUC --> CJ
```

Lectura del modelo:
- Un **paciente propio** obtiene su **medida** de la refracción final de una consulta. Un **paciente externo** trae su medida (receta externa). En ambos casos la orden usa una **medida**, y así el historial del paciente muestra fecha, lente, medida, material y pago (P3).
- El **cotizador** solo conoce materiales y tarifas: no toca el inventario (Q9).
- Una **montura** es un producto (modelo) con **variantes** de color y talla, porque "un mismo código puede tener distinto color" (I4).
- Los **lentes de contacto** por pedido entran como línea de venta sin descontar stock (I2).
- La **caja** se alimenta de los pagos y de egresos manuales, por sucursal y por usuario (K1–K4).

---

## 3. Núcleo: tablas

### 3.1 `organizaciones` (una por óptica)
| Columna | Tipo | Reglas |
|---|---|---|
| id | uuid | PK |
| nombre | varchar(150) | obligatorio |
| slug | varchar(60) | único; para subdominio o URL |
| logo_url | text | opcional |
| configuracion | jsonb | colores, datos de contacto, formatos de numeración |
| activo | boolean | por defecto true |
| creado_en / actualizado_en | timestamptz | |

Sin RLS: solo la usa el sistema para resolver la organización.

### 3.2 `sucursales` (sucursales y campañas)
| Columna | Tipo | Reglas |
|---|---|---|
| id | uuid | PK |
| organizacion_id | uuid | FK → organizaciones |
| nombre | varchar(120) | único por organización |
| tipo | enum `sucursal`, `campana` | D5 |
| direccion | text | opcional |
| telefono | varchar(30) | opcional |
| fecha_inicio / fecha_fin | date | opcionales; útiles para campañas |
| activo | boolean | |
| creado_en / actualizado_en / creado_por | | |

### 3.3 `usuarios`
| Columna | Tipo | Reglas |
|---|---|---|
| id | uuid | PK |
| organizacion_id | uuid | FK |
| nombre_completo | varchar(150) | |
| correo | citext | **único global** (D11) |
| nombre_usuario | citext | opcional; **único global**; sin "@"; 3–40 caracteres `[A-Za-z0-9._-]`; alternativa al correo para ingresar (Roger, 06/12/2026; V002). Convención `nombre.optica` (D11), aplicada por la pantalla de usuarios, no por la base |
| hash_contrasena | text | argon2 o bcrypt; nunca la contraseña |
| es_administrador_general | boolean | ve y hace todo (U2) |
| rol_plantilla_id | uuid | FK → roles_plantilla; solo informativo |
| preferencias | jsonb | `{ "tema": "claro" \| "oscuro", "menu_reducido": bool }` (D1, D2 de requisitos). Se cambia con `PATCH /api/sesion/preferencias`, solo el propio usuario; se combina con el jsonb existente (H2) |
| activo | boolean | |
| ultimo_ingreso_en | timestamptz | |
| creado_en / actualizado_en / creado_por | | |

### 3.4 `usuario_sucursales`
| Columna | Tipo | Reglas |
|---|---|---|
| usuario_id | uuid | PK compuesta, FK |
| sucursal_id | uuid | PK compuesta, FK |
| organizacion_id | uuid | para RLS |

Permite que un usuario trabaje en una o varias sucursales, según la respuesta de la dueña.

### 3.5 `permisos` (catálogo fijo del sistema)
| Columna | Tipo | Reglas |
|---|---|---|
| codigo | varchar(60) | PK, ej. `pacientes.ver` |
| modulo | varchar(40) | para agrupar casillas en pantalla |
| descripcion | varchar(200) | texto de la casilla |

Sin `organizacion_id`: es igual para todas las ópticas. Se carga por migración.

### 3.6 `roles_plantilla` y `rol_plantilla_permisos`
Plantillas por organización: "Administrador de sucursal", "Vendedor", "Clínico"…
| Tabla | Columnas |
|---|---|
| roles_plantilla | id, organizacion_id, nombre (único por org), descripcion |
| rol_plantilla_permisos | rol_plantilla_id, permiso_codigo, organizacion_id |

### 3.7 `usuario_permisos` (lo que realmente puede hacer cada usuario)
| Columna | Tipo |
|---|---|
| usuario_id | uuid, PK compuesta |
| permiso_codigo | varchar(60), PK compuesta |
| organizacion_id | uuid |

Flujo: al crear un usuario se elige una plantilla y se premarcan sus permisos. Luego la administradora marca o desmarca casillas, y se guarda el resultado aquí. Cambiar una plantilla después **no** cambia a los usuarios ya creados.

### 3.8 `pacientes`
| Columna | Tipo | Reglas |
|---|---|---|
| id | uuid | PK |
| organizacion_id | uuid | FK |
| tipo | enum `propio`, `externo` | P1 |
| nro_historia | varchar(30) | único por organización cuando existe; formato pendiente |
| nombres | varchar(100) | obligatorio |
| apellidos | varchar(100) | obligatorio |
| ci | varchar(20) | único por organización cuando existe; obligatoriedad pendiente |
| fecha_nacimiento | date | P4; la edad se calcula |
| celular | varchar(30) | |
| direccion | text | P4 |
| ocupacion | varchar(100) | ficha impresa |
| sucursal_registro_id | uuid | FK → sucursales; dónde se registró |
| activo | boolean | |
| creado_en / actualizado_en / creado_por | | |

Índices: `(organizacion_id, apellidos, nombres)`, `(organizacion_id, ci)`, `(organizacion_id, celular)`, para buscar antes de registrar.

Los datos clínicos (antecedentes, consultas, medidas) **no** van aquí: irán en tablas del módulo clínico con su propio permiso.

**H3 (V004, 06/12/2026)**, sin columnas nuevas (la afiliación completa está pendiente, N6):
- Búsqueda sin tildes ni mayúsculas: extensiones `unaccent` y `pg_trgm`, función `sin_tildes(text)` (IMMUTABLE) e índice GIN trigram `ix_pacientes_busqueda` sobre `sin_tildes(nombres || ' ' || apellidos || ' ' || ci || ' ' || celular)`. El backend exige que cada palabra buscada aparezca en ese texto.
- Duplicados: índice `(organizacion_id, fecha_nacimiento)`. C.I. y Nº HC repetidos se rechazan (índices únicos de V001); nombre + apellidos + fecha de nacimiento iguales se avisan y se pueden confirmar (requisitos P8).
- El C.I. se guarda recortado y en mayúsculas. La edad no se guarda: la calcula la API con la fecha de hoy en `ZONA_HORARIA`.
- La sucursal de registro es la sucursal activa validada (`X-Sucursal-Id`); `creado_por`, el usuario de la sesión.
- `nalux_app` sigue con SELECT, INSERT, UPDATE (sin DELETE); desactivar = `activo = false`.

### 3.9 `contadores`
| Columna | Tipo |
|---|---|
| organizacion_id | uuid, PK compuesta |
| clave | varchar(40), PK compuesta (`nro_historia`, `nro_orden`…) |
| valor | bigint |

Se incrementa con `UPDATE … RETURNING` dentro de la transacción, para que dos registros simultáneos no reciban el mismo número.

Desde V004 lo hace la función `siguiente_contador(clave)` (`INSERT … ON CONFLICT DO UPDATE … RETURNING`, SECURITY INVOKER: corre con RLS y solo numera la óptica actual; empieza en 1). En el backend: `siguienteContador(m, clave)` (`comun/contadores.ts`). Preparada para el Nº HC; **no se usa** al registrar pacientes hasta que NALUX defina el formato (N4).

### 3.10 `auditoria`
| Columna | Tipo |
|---|---|
| id | bigserial |
| organizacion_id | uuid |
| usuario_id | uuid |
| accion | varchar(40) (`crear`, `editar`, `ver_historia`, `anular`…) |
| entidad | varchar(40) |
| entidad_id | uuid |
| detalle | jsonb (qué cambió) |
| creado_en | timestamptz |

Solo se inserta; nadie la edita.

Acciones del ingreso (H1): `ingresar` (detalle: ip, sesion_id), `salir` (ip, sesion_id) e `ingreso_fallido` (ip, motivo `contrasena` | `inactivo` | `bloqueado`), con `entidad = 'usuario'`.

Acciones de pacientes (H3), con `entidad = 'paciente'`: `crear` (datos, sucursal_registro_id, duplicado_confirmado), `editar` (`cambios: { columna: { antes, despues } }`, solo lo que cambió), `desactivar`, `reactivar` y `exportar` (formato, filas, filtros; `entidad_id` vacío). Se insertan en la misma transacción que el cambio (`comun/auditoria.ts`).

### 3.11 `sesiones` (V003)
| Columna | Tipo | Reglas |
|---|---|---|
| id | uuid | PK; va en el JWT como `sid` |
| organizacion_id | uuid | FK; RLS |
| usuario_id | uuid | FK compuesta `(organizacion_id, usuario_id)` → usuarios |
| creada_en / expira_en | timestamptz | `expira_en` = creada_en + 8 h |
| cerrada_en | timestamptz | se llena al salir; la fila no se borra |
| ip | inet | IP del cliente (según `TRUST_PROXY`) |
| agente_usuario | varchar(300) | navegador |

La API acepta una petición solo si la sesión existe, no está cerrada y no venció, y el usuario y la óptica siguen activos. `nalux_app`: SELECT, INSERT, UPDATE; sin DELETE.

### 3.12 `intentos_ingreso` (V003, tabla de sistema)
| Columna | Tipo | Reglas |
|---|---|---|
| id | bigserial | |
| clave | varchar(80) | `u:<usuario_id>` si la cuenta existe; `i:<sha256 del identificador>` si no (el texto escrito no se guarda) |
| ip | inet | |
| exitoso | boolean | |
| creado_en | timestamptz | |

**Excepción a D1:** no tiene `organizacion_id`, porque un identificador inexistente no pertenece a ninguna óptica. `nalux_app` no tiene privilegios sobre la tabla; solo ejecuta dos funciones SECURITY DEFINER:
- `estado_bloqueo_ingreso(clave, ip, ventana_segundos, max_clave, max_ip)`: segundos que faltan para poder intentar (0 = libre).
- `registrar_intento_ingreso(clave, ip, exitoso)`.

Política (configurable en `backend/.env`; valores por defecto **confirmados por Roger el 06/12/2026**):
- **Por cuenta:** 5 fallos en 15 min, contados desde el último ingreso exitoso. Correo y nombre de usuario de la misma cuenta suman juntos.
- **Por IP:** 50 fallos en 15 min (un ingreso exitoso no los reinicia). Es alto a propósito: en la óptica todos los equipos salen por la misma IP.
- Con bloqueo, la API responde 429 sin verificar la contraseña. Un identificador inexistente se bloquea igual, para no delatar qué cuentas existen.

---

## 4. Diagrama del núcleo

```mermaid
erDiagram
  ORGANIZACIONES ||--o{ SUCURSALES : tiene
  ORGANIZACIONES ||--o{ USUARIOS : tiene
  ORGANIZACIONES ||--o{ PACIENTES : tiene
  ORGANIZACIONES ||--o{ ROLES_PLANTILLA : define
  USUARIOS ||--o{ USUARIO_SUCURSALES : trabaja_en
  SUCURSALES ||--o{ USUARIO_SUCURSALES : incluye
  USUARIOS ||--o{ USUARIO_PERMISOS : tiene
  PERMISOS ||--o{ USUARIO_PERMISOS : otorgado
  ROLES_PLANTILLA ||--o{ ROL_PLANTILLA_PERMISOS : premarca
  PERMISOS ||--o{ ROL_PLANTILLA_PERMISOS : incluido
  SUCURSALES ||--o{ PACIENTES : registra
  ORGANIZACIONES ||--o{ CONTADORES : numera
  ORGANIZACIONES ||--o{ AUDITORIA : registra
  USUARIOS ||--o{ SESIONES : abre
```

### 3.13 Cambios de V005 (H4, administración)
- `roles_plantilla.activo boolean NOT NULL DEFAULT true`: una plantilla se desactiva, no se borra; los usuarios que la tenían conservan sus casillas.
- `organizaciones`: `logo bytea`, `logo_tipo` (`image/png`, `image/jpeg`, `image/webp`) y `logo_actualizado_en`; CHECK de tamaño (≤ 512 KB) y de que logo y tipo vayan juntos. La configuración (`configuracion` jsonb) guarda `sufijo_usuarios` y `contacto`.
- **RLS en `organizaciones`** (solo SELECT): `id = app_organizacion_actual()`. Sin contexto, la API no ve ninguna óptica.
- `nalux_app` sigue sin UPDATE sobre `organizaciones`. Solo cambia **su propia fila** con dos funciones SECURITY DEFINER limitadas a `app_organizacion_actual()`: `actualizar_organizacion_actual(nombre, configuracion)` (mezcla el jsonb) y `guardar_logo_organizacion_actual(logo, tipo)`.
- Permiso nuevo `auditoria.ver` (módulo Administración), sin plantilla que lo premarque.
- Índice `ix_auditoria_usuario (organizacion_id, usuario_id, creado_en)` para el visor.
- Acciones de auditoría nuevas: `crear`, `editar` (con `cambios`, `permisos {agregados, quitados}` y `sucursales {agregadas, quitadas}`), `desactivar` (con `sesiones_cerradas`), `reactivar` y `restablecer_contrasena` sobre `usuario`, `rol_plantilla`, `sucursal` y `organizacion` (esta última también `cambiar_logo` y `quitar_logo`).

---

## 5. Catálogo inicial de permisos (borrador para validar)

| Módulo | Permisos |
|---|---|
| Pacientes | `pacientes.ver`, `pacientes.crear`, `pacientes.editar` |
| Consulta clínica | `clinica.ver`, `clinica.registrar` |
| Cotizador | `cotizador.usar`, `cotizador.administrar_tarifas` |
| Inventario | `inventario.ver`, `inventario.editar`, `inventario.ver_costos`, `inventario.carga_masiva` |
| Ventas y órdenes | `ventas.ver`, `ventas.registrar`, `ventas.anular` |
| Caja | `caja.ver_propia`, `caja.ver_sucursal`, `caja.registrar_egreso` |
| Reportes | `reportes.ver` |
| Web y catálogo | `web.administrar` |
| Administración | `usuarios.administrar`, `sucursales.administrar`, `configuracion.administrar`, `auditoria.ver` (V005) |

Plantillas sugeridas, a partir de lo hablado en la reunión (a confirmar):

| Plantilla | Permisos premarcados |
|---|---|
| Administrador de sucursal | pacientes.*, clinica.ver, cotizador.usar, inventario.ver, inventario.editar, ventas.*, caja.ver_propia |
| Vendedor | pacientes.ver, pacientes.crear, pacientes.editar, cotizador.usar, inventario.ver, ventas.ver, ventas.registrar, caja.ver_propia |
| Clínico | pacientes.ver, clinica.ver, clinica.registrar |

El administrador general no necesita casillas: `es_administrador_general = true`.

---

## 6. Aislamiento por organización (cómo se aplica)

1. La API toma `organizacion_id` del **token de sesión**, nunca de lo que envía el navegador.
2. Cada petición abre una transacción y ejecuta `SET LOCAL app.organizacion_actual = '<uuid>'`.
3. Cada tabla con `organizacion_id` tiene RLS activado y una política: `organizacion_id = current_setting('app.organizacion_actual')::uuid`.
4. La API se conecta con un usuario de base **sin** permiso para saltarse RLS. Las migraciones usan otro usuario.
5. Las restricciones únicas incluyen `organizacion_id` (ej. `UNIQUE (organizacion_id, ci)`).
6. Excepción controlada: el **login** busca por correo o nombre de usuario antes de conocer la organización. Lo resuelve una función de base de datos limitada a esa búsqueda (`buscar_usuario_para_ingreso`, V002). Igual, el límite de intentos usa funciones limitadas sobre `intentos_ingreso` (3.12).
7. Prueba automática obligatoria: un usuario de la óptica B no puede leer, contar ni editar datos de la óptica A.

Además del filtro por organización, la API filtra por **sucursal** según `usuario_sucursales` donde corresponda (caja, ventas), y por **permiso** en cada endpoint.

8. **Sucursal activa (H2):** el encabezado `X-Sucursal-Id` se valida en cada petición (`SucursalGuard`): uuid válido (si no, 400), sucursal activa y vigente del usuario (si no, 403 "No tienes acceso a esa sucursal"). Por RLS, una sucursal de otra óptica tampoco existe para la consulta. Las rutas con `@RequiereSucursal()` exigen el encabezado; las demás lo validan solo si viene.
9. **Listados (H2):** todos usan `ConsultaPaginadaDto` y `paginar()` (`backend/src/comun/paginacion.ts`): `?pagina&tamano(≤100)&busqueda&orden&direccion` → `{ datos, total, pagina, tamano, paginas }`. El orden solo acepta columnas de una lista blanca y la búsqueda escapa `%` y `_`.

### 3.14 Inventario (V006, H5)
- **Catálogos por óptica** (nada fijo en la migración; los valores de ejemplo están solo en la semilla): `categorias` (`nombre`, `controla_stock`: false = "por pedido"), `catalogo_valores` (`catalogo` enum `tipo_catalogo`: tipo_montura, material, color, talla, marca) y `proveedores`. Nombres únicos por óptica sin tildes ni mayúsculas (índices sobre `sin_tildes(nombre)`). Se desactivan, no se borran.
- `productos` (modelo): `codigo_modelo` único por óptica, `descripcion`, `categoria_id` y opcionales tipo de montura, material, marca y proveedor (FK compuestas `(organizacion_id, id)`).
- `variantes` (lo que se cuenta y se vende): color y talla (`UNIQUE NULLS NOT DISTINCT` por producto), `codigo_interno` único por óptica (correlativo `contadores.codigo_interno` + prefijo `configuracion.prefijo_codigos`, o a mano), `codigo_barras` opcional único, `precio_compra`, `precio_venta`, `stock_minimo`, `activo`.
- `stock` (PK `organizacion_id, variante_id, sucursal_id`; CHECK `cantidad >= 0`). **`nalux_app` solo tiene SELECT**: el stock lo cambia únicamente el trigger.
- `movimientos_stock` (entrada, salida, ajuste, traspaso_salida, traspaso_entrada; `cantidad` con signo, `stock_resultante`, `motivo`, `traspaso_id` que une las dos filas de un traspaso, `usuario_id`). `nalux_app`: SELECT e INSERT (no se editan ni se borran).
- Trigger `aplicar_movimiento_stock()` (BEFORE INSERT, SECURITY DEFINER): exige que la fila sea de `app_organizacion_actual()`, rechaza categorías por pedido (SQLSTATE `NX001`), crea la fila de stock en 0 si falta, suma la cantidad y guarda `stock_resultante`. Si el resultado es negativo, el CHECK aborta toda la transacción.
- `bloquear_stock(variante, sucursal)` (SECURITY DEFINER): bloquea la fila de stock (`FOR UPDATE`) antes de una salida, ajuste o traspaso, para que dos salidas simultáneas no dejen stock negativo.
- Auditoría: `crear`, `editar` (el cambio de precio de compra se marca sin montos), `desactivar`, `reactivar`, `exportar` sobre `producto`, `categoria`, `catalogo_valor`, `proveedor`, y `carga_masiva` sobre `inventario`. Los movimientos ya son su propio registro.

### 3.15 Consulta clínica (V007, H6)
Decisiones C6–C14 de `docs/requisitos-nalux.md` (Roger, 06/12/2026, pendientes de validar con la dueña). Todas las tablas con `organizacion_id`, RLS y FK compuestas `(organizacion_id, id)`.
- Tipos: `estado_consulta` (borrador, cerrada), `ojo_clinico` (od, oi, ao), `tipo_refraccion` (anterior, autorrefractometria, final), `origen_medida` (consulta, receta_externa).
- `consultas`: paciente, sucursal (la activa al crearla), `profesional_id` (quien la abrió), `fecha_hora`, `motivo` (obligatorio), `diagnostico`, `tratamiento`, `control`, `estado`, `cerrada_en`, `cerrada_por` (`ck_consultas_cierre`: los dos solo si está cerrada).
- `consulta_antecedentes` (PK `organizacion_id, consulta_id`): oculares, sistémicos, farmacológicos y familiares, **por consulta** (C7); al crear se copian los de la última consulta del paciente.
- `consulta_valores`: evaluaciones como filas `(seccion, campo, ojo, valor)` con `UNIQUE NULLS NOT DISTINCT` (C6). La lista de secciones y campos está en `backend/src/clinica/formulario.ts` (agudeza visual, lámpara de hendidura, fondo de ojo, motilidad, evaluación pupilar, queratometría y presión intraocular, esta última solo si la óptica la activa, C12). Sumar campos o mostrar AO (C8) no exige migración.
- `consulta_refracciones` (PK `organizacion_id, consulta_id, tipo`): esfera y cilindro `numeric(5,2)`, eje `smallint` por ojo; DIP por ojo y total opcional `numeric(4,1)`, ADD por ojo (C9); `ck_refracciones_dip_add`: DIP y ADD solo en la final. Al crear, la "anterior" se copia de la final de la última consulta cerrada.
- `consulta_notas`: texto, usuario y fecha; solo INSERT (las aclaraciones de una consulta cerrada, C10).
- `consulta_adjuntos`: fotos JPG/PNG/WebP de hasta 5 MB guardadas en `ARCHIVOS_DIR` (fuera de la base y de git, C11); la `ruta` relativa (`organizacion/consulta/uuid.ext`) la genera el backend y un CHECK impide caracteres de ruta. Se quitan con `activo = false`; el archivo se conserva.
- `medidas`: refracción final del paciente (mismas columnas numéricas). Origen `consulta` (se crea al cerrar si la final tiene datos; única por consulta) o `receta_externa` (pantalla en H7, ver 3.16). La usarán el cotizador y la orden.
- Trigger `proteger_consulta_cerrada()` (SQLSTATE `NX002` → 409): una consulta cerrada no se actualiza, ni sus antecedentes, valores y refracciones se insertan o actualizan, ni sus fotos se modifican (sí se pueden agregar). Rige también para el dueño de la base.
- `nalux_app`: SELECT, INSERT y UPDATE en consultas, antecedentes, valores, refracciones y adjuntos; SELECT e INSERT en notas y medidas; nunca DELETE.
- Configuración clínica en `organizaciones.configuracion.clinica.presion_intraocular` (falso por defecto).
- Auditoría (sin valores clínicos): `crear`, `editar` (solo qué secciones tienen datos), `cerrar`, `agregar_nota`, `subir_adjunto`, `quitar_adjunto`, `ver_historia` (al abrir una consulta, entidad `consulta`, o el historial, entidad `paciente`), `ver_adjunto` e `imprimir_receta`.

### 3.16 Cotizador y receta externa (V008, H7)
Decisiones Q11–Q18 de `docs/requisitos-nalux.md` (pendientes de validar con la dueña). Tablas con `organizacion_id`, RLS y FK compuestas. La migración no trae materiales ni precios: los ejemplos ficticios están solo en `semillas/demo.sql`.
- Extensión `btree_gist` (de confianza; la crea el dueño de la base).
- `clasificaciones_cristal`: tipo (`tipo_clasificacion_cristal`: `tipo_lente`, `tratamiento`), nombre único por óptica y tipo sin tildes, `activo`.
- `materiales_cristal`: `codigo` solo dígitos (1–10), único por óptica (índice `text_pattern_ops`, sirve para buscar por prefijo), `nombre` (índice GIN trigram sobre `sin_tildes`), `tipo_lente_id` y `tratamiento_id` opcionales, `activo`, `creado_por`.
- `tarifas_cristal`: material, `esfera_desde/hasta` y `cilindro_desde/hasta` `numeric(5,2)` (CHECK desde ≤ hasta), `precio numeric(10,2) ≥ 0`, `vigente_desde` (por defecto hoy) y `vigente_hasta` opcional, `activo`. Restricción `ex_tarifas_solapadas` EXCLUDE USING gist: dos tarifas **activas** del mismo material no se solapan en `numrange(esfera,'[]')`, `numrange(cilindro,'[]')` y `daterange(vigencia,'[]')` a la vez (SQLSTATE 23P01 → 409).
- `medidas` (cambia): `fecha_receta date` (obligatoria si el origen es `receta_externa`, `ck_medidas_receta`), `emitida_por`, `activo` (anulación) e índice `ix_medidas_ultima (organizacion_id, paciente_id, fecha DESC) WHERE activo`. Una receta externa guarda `fecha` = fecha de la receta a mediodía de La Paz, para ordenar "la última medida".
- `nalux_app`: SELECT, INSERT y UPDATE en las tres tablas nuevas; en `medidas` solo `UPDATE (activo)`; nunca DELETE.
- Regla del total en `organizaciones.configuracion.cotizador.regla_total` (`null` por defecto; única opción: `suma_ojos`).
- Auditoría: `crear`, `editar`, `desactivar`, `reactivar` (entidades `material_cristal`, `tarifa_cristal`, `clasificacion_cristal`), `carga_masiva` (entidad `cotizador`), `usar_medida` (entidad `paciente`), `registrar_receta_externa` (entidad `paciente`, sin valores) y `anular_medida` (entidad `medida`).

### 3.17 Ventas y pagos (V009, H8 parte A)
Decisiones V7–V14 de `docs/requisitos-nalux.md` (pendientes de validar con la dueña). Tablas con `organizacion_id`, RLS y FK compuestas. La migración no trae medios de pago: los de ejemplo están solo en `semillas/demo.sql`.
- `medios_pago`: catálogo editable, nombre único por óptica sin tildes, `activo`.
- `ventas`: `numero` único por óptica (contador `nro_venta` + `configuracion.ventas.prefijo_numero`), `sucursal_id`, `paciente_id` opcional, `vendedor_id` (usuario de la sesión), `total numeric(12,2)`, `estado` (`vigente`/`anulada`) con `motivo_anulacion`, `anulada_en` y `anulada_por` (CHECK de coherencia). Trigger `proteger_venta_anulada()`: una anulada no cambia (SQLSTATE `NX003`).
- `venta_lineas`: `tipo` (`tipo_linea_venta`: `producto`, `por_pedido`, `cristal`, `servicio`), `variante_id` (producto y por pedido), `material_id` + `tarifa_id` + `ojo` (OD/OI) + `esfera`/`cilindro`/`eje` copiados + `medida_id` opcional (cristal, una línea por ojo), `descripcion`, `cantidad`, `precio_unitario`, `subtotal` (columna generada). Restricciones diferidas `tg_ventas_total` y `tg_venta_lineas_total` (`comprobar_total_venta()`): la venta tiene al menos una línea y su total es la suma de sus subtotales (`NX005`); como `nalux_app` no puede cambiar el total, una línea agregada después tampoco pasa.
- `pagos`: `tipo` (`tipo_pago`: `pago` > 0, `reversion` < 0 con `pago_revertido_id`, único), `sucursal_id` (donde se cobró: la caja de H9), `usuario_id`, `medio_pago_id`, `monto`, `creado_en` con `clock_timestamp()` (orden real dentro de una transacción). Trigger `validar_pago()` (SECURITY DEFINER): bloquea la venta, rechaza pagar una anulada (`NX003`), pagar más que el total (`NX004`) y una reversión que no sea el monto exacto de un pago de la misma venta.
- `movimientos_stock` (cambia): `venta_id` opcional. Vender = `salida` con la venta; anular = `entrada` con la venta en la sucursal de la venta.
- `nalux_app`: SELECT, INSERT y UPDATE en `medios_pago`; en `ventas` SELECT, INSERT y `UPDATE (estado, motivo_anulacion, anulada_en, anulada_por)`; en `venta_lineas` y `pagos` solo SELECT e INSERT; nunca DELETE.
- Permiso nuevo `ventas.administrar` (catálogo de medios de pago). Ninguna plantilla lo marca.
- H9 (caja): cada fila de `pagos` (ingreso si es `pago`, egreso si es `reversion`) generará su movimiento de caja en la misma transacción.
- Auditoría: `crear`, `registrar_pago` y `anular` (entidad `venta`; montos, sin datos del paciente); `crear`, `editar`, `desactivar`, `reactivar` (entidad `medio_pago`).

### 3.18 Órdenes de trabajo (V010, H8 parte B)
Decisiones V15–V20 de `docs/requisitos-nalux.md` (pendientes de validar con la dueña). Tablas con `organizacion_id`, RLS y FK compuestas. La migración no trae etapas: las de ejemplo están solo en `semillas/demo.sql`.
- `etapas_orden`: catálogo editable, `nombre` único por óptica sin tildes, `posicion` (orden de la lista), `cierra_orden`, `activo`.
- `ordenes_trabajo`: `numero` único por óptica (contador `nro_orden` + `configuracion.ventas.prefijo_orden`), `venta_id` **único** (una orden por venta), `sucursal_id` y `paciente_id` copiados de la venta, `medida_id` opcional, graduación copiada (`esfera`/`cilindro`/`eje`/`add`/`dip` por ojo y `dip_total`, sin rangos), datos del laboratorio (`laboratorio`, `montura`, `indicaciones`, `fecha_prometida`), `etapa_actual_id` y `etapa_actualizada_en`, `creado_por`. Trigger `proteger_orden_anulada()`: los datos del laboratorio de una venta anulada no cambian (`NX003`).
- `orden_etapas_historial`: solo se inserta (`orden_id`, `etapa_id`, `usuario_id`, `nota`, `creado_en` con `clock_timestamp()`). Trigger `registrar_etapa_orden()` (SECURITY DEFINER): bloquea la orden, rechaza una venta anulada (`NX003`) y una etapa inactiva (`NX006`) y actualiza la etapa actual de la orden.
- `nalux_app`: SELECT, INSERT y UPDATE en `etapas_orden`; en `ordenes_trabajo` SELECT, INSERT y `UPDATE (laboratorio, montura, indicaciones, fecha_prometida)` (la graduación y la etapa actual no se tocan desde la API); en el historial SELECT e INSERT; nunca DELETE.
- Auditoría: `crear`, `editar` (cambios de los datos del laboratorio), `cambiar_etapa` (entidad `orden`); `crear`, `editar`, `desactivar`, `reactivar`, `mover` (entidad `etapa_orden`); `ver_ordenes_pagos` (entidad `paciente`, al abrir la pestaña, porque muestra la graduación).

### 3.19 Caja (V011, H9)
Decisiones K1–K7 de `docs/requisitos-nalux.md`. Tablas con `organizacion_id`, RLS y FK compuestas. La migración no trae tipos de egreso: los de ejemplo están solo en `semillas/demo.sql`.
- `tipos_egreso`: catálogo editable, `nombre` único por óptica sin tildes, `activo`.
- `movimientos_caja`: `sucursal_id`, `usuario_id`, `tipo` (`ingreso`/`egreso`), `origen` (`pago`, `reversion`, `egreso_manual`), `monto` siempre positivo (el signo lo da el tipo), `medio_pago_id`; `pago_id` (único) y `venta_id` para los de una venta; `tipo_egreso_id`, `descripcion`, `comprobante_numero` y archivo (`comprobante_ruta`, `comprobante_tipo`, `comprobante_nombre`, en `ARCHIVOS_DIR/<organización>/caja/`) para los manuales; `motivo_anulacion`, `anulado_en`, `anulado_por` (solo egresos manuales, K6); `creado_en` con `clock_timestamp()`. Una restricción CHECK exige los campos de cada origen.
- Trigger `registrar_pago_en_caja()` (AFTER INSERT ON `pagos`, SECURITY DEFINER): cada pago genera su ingreso y cada reversión su egreso, con la sucursal, el usuario y el medio de la fila de `pagos` (K5). Así ningún camino de la API puede olvidarlo, y si el pago falla no queda movimiento. La migración pasó a caja los pagos que ya existían.
- Trigger `proteger_movimiento_caja()`: un movimiento de origen `pago` o `reversion` insertado fuera del trigger anterior → `NX007`; cambiar un movimiento ya anulado o de una venta → `NX008`.
- Permiso nuevo `caja.administrar` (catálogo de tipos de egreso). Los de V001: `caja.ver_propia`, `caja.ver_sucursal`, `caja.registrar_egreso`.
- `nalux_app`: SELECT, INSERT y UPDATE en `tipos_egreso`; en `movimientos_caja` SELECT, INSERT y `UPDATE (motivo_anulacion, anulado_en, anulado_por)`; nunca DELETE.
- Auditoría: `registrar_egreso`, `anular_egreso` (entidad `movimiento_caja`); `exportar` (entidad `caja`); `crear`, `editar`, `desactivar`, `reactivar` (entidad `tipo_egreso`). Los ingresos de los pagos quedan auditados por la venta (`registrar_pago`, `anular`).
- **Pendiente (sin implementar):** apertura, cierre y arqueo. Diseño propuesto: `sesiones_caja` (sucursal, usuario, abierta en/por, monto inicial, cerrada en/por, observación), `arqueos_caja` (por sesión y medio: esperado, contado, diferencia) y, después, `movimientos_caja.sesion_caja_id`. Depende de las preguntas de la sección 6 de los requisitos.

### 3.20 Inicio y reportes (V012, H10)
Decisiones E1–E5 de `docs/requisitos-nalux.md`. **Sin tablas nuevas**: los reportes agregan en SQL ventas, pagos, movimientos de caja, pacientes y stock, siempre dentro de la óptica (RLS) y, para quien no es administrador general, solo de sus sucursales (`usuario_sucursales`).
- V012 solo crea índices: `pacientes (organizacion_id, creado_en)`, `ventas (organizacion_id, vendedor_id, creado_en)`, `venta_lineas (organizacion_id, variante_id)` y `(organizacion_id, material_id)` parciales, y `pagos (organizacion_id, creado_en)`.
- Fechas en días de La Paz: `creado_en >= (desde::timestamp AT TIME ZONE zona) AND creado_en < ((hasta + 1)::timestamp AT TIME ZONE zona)` (usa los índices); periodos con `generate_series` para mostrar en cero los que no tienen datos.
- Cuadre: ventas = `sum(ventas.total)` de las vigentes; cobrado = `sum(pagos.monto)` (las reversiones son negativas), que es igual a ingresos menos egresos de origen pago/reversión en `movimientos_caja`; la suma de las líneas por tipo es el total de ventas.
- `organizaciones.configuracion.reportes.categoria_monturas_id` (E2): categoría de la óptica, validada al guardar; `null` por defecto.
- Auditoría: `exportar` (entidad `reporte`, con el reporte, el formato y los filtros).

### 3.21 Web institucional y catálogo (V013, H12)
Decisiones W4–W8 de `docs/requisitos-nalux.md`. Tablas con `organizacion_id`, RLS y FK compuestas.
- `web_contenido`: una fila por óptica (`organizacion_id` es la clave), `contenido` jsonb validado por la API (`ContenidoWebDto`: heroe, servicios, catalogo, nosotros, contacto, mapa, horarios, redes, seo), `actualizado_en`, `actualizado_por`.
- `web_imagenes`: imágenes institucionales (`producto_id` NULL) o fotos de un producto; `ruta` en `ARCHIVOS_DIR/<organización>/web/`, `tipo_mime` (JPG/PNG/WebP, por firma), `tamano`, `texto_alternativo`, `posicion`, `activo`. Hasta 5 MB y 8 por producto (API). Se desactivan, no se borran.
- `productos` gana `publicado_web`, `nombre_web`, `descripcion_web` y `mostrar_precio_web` (índice parcial de los publicados).
- `promociones`: `titulo`, `descripcion`, `condiciones`, `vigente_desde`/`vigente_hasta` (fechas, CHECK hasta ≥ desde), `imagen_id` (institucional), `mostrar_cuenta_regresiva`, `activo`.
- **Web pública sin sesión:** la función `organizacion_web(slug)` (SECURITY DEFINER, solo ópticas activas) da el id de la óptica de `WEB_ORGANIZACION`; la API fija con él `app.organizacion_actual` y todo pasa por RLS como en el sistema. Solo se leen productos publicados y activos, sus variantes activas (precio solo con `mostrar_precio_web`), fotos de productos publicados, imágenes institucionales activas y promociones activas vigentes hoy (La Paz). Nunca costos, stock, códigos ni proveedores (prueba e2e).
- `nalux_app`: SELECT, INSERT y UPDATE en `web_contenido` y `promociones`; SELECT, INSERT y `UPDATE (texto_alternativo, posicion, activo)` en `web_imagenes`; EXECUTE en `organizacion_web`; nunca DELETE.
- Auditoría: `editar_contenido` (entidad `web`, solo qué secciones tienen datos), `subir_imagen`, `editar_imagen`, `quitar_imagen`, `ordenar_imagenes` (entidad `web_imagen`), `publicar`, `despublicar`, `editar_publicacion` (entidad `producto`), `crear`, `editar`, `desactivar`, `reactivar` (entidad `promocion`).
- **Respaldos:** las imágenes de la web están en `ARCHIVOS_DIR`, que ya entra en `respaldo.sh`.

### 3.22 Revisión general (V014, 10/12/2026)
Sin tablas nuevas (detalle en `docs/revision-general.md`).
- 13 índices para claves foráneas usadas en filtros y uniones (pagos por medio y usuario, caja por venta, medio y tipo de egreso, líneas por medida, consultas, órdenes y pacientes por sucursal, historial por etapa, movimientos de stock por usuario, vencimiento de sesiones y fecha de intentos).
- Las funciones de trigger ya no tienen EXECUTE para PUBLIC.
- `limpiar_tablas_sistema(dias_intentos = 30, dias_sesiones = 90)`: borra intentos de ingreso y sesiones cerradas o vencidas viejos. Solo el dueño (cron `despliegue/limpieza.sh`); `nalux_app` sin EXECUTE. La auditoría no se toca.
- **Orden de bloqueo** (regla para el código nuevo): quien bloquee varias filas de `stock` lo hace ordenado por id de variante y, en un traspaso, por id de sucursal. Así dos operaciones simultáneas nunca se interbloquean.

---

## 7. Preguntas que todavía afectan al núcleo

| # | Pregunta | Afecta a |
|---|---|---|
| N1 | ¿Un usuario puede trabajar en varias sucursales? | `usuario_sucursales` (el diseño ya soporta ambos casos) |
| N2 | ¿Los pacientes se comparten entre todas las sucursales? | Supuesto actual: sí, el paciente es de la óptica |
| N3 | ¿El C.I. es obligatorio? ¿Qué hacer con menores? | Restricción de `pacientes.ci` |
| N4 | ¿Formato del Nº HC? ¿Lo tienen también los externos? | `nro_historia` y contadores |
| N5 | ¿La campaña tiene stock y caja propios? | Supuesto actual: sí, como cualquier sucursal |
| N6 | ¿Qué otros datos de afiliación piden? ("y demás") | Columnas de `pacientes` |
| N7 | ¿El administrador de sucursal ve la caja de su sucursal? | Plantilla de permisos |

---

## 8. Construcción paso a paso

| Paso | Contenido | Verificación |
|---|---|---|
| 1 | Conectar NestJS a PostgreSQL con TypeORM, `synchronize` desactivado, primera migración vacía | `pnpm dev:backend` arranca y `/api/salud` responde con estado de la base |
| 2 | Migración del núcleo: tablas 3.1–3.10, índices, RLS y catálogo de permisos | Migración corre y se revierte limpia |
| 3 | Datos de prueba: dos ópticas ficticias, sucursales, usuarios y pacientes inventados | Script de seed reproducible |
| 4 | Login con correo o usuario y contraseña, sesión en el servidor, límite de intentos, auditoría, `GET /api/sesion` (hecho, H1) | Prueba de acceso, cierre, bloqueo y aislamiento entre ópticas |
| 5 | Pacientes: listar, buscar, crear, ver ficha (conectado a la pantalla que ya existe) | Pruebas de permisos y de aislamiento |
| 6 | Usuarios y permisos con casillas en Administración | Un vendedor no entra a lo que no tiene marcado |

Después del paso 6 se diseña el siguiente módulo (consulta clínica o inventario), según qué información entregue primero la dueña.
