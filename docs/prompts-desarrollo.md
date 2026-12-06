# Prompts de desarrollo para Claude Code · Sistema NALUX

Cómo usar este archivo:

1. **Un hito por sesión** de Claude Code. Abre una conversación nueva para cada hito: así el contexto queda limpio.
2. Pega primero el **prompt base** (sección 0) y, a continuación, el prompt del hito.
3. **Revisa el plan** antes de aprobarlo (Claude Code lo muestra primero). Si algo no te convence, corrígelo ahí: es lo más barato.
4. Al terminar el hito: pruébalo tú en el navegador, pega el **prompt de cierre** (sección 99), haz el commit y el push.
5. Cuando la dueña responda una pregunta, actualiza `docs/requisitos-nalux.md` (marca [C]) **antes** de pedir ese cambio.

Calendario objetivo:

| Hito | Contenido | Para |
|---|---|---|
| H1 | Cierre del login | 07/12 |
| H2 | Estructura del sistema (tema, menú, permisos en pantalla, componentes) | 08/12 |
| H3 | Pacientes completo | 09/12 |
| H4 | Administración: usuarios, permisos, sucursales y campañas | 10/12 |
| **Demo** | Mostrar avances a la dueña | **11/12 o 15/12** |
| H5 | Inventario con carga masiva y exportación | 15–18/12 |
| H6 | Consulta clínica v1 | 18–22/12 |
| H7 | Cotizador | 22–24/12 (depende de la tabla de precios) |
| H8 | Ventas, anticipos y órdenes de trabajo | 26–28/12 |
| H9 | Caja | 29/12 |
| H10 | Inicio en tiempo real y reportes | 30/12 |
| H11 | Publicación del prototipo | 30/12 – 04/01 |
| H12 | Web institucional y catálogo | enero |

---

## 0. Prompt base (pegar al inicio de cada sesión)

```
Eres el desarrollador principal del sistema NALUX. Antes de nada, lee CLAUDE.md,
docs/requisitos-nalux.md y docs/modelo-datos-nucleo.md, y revisa el código existente
del módulo que vas a tocar.

Forma de trabajo:
1. Verifica el estado: pnpm typecheck, pnpm db:estado y que /api/salud responda.
   Si algo falla, corrígelo primero y dímelo.
2. Muéstrame un PLAN antes de escribir código: migración (tablas, columnas, índices,
   RLS, privilegios de nalux_app), endpoints con su permiso, pantallas, pruebas, y la
   lista de dudas de negocio que encuentres. Espera mi aprobación.
3. Implementa de forma completa y vertical: migración SQL + backend + frontend + pruebas.
   No dejes pantallas a medias ni endpoints sin usar.
4. Verifica de verdad: pnpm typecheck, pnpm build, pruebas del backend, pnpm db:migrar,
   pnpm db:revertir y pnpm db:migrar otra vez, y pnpm db:semilla. Prueba el flujo en
   el navegador si puedes.
5. Informe final: qué cambió (archivos), qué comandos ejecutaste y con qué resultado
   exacto, cómo lo pruebo yo paso a paso, y qué queda pendiente. No afirmes que algo
   funciona si no lo ejecutaste. No hagas commit hasta que te lo pida.

Reglas de negocio:
- NO inventes reglas clínicas, precios, fórmulas, estados de órdenes, políticas de caja,
  anticipos ni comisiones. Lo que no esté marcado [C] en docs/requisitos-nalux.md no se
  implementa por suposición.
- Cuando una lista de valores no está confirmada (tipos de montura, categorías, etapas
  de una orden, medios de pago, tipos de egreso…), créala como CATÁLOGO EDITABLE por
  óptica (tabla con organizacion_id, RLS y pantalla de administración), con valores de
  ejemplo SOLO en semillas/demo.sql, nunca en la migración. Así se avanza sin inventar.
- Si una decisión cambia el modelo de datos de forma importante o es una regla del
  negocio, pregúntame antes con opciones concretas. Para lo demás, decide tú y explícalo.

Reglas técnicas:
- Solo pnpm. Solo datos ficticios.
- Cada tabla de negocio: organizacion_id, RLS, FK compuestas (organizacion_id, id),
  privilegios mínimos para nalux_app (sin DELETE donde no corresponda).
- Toda consulta del backend pasa por el contexto de organización de la petición.
  La organización viene de la sesión, nunca del cliente.
- Cada endpoint exige su permiso; el frontend oculta lo que el usuario no puede usar,
  pero la seguridad real está en el backend.
- Cada flujo nuevo incluye la prueba de aislamiento: un usuario de Óptica Demo Sur no
  puede leer, contar, crear ni editar datos de Óptica Demo Norte.
- Validación de entrada en el backend (DTO con class-validator o equivalente) y mensajes
  de error claros en español.
- Listados con paginación y búsqueda en el servidor, no en el navegador.
- Interfaz: usa la paleta y los componentes existentes; adaptable a celular; textos en
  español; estados de carga, vacío y error en cada pantalla.
- Acciones sensibles se registran en la tabla auditoria.
- Mantén CLAUDE.md y los docs actualizados con las decisiones que tomes.
```

---

## H1 · Cierre del login

```
Hito H1: cerrar el login que ya implementaste.

1. Aplica la decisión: nombre_usuario opcional, único en todo el sistema, sin @, con la
   convención nombre.optica (admin.norte, vendedora.norte, admin.sur). Documéntala en
   CLAUDE.md y docs/modelo-datos-nucleo.md.
2. Revisa la seguridad del login: mensaje de error genérico (no revelar si el usuario
   existe), límite de intentos fallidos por IP y por identificador, cookie httpOnly,
   SameSite=Lax, Secure en producción, expiración de sesión y cierre de sesión que
   invalide la cookie. Registra en auditoria los ingresos exitosos y fallidos.
3. Endpoint GET /api/sesion que devuelva el usuario actual, su óptica, sus sucursales y
   su lista de permisos (lo usará el frontend en H2).
4. Confirma que backend/.env y database/.env no se suben a git.
5. Ejecuta todas las verificaciones del prompt base y dame el informe.
```

---

## H2 · Estructura del sistema (base para todos los módulos)

```
Hito H2: la estructura del sistema administrativo, sobre la que se construirán todos
los módulos. Requisitos confirmados: D1–D4 de docs/requisitos-nalux.md.

Frontend:
1. Layout de /sistema con menú lateral negro y dorado, que se REDUCE A ICONOS (botón
   para alternar) y se recuerda por usuario. En celular, el menú se abre como panel.
2. Tema CLARO y OSCURO elegible por cada usuario, guardado en usuarios.preferencias
   (endpoint para guardarlo). Usa variables CSS; ambos temas con contraste legible.
3. El menú muestra SOLO los módulos que el usuario tiene permitidos (según
   GET /api/sesion). Una ruta sin permiso muestra una página "Sin acceso".
4. Barra superior: nombre del usuario, selector de sucursal activa (de sus sucursales),
   cambio de tema y cerrar sesión. La sucursal activa se envía al backend en cada
   petición y el backend valida que el usuario pertenezca a ella.
5. Componentes reutilizables: tabla con paginación, orden y búsqueda; formulario con
   validación y mensajes de error; modal de confirmación; avisos (toasts); estado vacío;
   estado de carga; badge de estado; botón de exportar (preparado para H5).
6. Cliente HTTP único del frontend que maneje la sesión expirada (redirige a /login) y
   los errores del backend de forma uniforme.

Backend:
7. Decorador o guardia de permisos reutilizable y un helper de paginación estándar
   (página, tamaño, total) para todos los listados.
8. Pruebas: un usuario sin un permiso recibe 403 en ese endpoint; la sucursal activa
   que no le pertenece es rechazada.

Verifica todo y dame el informe con capturas o pasos para probar ambos temas, el menú
reducido y el acceso según permisos con admin.norte y vendedora.norte.
```

---

## H3 · Pacientes completo

```
Hito H3: módulo Pacientes de punta a punta. Requisitos: P1–P5 y U6 de
docs/requisitos-nalux.md. Tabla pacientes ya existe (V001).

1. Listado en /sistema/pacientes: búsqueda por nombre, apellido, C.I. o celular (en el
   servidor, sin distinguir mayúsculas ni tildes si es posible), filtro por tipo
   (propio / externo) y por sucursal de registro, paginación.
2. Registrar paciente: tipo, nombres, apellidos, C.I., fecha de nacimiento, celular,
   dirección, ocupación. Antes de guardar, buscar posibles duplicados por C.I. y por
   nombre + fecha de nacimiento y avisar (mejora aprobada). La edad se calcula y se
   muestra; no se guarda.
3. Ficha del paciente (/sistema/pacientes/[id]): encabezado con sus datos y edad;
   pestañas preparadas para Historia clínica, Órdenes y pagos (P3), vacías por ahora
   con un estado "Disponible cuando se active el módulo".
4. Editar datos y desactivar (nunca borrar). Permisos: pacientes.ver, pacientes.crear,
   pacientes.editar. Registrar en auditoria las creaciones y ediciones.
5. Nº de historia clínica: el formato está PENDIENTE de la dueña. Deja el campo
   opcional y prepara el uso de la tabla contadores sin fijar un formato.
6. Exportar el listado filtrado a Excel (xlsx) y PDF.
7. Pruebas: CRUD, permisos, duplicados y aislamiento Norte/Sur.

Dudas que NO debes resolver por tu cuenta (déjalas en el informe): campos extra de
afiliación, obligatoriedad del C.I., formato del Nº HC, registro de la receta del
paciente externo.
```

---

## H4 · Administración: usuarios, permisos, sucursales y campañas

```
Hito H4: módulo Administración. Requisitos: U1–U6 y R2 de docs/requisitos-nalux.md.

1. Usuarios (permiso usuarios.administrar): listado, crear, editar, desactivar.
   Al crear: elegir plantilla de rol, que PREMARCA casillas agrupadas por módulo; la
   administradora marca o desmarca; se guarda en usuario_permisos. Asignar una o más
   sucursales. Contraseña inicial y opción de restablecerla. Un usuario no puede
   quitarse a sí mismo el acceso de administración ni desactivarse.
2. Plantillas de rol: listar, crear, editar sus casillas. Cambiar una plantilla NO
   cambia a los usuarios ya creados (decisión D6 del modelo).
3. Sucursales y campañas (permiso sucursales.administrar): crear, editar, desactivar;
   tipo sucursal o campaña, con fechas opcionales para campañas.
4. Configuración de la óptica (configuracion.administrar): nombre, logo, datos de
   contacto; guardar en organizaciones.configuracion. El backend solo puede leer
   organizaciones hoy: crea la migración y el privilegio mínimo necesario para que
   pueda actualizar SOLO su propia fila (función SECURITY DEFINER o política adecuada).
5. Visor de auditoría: quién hizo qué y cuándo, con filtros por usuario, entidad y fecha.
6. Pruebas: permisos efectivos (vendedora.norte no ve Administración ni costos),
   aislamiento Norte/Sur, y que nadie pueda asignar permisos inexistentes.
```

---

## Prompt para preparar la demo (antes del 11 o 15/12)

```
Prepara la demostración para la dueña de la óptica:
1. Semilla de demostración más completa y realista (siempre ficticia): una óptica
   "Óptica Demo", 2 sucursales y 1 campaña, 4 usuarios con roles distintos, 25 pacientes
   variados (propios y externos), y la auditoría que generen.
2. Revisa todas las pantallas en tema claro y oscuro, en escritorio y en celular;
   corrige textos, alineaciones, estados vacíos y errores visibles.
3. Escribe docs/guion-demo.md: recorrido de 10 minutos, qué mostrar en cada pantalla y
   las preguntas pendientes que debo hacerle a la dueña (tómalas de
   docs/requisitos-nalux.md, priorizadas por lo que bloquea los siguientes módulos).
```

---

## H5 · Inventario con carga masiva y exportación

```
Hito H5: Inventario. Requisitos: I1–I8, U4 y la mejora del código interno de
docs/requisitos-nalux.md. Es uno de los 3 módulos prioritarios: hazlo sólido.

Modelo (migración V00N):
- Catálogos editables por óptica: categorías (monturas, cristales, accesorios… como
  datos de semilla, no fijos), tipos de montura, materiales de montura, colores, tallas,
  proveedores (opcional, I5). Sin valores fijos en la migración.
- Producto / modelo (código del modelo, descripción, categoría, tipo, material, marca
  opcional) con VARIANTES (color, talla, código interno único por óptica, código de
  barras opcional del fabricante, precio de compra, precio de venta).
- Stock por variante y por sucursal; MOVIMIENTOS de stock (entrada, salida, ajuste,
  traspaso) con usuario, motivo y fecha. El stock nunca se edita directo: se calcula o
  se actualiza solo vía movimientos, dentro de una transacción.
- Productos "por pedido" sin control de stock (lentes de contacto, I2): un indicador en
  la categoría o en el producto.

Funcionalidad:
1. Listado con filtros por categoría, tipo, material, color, sucursal y stock bajo;
   búsqueda por código o descripción; lector de código de barras (el campo de búsqueda
   acepta el código escaneado y abre la variante).
2. Crear y editar productos con variantes en la misma pantalla.
3. Precio de compra visible SOLO con inventario.ver_costos (también oculto en la API,
   no solo en pantalla, y también en exportaciones).
4. Etiqueta imprimible con código de barras (Code128) del código interno.
5. CARGA MASIVA (I7, I8), permiso inventario.carga_masiva:
   - Descargar plantilla .xlsx con columnas, ejemplo y una hoja de instrucciones con
     los valores válidos de cada catálogo.
   - Subir el archivo: vista previa con validación fila por fila (errores claros en
     español: fila, columna, motivo), opción de crear los valores de catálogo que no
     existan, y confirmación final. Todo o nada en una transacción. Registrar en
     auditoria cuántas filas se cargaron.
6. Exportar a Excel y PDF el listado filtrado.
7. Pruebas: movimientos y stock, costos ocultos para vendedora.norte, carga masiva con
   archivo válido e inválido, aislamiento Norte/Sur.

Dudas a dejar en el informe (no resolver solas): si los cristales llevan stock, si el
stock es por sucursal en NALUX (implementa por sucursal; es lo más flexible), lista real
de tipos de montura y si gafas de sol y líquidos son categorías propias.
```

---

## H6 · Consulta clínica v1

```
Hito H6: Consulta clínica (historia clínica). Requisitos: C1–C5 y secciones 2.1 y 2.2
de docs/requisitos-nalux.md. Es el módulo más sensible: separación de datos estricta.

Modelo:
- Consulta (paciente, sucursal, profesional = usuario que registra, fecha y hora,
  motivo), antecedentes, evaluaciones y refracciones en tablas propias del módulo
  clínico, con RLS. Permisos clinica.ver y clinica.registrar.
- Evaluaciones con valores por OD, OI y AO (C2). Refracciones: anterior,
  autorrefractometría y final (esfera, cilindro, eje por ojo; DIP y ADD en la final).
- La refracción final de una consulta genera una MEDIDA del paciente (origen
  "consulta"); para pacientes externos, una MEDIDA con origen "receta externa"
  (preparado, aunque la captura detallada de la receta externa está pendiente).
- Las secciones de la ficha impresa se implementan tal cual; la evaluación pupilar y
  la queratometría del formulario digital también. La presión intraocular está
  PENDIENTE (tachada en un formato): impleméntala como sección que la óptica puede
  activar o desactivar en su configuración clínica, desactivada por defecto, y déjalo
  en el informe.
- Valores de esfera, cilindro y eje: NO inventes rangos ni pasos. Campos numéricos con
  validación de formato solamente, y deja los rangos como configuración pendiente.

Funcionalidad:
1. Nueva consulta desde la ficha del paciente, en pasos o pestañas (mejora aprobada):
   datos y motivo → antecedentes → evaluaciones → refracción → diagnóstico,
   tratamiento y control. Guardado como borrador y luego "cerrar consulta"; una
   consulta cerrada no se edita, se agrega una nota (trazabilidad clínica).
2. Precargar la refracción anterior con la final de la última consulta (mejora).
3. Adjuntar fotos (por ejemplo, de lámpara o fondo de ojo) guardadas fuera de la base,
   con acceso solo por permiso clínico.
4. Imprimir receta (refracción final, DIP, ADD) con el logo y datos de la óptica.
5. Historial clínico en la pestaña del paciente. Cada vez que alguien ABRE una consulta
   se registra en auditoria (ver_historia).
6. Pruebas: vendedora.norte (sin clinica.ver) no puede ver ni por API; aislamiento
   Norte/Sur; una consulta cerrada no se modifica.

Dudas para el informe: CCA, cuadrícula de lámpara, DIP y ADD por ojo o únicas,
antecedentes por consulta o por paciente, significado de "Control".
```

---

## H7 · Cotizador

```
Hito H7: Cotizador. Requisitos: Q1–Q10 de docs/requisitos-nalux.md.
IMPORTANTE: la tabla de precios real y la regla de combinación de ojos están
PENDIENTES. Construye el motor y la administración de tarifas sin inventar precios.

Modelo:
- Materiales de cristal: código numérico corto para búsqueda rápida (Q7), nombre y
  atributos de clasificación como catálogos editables (tipo de lente, tratamiento…).
- Tarifas por material y rangos: esfera desde/hasta, cilindro desde/hasta, precio,
  vigencia. Validar que los rangos de un mismo material no se solapen.

Funcionalidad:
1. Pantalla de cotización rápida (sin paciente obligatorio, Q10): buscar material por
   código o nombre, ingresar esfera, cilindro y eje de OD y OI, y ver el precio de cada
   ojo según su rango. Mensaje claro si no hay tarifa para esa medida.
2. El TOTAL de la cotización depende de una regla PENDIENTE (suma de ojos, par según el
   ojo mayor, influencia del eje y de la ADD). No la inventes: muestra el precio por
   ojo, y deja la regla como estrategia configurable por óptica con una sola opción
   implementada solo cuando yo la confirme. Pregúntame antes de cerrar el hito.
3. Opción "usar medida del paciente" (desde su última MEDIDA) y "convertir en venta"
   preparada para H8.
4. Administración de materiales y tarifas (cotizador.administrar_tarifas) con CARGA
   MASIVA por plantilla .xlsx, igual que en inventario (vista previa, validación,
   todo o nada). Debe soportar 3.000–4.000 materiales con buen rendimiento: índices y
   búsqueda en el servidor.
5. Pruebas: búsqueda de tarifa en bordes de rango, solapamiento rechazado, carga masiva,
   permisos y aislamiento Norte/Sur.
```

---

## H8 · Ventas, anticipos y órdenes de trabajo

```
Hito H8: Ventas y órdenes. Requisitos: V1–V6, I2, P3 de docs/requisitos-nalux.md.

Modelo:
- Venta (paciente opcional, sucursal, vendedor = usuario) con líneas: variante de
  inventario (descuenta stock vía movimiento), material cotizado con su medida (OD/OI),
  producto por pedido sin stock (I2), y servicio libre si corresponde.
- Pagos: varios por venta (anticipo y saldo, V1), con medio de pago de un CATÁLOGO
  EDITABLE (los medios reales están pendientes). Saldo calculado.
- Orden de trabajo para ventas con cristales: medida usada, datos para el laboratorio,
  fechas, y ETAPAS desde un CATÁLOGO EDITABLE por óptica (no inventes etapas; la
  semilla trae ejemplos marcados como ficticios). Historial de cambios de etapa.
- Numeración de venta y de orden con la tabla contadores (formato configurable).

Funcionalidad:
1. Venta directa (V2), venta de solo cristal (V3), venta por pedido (V4) y venta con
   orden de trabajo, en un flujo claro de una sola pantalla.
2. Registrar anticipo y luego saldo; no permitir pagar más que el total.
3. Orden imprimible (V5) con el formato base; el formato final está PENDIENTE de la
   foto de la dueña: hazlo fácil de ajustar (plantilla separada del código).
4. Anular venta (ventas.anular) con motivo, revirtiendo stock y pagos con movimientos,
   nunca borrando. Auditoría.
5. Pestaña "Órdenes y pagos" de la ficha del paciente (P3): fecha, tipo de lente,
   medida, material y cuánto pagó.
6. Pruebas: stock tras venta y anulación, saldo, permisos, aislamiento Norte/Sur.

Dudas para el informe: anticipo mínimo, clientes que no recogen, factura.
```

---

## H9 · Caja

```
Hito H9: Caja. Requisitos: K1–K4 de docs/requisitos-nalux.md.

1. Movimientos de caja por sucursal y usuario: cada PAGO de H8 genera su ingreso
   automáticamente (misma transacción); egresos manuales con tipo de un CATÁLOGO
   EDITABLE y comprobante opcional (caja.registrar_egreso).
2. Vistas: "Mi caja" (caja.ver_propia) y "Caja de la sucursal" (caja.ver_sucursal), con
   filtros de fecha y totales por medio de pago, por usuario y general (K4).
3. Apertura, cierre y arqueo están PENDIENTES de la dueña: NO los implementes todavía.
   Deja el diseño preparado (tabla de sesiones de caja propuesta en el informe) y
   pregúntame.
4. Exportar a Excel y PDF.
5. Pruebas: los ingresos cuadran con los pagos, la vendedora solo ve su caja,
   aislamiento Norte/Sur.
```

---

## H10 · Inicio en tiempo real y reportes

```
Hito H10: Inicio y Reportes. Requisitos: R1–R6 de docs/requisitos-nalux.md.

1. Inicio (R5): tarjetas del día y del mes (ventas, ingresos, órdenes pendientes,
   pacientes nuevos) que se actualizan solas (polling cada 30–60 s o SSE), según los
   permisos del usuario.
2. Reportes (reportes.ver) con filtros combinables: sucursal o campaña, usuario y rango
   de fechas libre (día, rango, mes, año):
   - ventas por periodo con gráfico y picos (R6);
   - rendimiento por usuario (R3), SIN calcular comisiones (regla pendiente);
   - productos más y menos vendidos; monturas vendidas (R4);
   - pacientes nuevos por periodo; stock valorizado (solo con inventario.ver_costos).
3. Consultas eficientes (índices, agregaciones en SQL) y exportación a Excel y PDF.
4. Pruebas de que los totales coinciden con ventas y caja, y aislamiento Norte/Sur.
```

---

## H11 · Publicación del prototipo

```
Hito H11: publicar el prototipo para que la dueña lo use con datos reales de prueba.
El hosting y el dominio los provee la clienta: primero pregúntame cuál es.

1. Configuración de producción: variables de entorno, secretos fuera del repo, cookies
   Secure, CORS solo al dominio, encabezados de seguridad, límites de tamaño de subida.
2. Scripts de despliegue de frontend y backend, y de la base (00 + migraciones, sin
   semilla demo). Usuario de base distinto con contraseñas fuertes.
3. Respaldo automático diario de PostgreSQL y prueba de restauración documentada.
4. Crear la organización real de NALUX con su administradora (script, sin datos
   ficticios mezclados) y su configuración.
5. Guía breve de uso (docs/guia-usuario.md) y lista de verificación de salida.
```

---

## H12 · Web institucional y catálogo

```
Hito H12: Web institucional pública y catálogo. Requisitos: W1–W3 y D5–D6.
Usa las referencias de diseño que entregó la dueña (te las paso) y el logo con "ÓPTICA".

1. La web pública lee SOLO lo publicado: productos marcados para la web desde
   Inventario, promociones y contenidos institucionales administrables
   (web.administrar). Nunca expone costos, stock exacto ni datos internos.
2. Secciones: inicio, servicios, catálogo con filtros, promociones con vigencia,
   ubicación con Google Maps (enlace o mapa incrustado) y contacto por WhatsApp (enlace).
3. Rendimiento y SEO básicos: metadatos, imágenes optimizadas, adaptable a celular.
4. Pruebas: un producto no publicado no aparece; datos de otra óptica no aparecen.
```

---

## 99. Prompt de cierre (al terminar cada hito)

```
Antes del commit:
1. Revisa tu propio trabajo como lo haría un revisor exigente: seguridad (permisos y
   aislamiento por óptica en cada endpoint nuevo), consultas sin filtrar, validaciones,
   errores no manejados, código duplicado o muerto, textos en español.
2. Ejecuta de nuevo pnpm typecheck, pnpm build, las pruebas y el ciclo
   db:migrar / db:revertir / db:migrar / db:semilla. Dame los resultados exactos.
3. Actualiza CLAUDE.md (estado y decisiones), docs/modelo-datos-nucleo.md si cambió el
   modelo, y en docs/requisitos-nalux.md agrega las dudas nuevas que encontraste.
4. Confirma que ningún .env ni secreto queda en el commit.
5. Haz el commit con un mensaje claro en español (feat: …, fix: …) y dime qué sigue.
```

## 98. Prompt cuando algo falla

```
Esto falla: [pega el error completo y qué estabas haciendo].
Encuentra la causa raíz antes de cambiar nada, explícamela en dos líneas, corrígela,
agrega una prueba que habría detectado el error y verifica que todo lo demás sigue
pasando.
```
