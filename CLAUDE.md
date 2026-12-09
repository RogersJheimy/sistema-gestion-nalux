# CLAUDE.md · Sistema NALUX

Sistema web de gestión para **Óptica NALUX** (La Paz, Bolivia), pensado como producto reutilizable para otras ópticas.
Desarrollador único: Roger. Idioma del proyecto: **español** (código de dominio, tablas, comentarios, textos de pantalla y mensajes de commit).

## Estructura (monorepo pnpm)

| Carpeta | Qué es | Puerto |
|---|---|---|
| `frontend/` | Next.js 15 (App Router) + TypeScript. Web institucional `/`, ingreso `/login`, sistema `/sistema/*` | 3000 |
| `backend/` | NestJS 11 + TypeORM + TypeScript. API REST con prefijo `/api` | 4000 |
| `database/` | Scripts SQL de PostgreSQL: `sql/00_crear_base_y_roles.sql`, `migraciones/V###__nombre.sql` (+ `.down.sql`), `semillas/demo.sql`, ejecutor `scripts/db.mjs` | 5432 |
| `docs/` | `requisitos-nalux.md` (requisitos con minutos del audio y preguntas abiertas) y `modelo-datos-nucleo.md` (modelo del dominio y diseño del núcleo) | |

## Reglas que no se rompen

1. **Solo pnpm.** Nunca npm ni yarn.
2. **No inventar reglas de negocio.** Campos clínicos, fórmulas y tarifas del cotizador, estados de órdenes, políticas de caja, anticipos, comisiones: si no están en `docs/requisitos-nalux.md` como confirmados [C], se dejan como pregunta y no se implementan por suposición.
3. **Solo datos ficticios** en código, semillas y pruebas. Nunca datos reales de pacientes ni de NALUX.
4. **Separación por organización (óptica) en cada flujo:**
   - Toda tabla de negocio tiene `organizacion_id` y Row Level Security.
   - El backend se conecta como `nalux_app` (sin privilegios sobre el esquema) y en cada petición, dentro de una transacción, ejecuta `SET LOCAL app.organizacion_actual = '<uuid>'`. Sin eso, la base no devuelve filas.
   - La organización sale **siempre de la sesión del usuario**, nunca del cuerpo, la URL ni los encabezados enviados por el cliente.
   - Relaciones con claves foráneas compuestas `(organizacion_id, id)`.
   - Cada flujo nuevo incluye una prueba: un usuario de la óptica B no puede leer, contar ni editar datos de la óptica A.
5. **Base de datos solo por migraciones SQL.** Una migración aplicada no se edita: los cambios van en `V00N__nueva.sql` con su `.down.sql`. Se ejecutan con el usuario dueño `nalux`. En TypeORM, `synchronize` siempre en `false`.
6. **Datos clínicos separados** de los datos personales del paciente, con permiso propio (`clinica.ver`) y registro en `auditoria`.
7. **Permisos:** catálogo fijo en la tabla `permisos`; cada usuario tiene sus permisos en `usuario_permisos` (casillas que marca la administradora); `roles_plantilla` solo premarca. `es_administrador_general` lo puede todo. Los costos (precio de compra) solo con `inventario.ver_costos`.
8. **Nada se borra físicamente** (pacientes, usuarios): se desactiva con `activo = false`.
9. **Entregas verticales pequeñas:** cada tarea conecta interfaz, API y base de datos, con su verificación.

## Comandos

```bash
pnpm install
pnpm dev:frontend            # http://localhost:3000
pnpm dev:backend             # http://localhost:4000/api/salud → "baseDatos": "ok"
pnpm db:migrar | db:estado | db:revertir | db:semilla
pnpm db:crear-organizacion       # óptica real con su administradora (producción; ver docs/despliegue.md)
pnpm db:semilla-demo [-- --rehacer]  # "Óptica Demo" para mostrar a la dueña (solo _dev; ver docs/guion-demo.md)
pnpm typecheck
pnpm build
pnpm test:e2e                    # reinicia nalux_test (revierte, migra, siembra) y corre las pruebas e2e
pnpm --filter backend test:e2e:solo   # solo las pruebas, sin reiniciar nalux_test
```

**Regla para compilar (Roger, 06/12/2026):** antes de `pnpm build`, **detén los servidores de frontend y backend** (los del panel de vista previa: `preview_stop`, o los que estén en una terminal) y **vuelve a levantarlos al terminar** (`.claude/launch.json`: `backend` y `frontend`). Motivo: `pnpm build` sobrescribe `frontend/.next` y `backend/dist`; con `next dev` corriendo, después responde 500 "Cannot find module". Si los servidores los levantó otra sesión y no puedes detenerlos, avisa a Roger antes de compilar.

Configuración: `database/.env` (usuario dueño `nalux`) y `backend/.env` (usuario `nalux_app`), copiados desde sus `.env.example`. PostgreSQL local instalado en Windows (sin Docker).

**Base de pruebas `nalux_test` (H4):** las pruebas e2e nunca tocan `nalux_dev`. Se crea una vez como postgres: `psql -U postgres -f database/sql/01_crear_base_pruebas.sql`. Jest fija `DB_NAME=nalux_test` (`backend/test/entorno-pruebas.ts`); `db.mjs --pruebas` solo acepta bases que terminan en `_test` y es el único modo que permite `reiniciar`. Otro nombre: `DB_NAME_PRUEBAS` en el entorno.

## Verificar antes de cerrar una tarea

- `pnpm typecheck` y `pnpm build` sin errores.
- Si hubo migración: `pnpm db:migrar`, luego `pnpm db:revertir` y `pnpm db:migrar` otra vez (debe ir y volver limpia).
- Prueba de aislamiento entre las dos ópticas de demostración.
- Al terminar, informar: **qué cambió, qué comandos se ejecutaron y con qué resultado, y qué queda pendiente**. No afirmar que algo funciona sin haberlo ejecutado.

## Datos de prueba (semillas/demo.sql)

- Óptica Demo Norte `a0000000-0000-4000-8000-000000000001`: Sucursal Central, Campaña Demo Enero (vigente), Campaña Demo Pasada (terminada: no aparece en el selector); `admin@demo-norte.test` / `admin.norte` (administradora general), `vendedora@demo-norte.test` / `vendedora.norte` (plantilla Vendedor), `clinico@demo-norte.test` / `clinico.norte` (plantilla Clínico: ve pacientes, no los crea ni edita), `inactivo@demo-norte.test` (desactivado, para pruebas), `bloqueo.norte` (sin permisos; reservado a las pruebas automáticas de bloqueo y de 403: no usar a mano); 6 pacientes (5 activos y "Rosa Inactiva"; "José Ángel Vargas Tórrez" tiene tildes y está registrado en la campaña pasada).
- Consultas clínicas (H6, Norte): una cerrada de Ana Prueba con medida (`…e1`) y un borrador de Luis Ejemplo abierto por `clinico.norte` (`…e2`). Sur: una cerrada (`b…e1`). Valores clínicos ficticios.
- Óptica Demo Sur `b0000000-0000-4000-8000-000000000001`: Sucursal Única; `admin@demo-sur.test` / `admin.sur`; 1 paciente.
- Nombres de usuario con la convención `nombre.optica` (ver abajo).
- Contraseña de desarrollo de todos: `Demo-2026!` (hash argon2id en la semilla).

## Estado y siguiente paso

Hecho: esqueleto visual del frontend (paleta negro #0A0A0A, dorado #D0AD5C, blanco; Cinzel + Inter), backend conectado a PostgreSQL, migración V001 del núcleo con RLS, semillas.
Hecho (06/12/2026): login y contexto de organización por petición.
- V002: `usuarios.nombre_usuario` (opcional, único global, sin "@") y función `buscar_usuario_para_ingreso` (SECURITY DEFINER).
- Backend: `src/auth` (ingresar, salir, sesión; JWT de 8 h en cookie httpOnly `nalux_sesion`), `SesionGuard` global (`@Publico()` para excepciones), `@RequierePermiso(...)`, `src/contexto` (`BaseDatosService.manager()` da el EntityManager de la transacción de la petición con `app.organizacion_actual` fijado). La API no arranca si se conecta con un rol que se salta RLS.
- Pruebas: `pnpm --filter backend test:e2e` (requiere `db:migrar` y `db:semilla`).
- Frontend: `/login` conectado; `/api/*` se reenvía a la API (next.config.mjs); `middleware.ts` protege `/sistema`.

Hecho (06/12/2026): **H1, cierre del login**. Decisiones **confirmadas por Roger (06/12/2026)**: convención de nombre de usuario, intentos fallidos guardados en la base, "Salir" cierra solo esa sesión, el administrador general ve todas las sucursales de su óptica, 5 fallos por cuenta y 50 por IP en 15 minutos.
- **Nombre de usuario:** `usuarios.nombre_usuario` es opcional, único en todo el sistema (citext), sin "@", de 3 a 40 caracteres `[A-Za-z0-9._-]` (lo impone V002). **Convención:** `nombre.optica` (`admin.norte`, `vendedora.norte`, `admin.sur`). La convención no la impone la base: la aplicará la pantalla de usuarios (H4).
- V003: tabla `sesiones` (RLS; `nalux_app` sin DELETE) y tabla de sistema `intentos_ingreso` (sin `organizacion_id`, excepción documentada; `nalux_app` no tiene privilegios sobre ella y solo usa las funciones SECURITY DEFINER `estado_bloqueo_ingreso` y `registrar_intento_ingreso`).
- Sesión: el JWT (8 h, cookie `nalux_sesion` httpOnly, SameSite=Lax, Secure con `NODE_ENV=production`) lleva `sid`; `SesionGuard` exige que esa fila de `sesiones` siga abierta y sin vencer. `POST /api/auth/salir` la cierra (`cerrada_en`): la cookie copiada deja de servir. Cierra solo la sesión de ese navegador.
- Bloqueo: 5 fallos por cuenta (correo y usuario de la misma cuenta suman juntos; un ingreso exitoso reinicia) o 50 fallos por IP en 15 minutos (alto a propósito: en la óptica todos salen por la misma IP) → 429 "Demasiados intentos fallidos…" sin verificar la contraseña. Configurable con `INGRESO_*` en `backend/.env`. Un identificador inexistente se bloquea igual (no delata si existe).
- IP real del cliente: `TRUST_PROXY` (por defecto `loopback`, Next.js local). En producción debe apuntar solo al proxy propio.
- Auditoría: `ingresar`, `salir` e `ingreso_fallido` (motivo `contrasena`, `inactivo` o `bloqueado`; con IP). Los fallos de identificadores inexistentes solo quedan en `intentos_ingreso` (sin óptica).
- `GET /api/sesion` (reemplaza a `/api/auth/yo`): usuario, óptica, sucursales, permisos efectivos y `expiraEn`. El administrador general recibe el catálogo completo de permisos y todas las sucursales activas de su óptica.
- Validación global (`ValidationPipe` en `configurar-app.ts`): DTO con class-validator, campos no declarados rechazados, respuesta `{ message, errores: [{ campo, mensajes }] }` en español. En un DTO, los decoradores se evalúan de abajo hacia arriba: `@IsString` va al final.
- `backend/.env` y `database/.env` están en `.gitignore` y nunca se subieron (comprobado con `git log --all`).

Hecho (06/12/2026): **H2, estructura del sistema** (sin migración nueva).
- Backend: `PATCH /api/sesion/preferencias` (`{ tema?, menuReducido? }`, solo el propio usuario, en `usuarios.preferencias`). `GET /api/sesion` devuelve `preferencias: { tema, menuReducido }` y solo sucursales **vigentes** (`auth/sucursales.ts`).
- Sucursal activa: encabezado `X-Sucursal-Id`, validado por `SucursalGuard` (global, después de `PermisosGuard`) → `peticion.sesion.sucursalId`; 400 si no es uuid, 403 si no es del usuario o no está vigente. `@RequiereSucursal()` la hace obligatoria (usar en caja y ventas).
- Permisos: `@RequierePermiso(...)` exige todos; `@RequiereAlgunPermiso(...)` exige al menos uno. 403 "No tienes permiso para realizar esta acción".
- Listados: `ConsultaPaginadaDto` + `paginar()` en `src/comun/paginacion.ts` (lista blanca de orden, `patronContiene()` para ILIKE). Primer uso: `GET /api/pacientes` (`pacientes.ver`, solo lectura; el resto de pacientes es H3).
- `ZONA_HORARIA` en `backend/.env` (por defecto America/La_Paz): define "hoy" para la vigencia de campañas.
- Frontend: `lib/api.ts` es el ÚNICO cliente HTTP (agrega `X-Sucursal-Id`, 401 → `/login?volver=…`, errores como `ErrorApi` con `porCampo()`). `SesionProvider` + `useSesion()` (sesión, `puede(...)`, sucursal activa, tema, menú). Tema con variables CSS semánticas (`--fondo`, `--superficie`, `--texto`…; el oscuro se redefine en `html[data-tema="oscuro"] .sistema`); los componentes nuevos usan solo esas variables. `lib/modulos.ts`: cada módulo con `permisos` (basta uno) e `icono`; `EstructuraSistema` muestra "Sin acceso" si la ruta no está permitida.
- Componentes en `components/ui/`: `TablaDatos`, `Formulario` (`useFormulario`, `Campo`, `ErrorFormulario`), `ModalConfirmacion`, `Avisos` (`useAvisos`), `Estados` (carga, vacío, error), `Insignia`, `BotonExportar`. Iconos SVG propios en `components/Iconos.tsx`. Guía visual: `/sistema/componentes` (solo administrador general, fuera del menú).
- Semilla: "Campaña Demo Pasada" (Norte, `…b3`, junio de 2026) para probar la vigencia. Pruebas H2 en `backend/test/estructura.e2e-spec.ts`.
- `.claude/launch.json` con `backend` y `frontend` para levantar los servidores desde el panel de vista previa.

Hecho (06/12/2026): **H3, pacientes completo**. Decisiones de Roger (06/12/2026), pendientes de validar con la dueña: ver P6–P11 en `docs/requisitos-nalux.md`.
- V004: extensiones `unaccent` y `pg_trgm`, función `sin_tildes()` (IMMUTABLE) con índice GIN trigram para buscar sin tildes ni mayúsculas, índice `(organizacion_id, fecha_nacimiento)` para duplicados y función `siguiente_contador(clave)` (numeración por óptica en `contadores`, preparada para el Nº HC, todavía sin uso). La tabla `pacientes` no cambió. `nalux_app` solo recibió EXECUTE sobre las dos funciones (sigue sin DELETE).
- API `/api/pacientes`: listado con `busqueda` (cada palabra debe aparecer, en cualquier orden), `tipo`, `sucursalId`, `estado` (activos por defecto / inactivos / todos) y `edad` calculada con la fecha de La Paz; `GET /filtros`; `GET /posibles-duplicados`; `GET /:id` (ficha); `POST` (con `@RequiereSucursal`: la sucursal activa es la de registro); `PATCH /:id` (se envían todos los datos; se audita `{campo: {antes, despues}}` solo de lo que cambió); `PATCH /:id/estado` (desactivar/reactivar con `pacientes.editar`); `GET /exportar?formato=xlsx|pdf` (mismos filtros, tope 5.000 filas, auditado). Un id que no es uuid o es de otra óptica → 404.
- Duplicados: C.I. o Nº HC repetidos → 409 siempre; nombre + apellidos (sin tildes) + fecha de nacimiento → 409 `motivo: "nombre_fecha"` salvo `confirmarDuplicado: true`. El C.I. se guarda recortado y en mayúsculas.
- Auditoría de pacientes: `crear`, `editar`, `desactivar`, `reactivar`, `exportar` (entidad `paciente`). Helpers comunes: `comun/auditoria.ts`, `comun/contadores.ts`, `comun/exportacion.ts` (Excel con exceljs y PDF con pdfkit, reutilizable en H5/H9/H10). pdfkit queda en `~0.20`: la 0.21 usa fontkit 3 (solo ESM) y Jest no lo carga.
- Frontend: `/sistema/pacientes` (filtros, enlace a la ficha, Nuevo y Exportar), `/nuevo`, `/[id]` (ficha con pestañas Datos, Historia clínica —solo con `clinica.ver`— y Órdenes y pagos —solo con `ventas.ver`—, ambas "Disponible cuando se active el módulo") y `/[id]/editar`. `components/pacientes/FormularioPaciente.tsx` (aviso de duplicados mientras se escribe y modal "Registrar de todos modos"). `lib/api.ts`: `ErrorApi.datos` (cuerpo del error) y `api.descargar()` para archivos. `TablaDatos` acepta `alBuscar`.
- Pruebas: `backend/test/pacientes.e2e-spec.ts`; borra al final, con el usuario dueño, los pacientes que crea (las otras pruebas cuentan los de la semilla). Total e2e: 88.

Hecho (06/12/2026): **H4, administración**. Decisiones de Roger (06/12/2026): U7–U11 en `docs/requisitos-nalux.md`.
- V005: `roles_plantilla.activo`; logo en `organizaciones` (bytea ≤ 512 KB, PNG/JPEG/WebP); RLS de solo lectura en `organizaciones` y funciones SECURITY DEFINER `actualizar_organizacion_actual` y `guardar_logo_organizacion_actual` (solo la propia fila); permiso `auditoria.ver`; índice de auditoría por usuario.
- Backend `src/administracion`: `/api/permisos`, `/api/usuarios` (CRUD, `/estado`, `/contrasena`), `/api/plantillas`, `/api/sucursales`, `/api/organizacion` (+ `/logo`), `/api/auditoria` (+ `/filtros`). Sin escalada (U7): quien no es administrador general solo otorga permisos que tiene y solo restablece la contraseña de usuarios cuyos permisos tiene él también. Desactivar o restablecer la contraseña cierra las sesiones de esa persona. Comunes nuevos: `comun/errores.ts` (`conUnicidad` → 409), `comun/limpieza.ts`, `comun/estado.dto.ts`.
- Frontend `/sistema/administracion/*`: usuarios (plantilla que premarca casillas, casillas en gris que no se pueden otorgar), plantillas, sucursales y campañas, configuración con logo, auditoría con filtros. `api.subir()` para archivos; `recargarSesion()` en `useSesion()`.
- Pruebas: `backend/test/administracion.e2e-spec.ts`; todas las e2e corren en `nalux_test`.

Hecho (06/12/2026): **H5, inventario**. Decisiones de Roger (06/12/2026): I9–I16 en `docs/requisitos-nalux.md`; modelo en `docs/modelo-datos-nucleo.md` 3.14.
- V006: catálogos por óptica (`categorias` con `controla_stock`, `catalogo_valores` con enum `tipo_catalogo`, `proveedores`), `productos` (modelo) y `variantes` (color/talla, `codigo_interno`, `codigo_barras`, precios, `stock_minimo`), `stock` por variante y sucursal (CHECK ≥ 0) y `movimientos_stock`. **El stock solo cambia con un INSERT en `movimientos_stock`**: el trigger `aplicar_movimiento_stock()` actualiza `stock` (nalux_app solo tiene SELECT sobre `stock`; sobre movimientos, SELECT e INSERT). `bloquear_stock()` bloquea la fila antes de salidas, ajustes y traspasos. Categoría "por pedido" → SQLSTATE `NX001`.
- Código interno: `contadores.codigo_interno` + `configuracion.prefijo_codigos` de la óptica (`NT-`/`SR-` en la semilla; se edita en Configuración). Sin stock negativo; ajuste = cantidad contada; traspaso = dos filas con el mismo `traspaso_id`.
- Backend `src/inventario`: `/api/inventario` (listado por variante, `exportar`, `opciones` —incluye sucursales de la óptica—, `codigo/:codigo` para el lector), `productos` (POST/PATCH con TODAS las variantes; no se quitan, se desactivan), `movimientos` (POST con `@RequiereSucursal`), `categorias`, `valores`, `proveedores`, `carga/plantilla|validar|confirmar` (2 MB, 2.000 filas, todo o nada). `comun/permisos.ts`: `tienePermiso()` (usar en lugar de `sesion.permisos.includes`, el administrador general no trae la lista).
- **Costos**: sin `inventario.ver_costos` la API no envía ni acepta `precio_compra` (403 si se envía), y la exportación y la plantilla no tienen esa columna. La auditoría no guarda montos de costo.
- Validación: los errores de objetos anidados llegan aplanados (`campo: "variantes.0.precioVenta"`).
- Frontend `/sistema/inventario`: listado con filtros y lector de códigos, nuevo/editar con tabla de variantes, ficha con stock por sucursal y movimientos, `movimientos`, `catalogos`, `carga` y `etiquetas` (Code128 con jsbarcode; hoja A4 o una por etiqueta de 50 × 25 mm, provisional). `api.subir()` acepta campos extra.
- Pruebas: `backend/test/inventario.e2e-spec.ts`. Total e2e: 165.

Hecho (06/12/2026): **H6, consulta clínica v1**. Decisiones de Roger (06/12/2026): C6–C14 en `docs/requisitos-nalux.md`; modelo en `docs/modelo-datos-nucleo.md` 3.15.
- V007: `consultas` (borrador/cerrada, profesional que la abrió), `consulta_antecedentes` (por consulta), `consulta_valores` (evaluaciones como filas sección/campo/ojo/valor), `consulta_refracciones` (anterior, autorrefractometría y final, numéricas; DIP por ojo + total opcional y ADD por ojo solo en la final), `consulta_notas`, `consulta_adjuntos` y `medidas` (la final de cada consulta cerrada; origen `receta_externa` preparado sin pantalla). Trigger `proteger_consulta_cerrada()` → SQLSTATE `NX002` (409): una consulta cerrada y sus secciones no se tocan, ni siquiera como dueño. `nalux_app` sin DELETE.
- **Campos de las evaluaciones:** la única lista está en `backend/src/clinica/formulario.ts` (ficha impresa 2.1 + pupilar y queratometría del formulario digital 2.2). El frontend la recibe de `GET /api/clinica/formulario`. AO está admitido en la base pero no se muestra (C8). **Solo validación de formato, sin rangos ni pasos (C13)**: no inventar rangos.
- **Presión intraocular**: `organizaciones.configuracion.clinica.presion_intraocular` (falsa por defecto), casilla en Administración → Configuración. Desactivada, la API rechaza sus valores (400).
- Backend `src/clinica`: `GET /api/consultas` (sin motivo ni diagnóstico), `POST /api/consultas` (`@RequiereSucursal`; precarga antecedentes de la última consulta y la "anterior" con la final de la última cerrada), `GET/PATCH /api/consultas/:id` (el PATCH envía TODO el borrador: lo que no viene queda vacío), `POST /:id/cerrar` (genera la medida), `POST /:id/notas` (solo cerradas), `GET /:id/receta` (PDF A5 provisional), `POST /:id/adjuntos`, `GET /:id/adjuntos/:aid`, `PATCH /:id/adjuntos/:aid/estado` (quitar, solo en borrador) y `GET /api/pacientes/:id/historia`. Leer exige `clinica.ver`; escribir, además `clinica.registrar`. Respuestas con `Cache-Control: private, no-store`.
- **Borrador (C10):** solo lo editan y cierran quien lo abrió o la administradora general (403 para los demás); cerrada → 409 y solo notas.
- **Auditoría sin valores clínicos:** `crear`, `editar` (qué secciones tienen datos), `cerrar`, `agregar_nota`, `subir_adjunto`, `quitar_adjunto`, `ver_historia` (abrir una consulta o el historial del paciente), `ver_adjunto`, `imprimir_receta`.
- **Fotos (C11):** en `ARCHIVOS_DIR` (`backend/.env`; por defecto `../almacen`, en `.gitignore`), ruta `organizacion/consulta/uuid.ext` generada por el backend, JPG/PNG/WebP por firma, hasta 5 MB, servidas solo por la API. **Al publicar (H11), esa carpeta DEBE entrar en los respaldos junto con la base.** Las pruebas usan una carpeta temporal (`test/entorno-pruebas.ts`).
- Frontend: `/sistema/consulta-clinica` (listado con filtros), `/nueva` (buscar paciente o `?paciente=<id>` desde su ficha), `/[id]` (borrador en 5 pasos: motivo, antecedentes, evaluaciones, refracción, diagnóstico con fotos; cerrada o ajena en solo lectura con notas, fotos y "Imprimir receta"). Pestaña "Historia clínica" de la ficha del paciente (`components/clinica/HistoriaClinica.tsx`: consultas y medidas). `lib/clinica.ts`. Sin `clinica.ver` no aparece nada clínico (ni pestaña ni módulo).
- Pruebas: `backend/test/clinica.e2e-spec.ts` (permisos, precarga, formato, PIO, C10, cierre y trigger, notas, fotos, receta, auditoría de lectura y aislamiento Norte/Sur). Total e2e: 187.

Hecho (07/12/2026): **H7, cotizador y receta externa**. Decisiones de Roger (06–07/12/2026): Q11–Q18 en `docs/requisitos-nalux.md`; modelo en `docs/modelo-datos-nucleo.md` 3.16. **Ningún precio, material ni rango real en el código:** los de la semilla son ficticios ("(ejemplo)", "Material Demo …").
- V008: `btree_gist`; `clasificaciones_cristal` (tipo de lente / tratamiento), `materiales_cristal` (código solo dígitos, único por óptica) y `tarifas_cristal` (rangos cerrados de esfera y cilindro, precio por ojo, vigencia). **Restricción EXCLUDE `ex_tarifas_solapadas`**: dos tarifas activas del mismo material no se solapan (23P01 → 409; el servicio comprueba antes para decir con qué rango choca). `medidas` gana `fecha_receta`, `emitida_por` y `activo` (nalux_app solo `UPDATE (activo)`).
- Backend `src/cotizador`: `/api/cotizador/configuracion`, `cotizar` (`cotizador.usar`; esfera/cilindro vacíos = 0.00, el eje no cambia el precio), `medida-paciente/:id` (`cotizador.usar` + `pacientes.ver`: solo números, auditado `usar_medida`), `materiales` (búsqueda en el servidor; sin `administrar_tarifas` solo activos), `materiales/:id/tarifas`, `clasificaciones`, `opciones`, `carga/plantilla|validar|confirmar` (5 MB, 5.000 materiales, 50.000 tarifas; las tarifas activas de cada material de la hoja "Tarifas" se desactivan y se reemplazan; la vista previa dice cuántas de cuántos materiales). `comun/excel.ts` (`normalizar`, `textoCelda`, `pareceXlsx`) compartido con la carga de inventario. `comun/archivos.ts`: `filtroArchivoGrande(mensaje, campo)` responde en español el 413 de Multer (usado por logo, fotos y las dos cargas masivas).
- **Regla del total:** `organizaciones.configuracion.cotizador.regla_total` (`null` por defecto = solo precio por ojo + aviso; `suma_ojos` opcional), selector en Administración → Configuración. No fijar otra regla sin la dueña.
- **Receta externa:** `POST /api/pacientes/:id/medidas` (`clinica.ver` + `clinica.registrar`, paciente activo; fecha de la receta obligatoria y no futura) y `POST /api/medidas/:id/anular` (solo recetas externas; 409 para medidas de consulta). Auditoría `registrar_receta_externa` (sin valores) y `anular_medida`. "Última medida" = la activa más reciente por `fecha` (la de una receta es su fecha, a mediodía de La Paz).
- El cotizador **no guarda cotizaciones ni toca el inventario** (hay prueba). "Convertir en venta" deshabilitado hasta H8.
- Frontend `/sistema/cotizador` (cotizar, "Usar medida del paciente"), `/materiales`, `/materiales/[id]` (tabla de precios), `/clasificaciones`, `/carga`; `components/cotizador/` (`NavCotizador`, `Formularios`); `lib/cotizador.ts`. Historia clínica: botón "Registrar receta externa" (destacado en pacientes externos), `components/clinica/FormularioRecetaExterna.tsx`, y "Anular" en las recetas externas.
- Semilla Norte: clasificaciones `…321–324`, materiales `101` (`…301`, 3 tarifas), `102` (`…302`), `205` sin tarifas (`…303`); Sur: `101` (`b…301`); receta externa de María (`…331`).
- Pruebas: `backend/test/cotizador.e2e-spec.ts` (bordes, solapes en API, base y carga, vigencia, regla del total, carga de 4.000 materiales y búsqueda, inventario intacto, última medida, receta externa, aislamiento Norte/Sur). Total e2e: 218.

Hecho (08/12/2026): **H8 parte A, ventas y pagos**. Decisiones de Roger (08/12/2026): V7–V14 en `docs/requisitos-nalux.md`; modelo en `docs/modelo-datos-nucleo.md` 3.17.
- V009: `medios_pago` (catálogo editable), `ventas` (número = contador `nro_venta` + `configuracion.ventas.prefijo_numero`; solo se anula: `UPDATE` de las columnas de anulación; anulada → `NX003`), `venta_lineas` (producto, por_pedido, cristal —una línea por ojo con la medida copiada y `medida_id` opcional—, servicio; subtotal generado) y `pagos` (`pago` > 0 o `reversion` < 0 con `pago_revertido_id`; `clock_timestamp()`). La base garantiza: total = suma de las líneas (restricciones diferidas, `NX005`), sin pagar más que el total ni pagar una anulada (trigger `validar_pago()` con bloqueo de la venta, `NX004`/`NX003`). `movimientos_stock.venta_id`. Permiso nuevo `ventas.administrar`. `nalux_app` sin DELETE.
- **Precio fijo (V7, opción A):** el servidor pone el precio de productos (precio de venta de la variante) y cristales (tarifa vigente, mismo cálculo que `CotizadorService.cotizar`, exportado por `CotizadorModule`); solo el servicio lleva precio libre. Sin descuentos. Vender cristales exige además `cotizador.usar`.
- Backend `src/ventas`: `GET/POST /api/ventas` (POST con `@RequiereSucursal`; anticipo opcional en `pagos[]`), `GET /api/ventas/:id`, `POST /:id/pagos` (sucursal activa), `POST /:id/anular` (`ventas.anular`, motivo; devuelve el stock a la sucursal de la venta y revierte cada pago en la sucursal donde se cobró), `GET /api/ventas/opciones` y `/productos` (buscador con stock de la sucursal activa, sin costos), `/api/medios-pago` (CRUD + `/estado`, `ventas.administrar`). Quien no es administrador general ve solo las ventas de sus sucursales (`usuario_sucursales`). Auditoría `crear`, `registrar_pago`, `anular` (entidad `venta`) y del catálogo (`medio_pago`).
- Frontend `/sistema/ventas-ordenes` (listado con filtros de estado, saldo, sucursal y fechas), `/nueva` (paciente opcional, producto con lector de códigos, cristal con "Usar la última medida", servicio, anticipo en uno o varios medios; también `?paciente=<id>`), `/[id]` (detalle, pagos con reversiones, "Registrar pago", "Anular venta"). `/sistema/administracion/medios-pago`; prefijo del número de venta en Configuración. Cotizador: "Convertir en venta" deja el cristal en `sessionStorage` (`CLAVE_DESDE_COTIZADOR`, `lib/ventas.ts`) y abre la venta nueva; la cotización no se guarda.
- Semilla: medios de pago de ejemplo (Norte `…401–403`, Sur `b…401`) y una venta de Norte solo con cristales y anticipo (`…411`, número `000001`).
- Pruebas: `backend/test/ventas.e2e-spec.ts` (28). Total e2e: 246.
- H9: cada fila de `pagos` (ingreso si es `pago`, egreso si es `reversion`) debe generar su movimiento de caja en la misma transacción.

Hecho (08/12/2026): **H8 parte B, órdenes de trabajo**. Decisiones de Roger (08/12/2026): V15–V20 en `docs/requisitos-nalux.md`; modelo en `docs/modelo-datos-nucleo.md` 3.18.
- V010: `etapas_orden` (catálogo ordenado, `cierra_orden`), `ordenes_trabajo` (una por venta con cristales; graduación copiada; datos del laboratorio) y `orden_etapas_historial` (solo INSERT). El trigger `registrar_etapa_orden()` actualiza la etapa actual y rechaza venta anulada (`NX003`) y etapa inactiva (`NX006`). `nalux_app` solo puede cambiar los datos del laboratorio (`UPDATE` por columnas).
- La orden se crea dentro de `VentasService.crear` (`OrdenesService.crearParaVenta`): `dto.orden` sin cristales → 400. Con medida del paciente se copia la medida completa; si no, líneas + ADD/DIP de `dto.orden`. Número: contador `nro_orden` + `configuracion.ventas.prefijo_orden` (Configuración; guardar sin `prefijoOrden` lo conserva).
- Backend: `GET /api/ordenes` (estado `pendientes`/`cerradas`/`anuladas`/`todas`, etapa, sucursal, fechas, búsqueda), `GET /api/ordenes/opciones`, `GET/PATCH /api/ordenes/:id` (PATCH: datos del laboratorio, se envían todos), `POST /api/ordenes/:id/etapas` (`ventas.registrar`), `/api/etapas-orden` (CRUD, `/estado`, `/posicion` {arriba|abajo}; `ventas.administrar`), `GET /api/pacientes/:id/ordenes-pagos` (`ventas.ver` + `pacientes.ver`). Visibilidad por sucursal igual que ventas. `FichaVenta.orden = {id, numero} | null`.
- Frontend: sección "Orden de trabajo" en la venta nueva (solo con cristales), bloque de la orden en la ficha de la venta (`components/ventas/BloqueOrden.tsx`), pestañas Ventas / Órdenes de trabajo (`NavVentas`), `/sistema/ventas-ordenes/ordenes` y `/ordenes/[id]/imprimir` (A5 del navegador; formato **provisional** en `components/ventas/PlantillaOrden.tsx`), `/sistema/administracion/etapas-orden` y pestaña "Órdenes y pagos" del paciente (`OrdenesPagosPaciente`).
- Semilla: etapas Norte `…421–424` (la `…424` cierra) y Sur `b…421–422`; orden `…431` (número 000001) de la venta `…411`.
- Pruebas: `backend/test/ordenes.e2e-spec.ts` (19). Las ventas de `ventas.e2e-spec.ts` con cristales también crean orden y su limpieza las borra.

Hecho (08/12/2026): **H9, caja**. Decisiones de Roger (08/12/2026): K5–K7 en `docs/requisitos-nalux.md`; modelo en `docs/modelo-datos-nucleo.md` 3.19.
- V011: `tipos_egreso` (catálogo editable) y `movimientos_caja` (ingreso/egreso; origen `pago`, `reversion` o `egreso_manual`; monto siempre positivo). **Cada fila de `pagos` genera su movimiento en la misma transacción** con el trigger `registrar_pago_en_caja()`: el ingreso de un pago y el egreso de una reversión (anular la venta) a nombre de quien anula, en la sucursal del cobro (K5). Insertar a mano un movimiento de pago → `NX007`; cambiar uno anulado o de una venta → `NX008`. `nalux_app` solo puede `UPDATE` las columnas de anulación; sin DELETE. Permiso nuevo `caja.administrar`.
- Backend `src/caja`: `GET /api/caja/movimientos` y `/resumen` (`alcance` `propia` = lo que registró el usuario, con `caja.ver_propia`; `sucursal` = sus sucursales, todas para el administrador general, con `caja.ver_sucursal`; filtros de fechas, sucursal, usuario, medio, tipo y búsqueda; totales general, por medio, por usuario y por sucursal, sin anulados), `GET /api/caja/opciones`, `GET /api/caja/exportar`, `POST /api/caja/egresos` (`caja.registrar_egreso`, `@RequiereSucursal`, multipart con `comprobante` opcional JPG/PNG/WebP/PDF ≤ 5 MB en `ARCHIVOS_DIR/<org>/caja/`, o JSON sin archivo), `POST /api/caja/movimientos/:id/anular` (K6: motivo; propio o con `caja.ver_sucursal`; 409 si es de una venta o ya anulado), `GET /api/caja/movimientos/:id/comprobante`, `/api/tipos-egreso` (CRUD + `/estado`, `caja.administrar`). Auditoría `registrar_egreso`, `anular_egreso`, `exportar` (entidad `caja`) y del catálogo (`tipo_egreso`).
- **Apertura, cierre y arqueo: NO implementados**, pendientes de la dueña (diseño propuesto en el modelo 3.19).
- Frontend `/sistema/caja` (pestañas "Mi caja" / "Caja de la sucursal" según permisos, fechas de hoy por defecto, cifras y totales, tabla, exportar, "Registrar egreso", "Anular"), `/sistema/administracion/tipos-egreso`; `lib/caja.ts`. `.tabla-caja` con `position: relative` (el texto para lectores de pantalla de las columnas ordenables desbordaba la página).
- Semilla: tipos de egreso Norte `…441–442`, Sur `b…441`; egreso manual `…451` (Central, 20.00, comprobante REC-001). El ingreso de la venta `…411` lo genera el trigger.
- Pruebas: `backend/test/caja.e2e-spec.ts` (18; ingresos = pagos, reverso K5, sobrepago sin movimiento, vendedora solo su caja, sucursal por usuario, egresos y comprobantes, anulación, NX007/NX008, exportación, catálogo, aislamiento Norte/Sur). Las limpiezas de ventas y órdenes borran antes los movimientos de caja. Total e2e: 283.

Hecho (08/12/2026): **H10, inicio en tiempo real y reportes**. Decisiones de Roger (08/12/2026): E1–E5 en `docs/requisitos-nalux.md` (sección 7); modelo en `docs/modelo-datos-nucleo.md` 3.20.
- V012: solo índices (pacientes por fecha, ventas por vendedor, líneas por variante y material, pagos por fecha). Sin tablas nuevas.
- Backend `src/reportes`: `GET /api/inicio` (sucursal activa, E4; tarjetas según permiso: ventas y órdenes pendientes/atrasadas con `ventas.ver`, cobrado con `caja.ver_sucursal` o solo lo propio con `caja.ver_propia`, pacientes nuevos con `pacientes.ver`, monturas si hay categoría configurada; sin sucursal activa, todo `null`). `/api/reportes/*` con `reportes.ver`: `opciones`, `ventas` (agrupación dia/mes/anio, periodos en cero, pico), `usuarios` (por vendedor, E5, sin comisiones), `productos` (más y menos vendidos con ceros, E3; cristales por material; por categoría; por tipo de línea; monturas), `pacientes`, `stock-valorizado` (además `inventario.ver_costos`) y `:reporte/exportar` (xlsx/pdf, auditado). Filtros: `desde`/`hasta` (por defecto el mes actual, máximo 10 años), `sucursalId`, `usuarioId`, `categoriaId`, `agrupacion`. Quien no es administrador general ve solo sus sucursales.
- **Cuadre (E1):** ventas = vigentes por fecha de venta; cobrado = `sum(pagos.monto)` por fecha y sucursal del cobro = caja de los pagos. Las pruebas lo comparan con la base y con `/api/caja/resumen`.
- Configuración → "Inicio y reportes": categoría que cuenta como monturas (`configuracion.reportes.categoria_monturas_id`, validada; `GET /api/organizacion/categorias`).
- Frontend: inicio con `components/reportes/PanelInicio.tsx` (cada 30 s mientras la pestaña está visible y al volver a ella; "Actualizado a las…"); `/sistema/reportes` con pestañas, atajos de fechas (hoy, este mes, mes pasado, este año), filtros, `components/reportes/GraficoBarras.tsx` (SVG propio, marca el pico), tablas y exportación; `lib/reportes.ts`. Módulo Reportes disponible.
- Semilla: Norte con la categoría "Monturas" como monturas (de ejemplo); Sur sin configurar.
- Pruebas: `backend/test/reportes.e2e-spec.ts` (16). Total e2e: 299.

Hecho (08/12/2026): **mejora de la interfaz** (diagnóstico aprobado por Roger; sin cambios de reglas, API ni base de datos).
- **Tokens en un solo lugar** (`:root` de `globals.css`): `--fs-xs…--fs-3xl` (nada por debajo de 12 px), `--esp-1…--esp-10`, `--radio-sm/--radio/--radio-tarjeta/--radio-pildora`, `--sombra-sm/--sombra-md`, `--alto-control` (44 px) y `--alto-control-compacto`. Colores de estado y `--dorado-profundo` oscurecidos: insignias y enlaces ≥ 4,5:1 en el tema claro. Los componentes nuevos usan solo tokens.
- **Utilidades** que reemplazan estilos en línea: `m-0`, `mt-0`, `mt-2`, `mt-4`, `mb-0`, `fs-sm`, `fs-md`, `fs-base`, `fw-600`, `fw-700`, `num` (derecha + cifras tabulares), `subtitulo-pagina`, `titulo-seccion`, `items-centro`, `self-fin`, `pre-linea`. No volver a escribir `style={{ margin: 0 }}` y similares.
- **Tablas:** encabezado claro (ya no negro). En el celular (< 640 px) toda `.tabla` se ve como tarjetas: `components/ui/EtiquetasTablas.tsx` (montado en `app/sistema/layout.tsx`) copia el título de cada columna a `data-titulo`; la primera celda es el título de la tarjeta y una celda con `colSpan` va a todo el ancho. `.tabla-sin-tarjetas` lo desactiva. Las tablas de medidas por ojo (`.tabla-ojos`) quedan como cuadrícula de campos, sin desplazamiento lateral.
- **Filtros:** `TablaDatos` acepta `panelFiltros` y `filtrosActivos`; en el celular se pliegan detrás de "Filtros" (`components/ui/FiltrosPlegables.tsx`) para que el buscador y los resultados queden arriba.
- **Flujos diarios:** accesos directos en el inicio (según permisos), resumen fijo de la venta nueva (derecha en escritorio, abajo en celular), pasos de la consulta en una fila deslizable, "Cerrar consulta" separado de "Guardar" (`.btn-confirmar`), cifras de 2 en 2 en el celular, ingreso con la marca compacta en celular y tableta, gráfico de reportes al ancho real (texto ≥ 12 px).
- `next.config.mjs`: `devIndicators: false` (el indicador de Next tapaba contenido en el celular).

Hecho (08/12/2026): **ajustes de interfaz a anchos medianos** (revisión de Roger a 800 px; sin cambios de API ni base).
- `TablaDatos`: cada columna acepta `prioridad: "secundaria"` (se oculta de 640 a 1279 px) o `"terciaria"` (de 640 a 1439 px) y `sinCorte` (sin salto de línea; las columnas `alinear: "derecha"` ya lo llevan). En el celular (< 640 px) las tarjetas muestran todas. `.tabla` ya no tiene ancho mínimo. Al agregar columnas a una tabla, decidir su prioridad.
- Entre 768 y 1099 px el menú lateral queda en iconos (con `title`) y la página usa 24 px de margen. El nombre de la óptica en la barra superior se muestra en hasta dos líneas.
- Logos sobre negro con `mix-blend-mode: lighten` (`.logo-sobre-negro`, `.ingreso-logo`, `.sidebar-ojo`): el fondo #000 del archivo ya no se ve como un cuadro.
- Inicio: la cuadrícula "Módulos" se reemplazó por "Para continuar" (`components/reportes/ParaContinuar.tsx`): mis consultas en borrador y ventas con saldo de la sucursal activa, con datos reales de la API.

Hecho (08/12/2026): **H11, publicación preparada (sin desplegar)**. Hosting por definir (lo proveerá NALUX): preguntas H11-P1 a H11-P5 en `docs/requisitos-nalux.md` (sección 12 bis); valores por defecto de Roger: VPS Ubuntu 24.04, un dominio con Nginx (`/api` a la API), respaldos solo en el VPS con aviso, `CORREO_AVISOS` vacío.
- **Producción:** `backend/src/entorno-produccion.ts`. Con `NODE_ENV=production` la API no arranca si hay valores de desarrollo: `JWT_SECRETO` débil, `WEB_ORIGIN` que no es https o es localhost, clave de `nalux_app` corta o de desarrollo, base `_dev`/`_test`, sin `TRUST_PROXY`, `ARCHIVOS_DIR` relativo. Cookie `__Host-nalux_sesion` en producción (`COOKIE_SESION`; el middleware de Next acepta las dos). API: encabezados de seguridad propios (`encabezadosSeguridad` en `configurar-app.ts`; HSTS solo en producción), sin `x-powered-by`, JSON ≤ 1 MB. Next: CSP solo en producción, `X-Frame-Options` DENY en producción (SAMEORIGIN en desarrollo, para revisar pantallas en marcos), `Permissions-Policy`.
- **Semilla protegida:** `db.mjs semilla` se niega, antes de conectarse, si la base no termina en `_dev` o `_test`.
- **Organización real:** `pnpm db:crear-organizacion` (`database/scripts/crear-organizacion.mjs`). Pide los datos al ejecutarse (contraseña oculta, ≥ 12 caracteres) o los lee de `NALUX_*` con `--sin-preguntas`. En una transacción, como dueño, crea la óptica, la sucursal principal y la administradora general (argon2id), y lo audita (`crear_organizacion`). Sin datos ficticios ni catálogos.
- **Base de producción:** `database/sql/00_produccion.sql` (base `nalux`, contraseñas por variable de psql).
- **`despliegue/`:** plantillas de `.env` de producción, servicios systemd, Nginx (un dominio, `X-Forwarded-For $remote_addr`, 8 MB, límite de ráfagas en el ingreso), `respaldo.sh` (pg_dump -Fc + tar.gz de `ARCHIVOS_DIR` + sha256, verificación, 7 diarios y 4 semanales, aviso por correo opcional), `restaurar.sh` (verifica sumas, exige base vacía, compara filas por tabla) y cron a las 03:00. Prueba de restauración hecha en local (40 tablas iguales a `nalux_dev`) y documentada en `docs/despliegue.md`.
- Docs: `docs/despliegue.md` (VPS paso a paso, recuperación, actualización, lista de salida) y `docs/guia-usuario.md` (guía breve para la óptica).
- Pruebas: `backend/test/produccion.e2e-spec.ts` (8: validación de producción, encabezados, CORS, 413, script de la organización con ingreso y aislamiento, y sin cambios si el correo ya existe). Total e2e: 307.

Hecho (08/12/2026): **demostración para la dueña** (sin cambios de API ni base).
- `database/semillas/presentacion.sql` + `pnpm db:semilla-demo`: una tercera óptica, **"Óptica Demo"** (`c0000000-…`), solo en bases `_dev` (no entra en `nalux_test` ni en las pruebas). Sucursales Centro y Plaza, la campaña vigente "Campaña Colegio Demo", 4 usuarios (`admin.demo`, `optometrista.demo`, `vendedora.demo`, `encargada.demo`; contraseña `Demo-2026!`) y 3 plantillas de ejemplo. Además, 25 pacientes, 17 consultas cerradas y 2 en borrador, 7 recetas externas, 30 ventas con 21 órdenes, pagos y caja (los genera el trigger), egresos y auditoría. Las fechas son **relativas a hoy** (8 semanas de historia). Se carga una vez; `-- --rehacer` borra solo esa óptica, como dueño y en orden de claves foráneas, y la vuelve a cargar: usarlo antes de cada demostración.
- `docs/guion-demo.md`: preparación, recorrido de 10 minutos (paciente → consulta → cotizar → venta con anticipo → orden → saldo → caja → reportes → permisos), preguntas para la dueña por prioridad y lista de entregables. Flujo probado en el navegador con `admin.demo`.
- Interfaz: las pestañas que no caben se deslizan sin barra visible y con el borde desvanecido en el celular; la cifra del pico del gráfico de reportes se alinea hacia adentro en los extremos (se cortaba).
- `.gitignore`: `.vscode/*` salvo `.vscode/tasks.json` (tarea compartida "NALUX: levantar sistema").

**Siguiente:** cuando NALUX entregue el hosting, responder H11-P1 a P5 y desplegar siguiendo `docs/despliegue.md` (incluida la copia externa de respaldos). Pendiente de la dueña: comisiones, apertura/cierre/arqueo de caja, tabla real de precios del cotizador, foto de la orden impresa, nombres de las etapas y las dudas de Q11–Q18, V15–V20 y E1–E5.

## Prioridades del negocio (reunión del 01/12/2026)

Historia clínica, cotizador e inventario son los módulos más importantes. Web y catálogo van al final.
Cronograma acordado con la dueña: avances el 11/12 o el 15/12; prototipo publicado entre el 30/12 y el 04/01; pruebas hasta fin de enero.
Pendiente de la dueña: tabla de precios del cotizador, evaluaciones clínicas principales, foto de la orden impresa, logo con "ÓPTICA".

## Diseño de interfaz acordado

Predomina el blanco; menú lateral negro con dorado; tema claro y oscuro; menú lateral que se reduce a iconos; usable desde el celular.
