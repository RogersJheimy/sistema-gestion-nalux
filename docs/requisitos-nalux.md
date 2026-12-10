# Óptica NALUX: requisitos (borrador v1)

Fuentes: reunión del 01/12/2026 (transcripción del audio, ~32 min), ficha de historia clínica impresa y fragmento de formulario digital (imágenes del 06/12/2026).

Convenciones:
- **[C] Confirmado**: lo dijo la dueña o aparece en su material. Entre paréntesis, el minuto del audio.
- **[?] Pregunta**: no está claro; se resuelve con la dueña.
- **[M] Propuesta de mejora**: idea nuestra, opcional. No entra al sistema sin aprobación.
- **[A] Alcance**: algo que conviene comparar con la propuesta firmada.
- **[R] Decisión de Roger**: aplicada en el sistema para poder avanzar, **pendiente de validar con la dueña**.

---

## 0. Resumen

- **Prioridad de la dueña y del desarrollador:** historia clínica, cotizador e inventario son los tres módulos más importantes (02:00). Ventas, caja y reportes se apoyan en ellos. La web y el catálogo van al final (02:30, 04:00).
- **Dos tipos de paciente:** propios (NALUX hace la medición) y externos (traen su receta y encargan) (05:31).
- **Cotizador:** calcula el precio **solo del material del cristal** según el material y las medidas de cada ojo. No usa el inventario (08:44–12:19).
- **Inventario:** monturas, cristales y accesorios con stock. Los lentes de contacto se venden por pedido, sin stock (12:19–15:57).
- **Cobro en dos pasos:** anticipo y saldo al entregar. También hay ventas directas (16:58).
- **Caja y reportes por sucursal y por usuario,** con rango de fechas libre. Las campañas se manejan como una sucursal más (02:34, 18:14).
- **Permisos marcables por sección** al crear cada usuario. Los costos solo los ve la administradora (16:26, 19:29).
- **Carga masiva del inventario** con plantilla, y exportación (21:39–25:14).
- **Diseño:** tema claro y oscuro, menú lateral que se reduce a iconos, uso desde el celular, logo con "ÓPTICA" (25:33–29:24).

---

## 1. Pacientes

| # | Requisito | Estado |
|---|---|---|
| P1 | Dos tipos de paciente: **propio** (medición en NALUX) y **externo** (trae su propia receta y encarga) | [C] (05:31) |
| P2 | Al abrir un paciente se ve su ficha con sus datos y su historial | [C] (07:35) |
| P3 | En el historial interesa sobre todo: **fecha de cada visita, tipo de lente encargado, medida, tipo de material y cuánto pagó**, como una copia de la orden impresa que se le entrega | [C] (06:41, 07:12) |
| P4 | Los empleados llenan la "afiliación": fecha de nacimiento, número de carnet, teléfono, dirección y demás | [C] (21:39) |
| P5 | Datos de la ficha impresa: Nº HC, nombre, C.I., ocupación, celular, edad | [C] imagen |

Preguntas:
- [?] El externo trae su receta: ¿se registra esa receta en el sistema (esfera, cilindro, eje, DIP, ADD) y quién la emitió?
- [?] ¿Cuál es la lista completa de datos de afiliación? ("y demás")
- [?] ¿Cómo se forma el Nº HC?
- [?] ¿El C.I. es obligatorio? ¿Qué pasa con menores o con quien no lo tiene?

- [?] ¿El C.I. lleva extensión de departamento ("LP", "SC") o complemento? Hoy se guarda como se escribe, recortado y en mayúsculas ("123456 lp" → "123456 LP"), así que "123456" y "123456 LP" cuentan como distintos.
- [?] ¿Un paciente puede pasar de propio a externo (o al revés)? Hoy se permite al editar y queda en auditoría.
- [?] ¿Los pacientes se comparten entre todas las sucursales? (supuesto actual: sí, el paciente es de la óptica; ver N2 del modelo).
- [?] ¿Quién puede desactivar un paciente? Hoy, quien tenga `pacientes.editar` (la plantilla Vendedor lo tiene).

Mejoras:
- [M] La edad se calcula sola a partir de la fecha de nacimiento, que ya se pide en la afiliación. (Aplicada en H3.)
- [M] Buscar por C.I., nombre o celular antes de registrar, para evitar duplicados. (Aplicada en H3: por C.I. y por nombre + fecha de nacimiento.)

Decisiones tomadas para H3 (pendientes de validar con la dueña):
| # | Decisión | Estado |
|---|---|---|
| P6 | **C.I. opcional** y único por óptica cuando se escribe (como ya preveía el modelo). No se inventa una regla para menores ni para quien no tiene C.I. | [R] (Roger, 06/12/2026) |
| P7 | **Nº HC**: campo de texto libre, opcional, que se escribe a mano (sirve para pasar los números de las fichas en papel); único por óptica. El sistema **no** genera ni valida un formato hasta que la dueña lo defina; el contador por óptica queda preparado sin usarse | [R] (Roger, 06/12/2026) |
| P8 | **Duplicados**: un C.I. o Nº HC repetido no se puede guardar. Mismo nombre, apellidos (sin importar tildes ni mayúsculas) y fecha de nacimiento: se avisa y se puede registrar igual con "Registrar de todos modos" (queda marcado en auditoría) | [R] (Roger, 06/12/2026) |
| P9 | **Desactivar y reactivar** pacientes con el permiso `pacientes.editar` (sin permiso propio). Nunca se borran; el listado muestra solo activos por defecto | [R] (Roger, 06/12/2026) |
| P10 | **Afiliación**: solo los campos confirmados (tipo, nombres, apellidos, C.I., fecha de nacimiento, celular, dirección, ocupación, Nº HC). Los "y demás" esperan la lista de la dueña. La **receta del paciente externo** no se registra todavía: irá como "medida" en el módulo clínico (H6) | [R] (Roger, 06/12/2026) |
| P11 | **Exportación** del listado filtrado a Excel y PDF generada en el servidor, con tope de 5.000 filas por archivo, y registrada en auditoría (son datos personales) | [R] (Roger, 06/12/2026) |

---

## 2. Consulta clínica (historia clínica)

| # | Requisito | Estado |
|---|---|---|
| C1 | Es uno de los módulos más importantes y debe modelarse con cuidado | [C] (00:32) |
| C2 | Las evaluaciones se registran por **ojo derecho, ojo izquierdo y ambos ojos** | [C] (00:00) |
| C3 | Primera etapa: evaluaciones principales y refracción. Más adelante se podría ampliar a biomicroscopía, tonometría, retinoscopía y demás | [C] (00:00) |
| C4 | Existen unas 21 evaluaciones que varían de paciente en paciente; la dueña enviará las principales y quiere que se **simplifique** | [C] (08:14) |
| C5 | Campos de la ficha impresa: ver la sección 2.1 | [C] imagen |

### 2.1 Campos de la ficha impresa
- **Encabezado:** fecha, hora, médico, Nº HC, edad, nombre, C.I., ocupación, celular.
- **Motivo de consulta:** texto.
- **Agudeza visual:** AV OD, AV OI; CCA OD, CCA OI.
- **Antecedentes personales:** oculares, sistémicos y farmacológicos. **Antecedentes familiares.**
- **Lámpara de hendidura:** esquema del ojo, texto y una pequeña cuadrícula, por ojo.
- **Fondo de ojo:** círculo para dibujo y texto, por ojo.
- **Motilidad ocular:** OD y OI.
- **Presión intraocular:** OD y OI.
- **Refracción anterior, autorefractometría y refracción final:** esfera, cilindro y eje para OD y OI. En la refracción final, además, DIP y ADD.
- **Diagnósticos, tratamiento y control.**

### 2.2 Formulario digital
- **Evaluación pupilar** (OD y OI): tamaño, forma, reacción a la luz y DPAR.
- **Queratometría** (OD y OI): K1, eje, K2 y eje.
- **Presión intraocular** (mmHg y método): **tachada**.

Preguntas:
- [?] ¿Cuáles de las 21 evaluaciones entran en la primera etapa? ¿Las de las imágenes son "las principales"?
- [?] La presión intraocular está tachada en el formato digital, pero la ficha impresa sí la tiene. Como la dueña dejó la tonometría para más adelante, ¿la presión intraocular sale de la primera etapa?
- [?] ¿Qué evaluaciones llevan un valor para "ambos ojos" además de OD y OI?
- [?] ¿La refracción final es la medida que pasa al cotizador, a la orden y al historial del paciente?
- [?] DIP: ¿un valor o uno por ojo? ADD: ¿una o por ojo?
- [?] ¿Qué significa "CCA"? ¿Qué se anota en la cuadrícula de la lámpara de hendidura?
- [?] ¿"Control" es una fecha, indicaciones o ambas?
- [?] ¿Los antecedentes se llenan en cada consulta o se mantienen de una a otra?
- [?] ¿Quién registra la consulta (médico u optometrista) y debe quedar su nombre?
- [?] Valores permitidos y pasos de esfera, cilindro y eje: definirlos con la dueña.

Decisiones de H6 (Roger, 06/12/2026), pendientes de validar con la dueña:

| # | Decisión | Estado |
|---|---|---|
| C6 | **Evaluaciones** en una tabla de valores (sección, campo, ojo, valor) con la lista de campos definida en el código según 2.1 y 2.2: sumar evaluaciones (C4) o el valor AO no exige migración. **Refracciones y medidas** en columnas numéricas (pasan al cotizador y a la orden) | [R] (Roger, 06/12/2026) |
| C7 | **Antecedentes por consulta**, precargados con los de la consulta anterior del paciente | [R] (Roger, 06/12/2026) |
| C8 | **AO** (ambos ojos) admitido en el modelo, **oculto** hasta que la dueña confirme en qué evaluaciones va | [R] (Roger, 06/12/2026) |
| C9 | **ADD por ojo**; **DIP por ojo con total opcional** | [R] (Roger, 06/12/2026) |
| C10 | Un borrador solo lo editan y cierran **el profesional que lo abrió o la administradora general**. Una consulta cerrada no se edita: solo se le agregan notas (auditadas) | [R] (Roger, 06/12/2026) |
| C11 | **Fotos** (lámpara, fondo de ojo…) en la carpeta `ARCHIVOS_DIR`, fuera de la base y de git, servidas solo por la API con `clinica.ver`. Debe entrar en los respaldos al publicar (H11) | [R] (Roger, 06/12/2026) |
| C12 | **Presión intraocular**: sección que cada óptica activa en su configuración clínica, **desactivada por defecto** | [R] (Roger, 06/12/2026) |
| C13 | Esfera, cilindro, eje y queratometría: **solo validación de formato** (sin rangos ni pasos hasta que la dueña los defina) | [R] (Roger, 06/12/2026) |
| C14 | Abrir una consulta o el historial clínico, ver una foto e imprimir la receta quedan en auditoría (`ver_historia`, `ver_adjunto`, `imprimir_receta`) | [R] (Roger, 06/12/2026) |

Dudas abiertas después de H6 (además de las de arriba):
- [?] ¿"Control" es una fecha, indicaciones o ambas? (hoy: texto libre).
- [?] ~~¿Cómo se captura la receta del paciente externo?~~ **Resuelto en H7:** pestaña Historia clínica → "Registrar receta externa" (decisiones Q13–Q15).
- [?] ¿Se permite agregar fotos a una consulta ya cerrada? (hoy: sí, quedan auditadas; solo se pueden quitar en borrador).

- [?] La receta impresa (PDF A5 con logo, refracción final, indicaciones, control y firma del profesional) es provisional: falta la foto de la orden impresa de NALUX.

Mejoras:
- [M] Precargar la refracción anterior con la final de la última consulta. **Hecho en H6.**
- [M] Dibujos: en la primera etapa, texto y foto adjunta. El dibujo en pantalla, más adelante. **Fotos hechas en H6; el dibujo queda para después.**
- [M] Organizar la ficha en pestañas o pasos, para que se sienta simple aunque tenga muchas secciones. **Hecho en H6: 5 pasos (motivo, antecedentes, evaluaciones, refracción, diagnóstico).**

---

## 3. Cotizador

| # | Requisito | Estado |
|---|---|---|
| Q1 | Cotiza el **material del cristal** (no las monturas ni los accesorios) | [C] (11:00) |
| Q2 | Hay entre **3.000 y 4.000 tipos de materiales** | [C] (08:44) |
| Q3 | El precio depende de la combinación **material + medidas** (esfera, cilindro y eje) | [C] (08:44) |
| Q4 | Tipos de medida: esférico puro; esfera, cilindro y eje; solo cilindro y eje | [C] (08:44) |
| Q5 | Los precios se manejan por **rangos** de medida (ejemplo de la dueña: "de 0 a 2") | [C] (10:36) |
| Q6 | Ejemplos de materiales: blue, transition, digital, antirreflex | [C] (10:36) |
| Q7 | Los materiales pueden estar **codificados con un número** para elegirlos rápido | [C] (10:36) |
| Q8 | Se cotiza ojo derecho y ojo izquierdo, y muestra el precio del material | [C] (10:36) |
| Q9 | **No** se conecta con el inventario: es solo un cálculo | [C] (10:25) |
| Q10 | Hoy las cotizaciones no se registran, porque el cliente puede quedarse o no | [C] (05:31) |

Preguntas (esta es la información más crítica de todo el sistema):
- [?] **La tabla real de precios:** para cada material, ¿qué rangos de esfera y de cilindro existen y qué precio tiene cada uno? Pedirla en Excel o en la lista del laboratorio.
- [?] ¿El **eje** cambia el precio o solo importan la esfera y el cilindro?
- [?] ¿Cómo se trata cada ojo? ¿El precio final es la suma OD + OI, o se cotiza el par según el ojo con mayor medida?
- [?] ¿La ADD (lentes de cerca o multifocales) influye en el precio?
- [?] Con 3.000–4.000 materiales, ¿hay una jerarquía (tipo de lente, tratamiento, índice, marca) que sirva para buscarlos?
- [?] ¿Se quiere **guardar** una cotización cuando el cliente decide comprar, para convertirla en venta?

Mejoras:
- [M] Cotización rápida sin registrar paciente, con opción "convertir en venta" cuando el cliente se queda. **Cotización rápida hecha en H7; "Convertir en venta" queda deshabilitado hasta Ventas (H8).**
- [M] Cargar la tabla de precios del cotizador con la misma plantilla que el inventario. **Hecho en H7 (plantilla propia con hojas Materiales y Tarifas).**

Decisiones de H7 (Roger, 06/12/2026 y 07/12/2026), pendientes de validar con la dueña. **Ningún precio, material ni rango real está en el sistema:** los de la semilla son ficticios y la tabla real se cargará con la carga masiva.

| # | Decisión | Estado |
|---|---|---|
| Q11 | **Tarifa** = material + rango de esfera + rango de cilindro + precio por ojo + vigencia (desde, hasta opcional). Los rangos son **cerrados** (incluyen los dos bordes). Dos tarifas activas del mismo material **no pueden solaparse** en esfera, cilindro y vigencia a la vez: lo impide la base (restricción EXCLUDE) | [R] (Roger, 06/12/2026) |
| Q12 | Al cotizar, esfera o cilindro vacíos se buscan como **0.00**; el **eje no cambia el precio** y la **ADD no se usa**; el signo del cilindro se toma como se escribe (no se transpone) | [R] (Roger, 06/12/2026) |
| Q13 | **Total de la cotización:** siempre se muestra el precio de cada ojo. El total es una **configuración de la óptica**; la opción "suma de ambos ojos" existe pero **no está activada por defecto**. Sin regla: solo precios por ojo y el aviso "el total está pendiente de configurar" | [R] (Roger, 06/12/2026, por indicación expresa) |
| Q14 | **Receta externa** (P3): se registra en la Historia clínica del paciente (esfera, cilindro y eje por ojo, ADD, DIP, fecha de la receta, quién la emitió y notas) como **medida con origen "receta externa"**. Exige `clinica.registrar`; se admite para cualquier paciente activo y el botón se destaca en los externos. No se edita: se **anula** (`activo = false`) y se registra de nuevo. Solo se anulan recetas externas, nunca la medida de una consulta | [R] (Roger, 06/12/2026 y 07/12/2026) |
| Q15 | **"Usar medida del paciente"** en el cotizador trae la **última medida activa** (de consulta o receta externa; una receta cuenta con la fecha de la receta). Exige `cotizador.usar` + `pacientes.ver` (no `clinica.ver`): devuelve **solo números**, fecha y origen, y queda en auditoría (`usar_medida`) | [R] (Roger, 06/12/2026) |
| Q16 | **Carga masiva** (.xlsx, hasta 5 MB, 5.000 materiales y 50.000 tarifas): un código existente actualiza el material; para cada material de la hoja "Tarifas" sus tarifas activas se **desactivan (no se borran) y se reemplazan** por las del archivo, y la vista previa dice cuántas tarifas de cuántos materiales se reemplazan. Todo o nada | [R] (Roger, 06/12/2026 y 07/12/2026) |
| Q17 | Materiales con **código numérico** único por óptica (Q7) y clasificación opcional en un catálogo editable: **tipo de lente** y **tratamiento**. Búsqueda en el servidor por el inicio del código o por palabras del nombre sin tildes | [R] (Roger, 06/12/2026) |
| Q18 | Las cotizaciones **no se guardan** (Q10) y el cotizador **no toca el inventario** (Q9). "Convertir en venta" queda deshabilitado hasta H8 | [R] (Roger, 06/12/2026) |

Dudas abiertas después de H7 (además de las de arriba):
- [?] ¿Los rangos de la tabla real van de 0.25 en 0.25 y son cerrados? ¿Se cruzan "hasta 2.00" y "desde 2.00"?
- [?] ¿El cilindro se expresa siempre negativo, o hay que transponer recetas en cilindro positivo antes de buscar el precio?
- [?] ¿El eje o la ADD cambian el precio en algún material (multifocales, tóricos)?
- [?] ¿Cuál es la regla real del total (suma de ambos ojos, precio por par, el del ojo de mayor medida)?
- [?] Al convertir en venta (H8), ¿se guarda la cotización?
- [?] ¿La jerarquía de materiales necesita más niveles (índice, marca, laboratorio) que tipo de lente y tratamiento?

---

## 4. Inventario

| # | Requisito | Estado |
|---|---|---|
| I1 | Categorías: **monturas, cristales y accesorios**, editables (crear, editar, eliminar) | [C] (12:19) |
| I2 | **Lentes de contacto:** se compran por pedido cuando el paciente confirma. No tienen stock, pero la venta debe quedar registrada en caja | [C] (13:05, 13:35) |
| I3 | Cada producto con **código de barras o QR**; la dueña pide una sugerencia | [C] (10:36, 14:35) |
| I4 | Monturas: código, descripción, **tipo de montura** (completa, flotante, media montura o medio aro…), **material** (acetato, TR90, plástico, metálico…), **color**, **código del modelo** (un mismo código puede tener varios colores), **talla**, **precio de compra**, **precio de venta**, **stock** | [C] (14:35) |
| I5 | Accesorios: campos más simples; se registra de dónde se compró | [C] (15:57) |
| I6 | Los **costos (precio de compra)** los ve solo la administradora, no los colaboradores | [C] (15:57) |
| I7 | **Carga masiva con plantilla**, para no cargar uno por uno, y **exportación** a Excel y PDF | [C] (21:39–25:14) |
| I8 | La dueña quiere tener la plantilla antes de las pruebas, para probar con datos reales | [C] (32:09) |

Preguntas:
- [?] Tipos de montura: confirmar la lista (en el audio se menciona una que suena a "lenteras"; aclarar).
- [?] ¿Los cristales tienen stock propio, o se piden al laboratorio como los lentes de contacto?
- [?] ¿El stock se lleva por sucursal?
- [?] ¿Qué es un "color" en el código: forma parte del código del producto, o es un atributo del mismo modelo?
- [?] ¿Tienen proveedores fijos que convenga registrar?
- [?] ¿Hay gafas de sol y líquidos como categorías propias, o van dentro de accesorios? (se mencionan como ventas directas)

Mejoras:
- [M] Código: generar un código interno propio y su código de barras imprimible en etiqueta, con la opción de usar el código del fabricante si lo tiene.
- [M] La plantilla de carga debería ser un archivo de Excel o CSV. Es lo que la dueña ya sabe usar.
- [M] Registrar cada entrada, salida y ajuste como movimiento, para saber quién cambió el stock y cuándo.

Decisiones de H5 (Roger, 06/12/2026), pendientes de validar con la dueña:

| # | Decisión | Estado |
|---|---|---|
| I9 | **Sin stock negativo**: una salida o un traspaso mayor que el stock de la sucursal se rechaza con el disponible | [R] (Roger, 06/12/2026) |
| I10 | **Stock mínimo opcional** por variante; el listado filtra "stock bajo" (stock ≤ mínimo) | [R] (Roger, 06/12/2026) |
| I11 | **Carga masiva solo crea productos nuevos**: un código de modelo que ya existe es un error. El stock inicial entra como *entrada* en la sucursal activa. Todo o nada | [R] (Roger, 06/12/2026) |
| I12 | **Código interno**: correlativo por óptica con prefijo opcional en la configuración (`NT-` → `NT-000123`); se puede escribir a mano. El código de barras del fabricante es otro campo, opcional | [R] (Roger, 06/12/2026) |
| I13 | **Etiquetas Code128** del código interno, generadas en el navegador: hoja A4 o una por etiqueta (50 × 25 mm provisional) | [R] (Roger, 06/12/2026) |
| I14 | **Stock por sucursal** (las campañas también tienen stock). El stock solo cambia con movimientos: entrada, salida, ajuste (se escribe lo contado) y traspaso | [R] (Roger, 06/12/2026) |
| I15 | Las categorías son editables pero **no se eliminan, se desactivan** (regla de no borrar). Una categoría marca si "lleva stock"; las "por pedido" (lentes de contacto) no aceptan movimientos | [R] (Roger, 06/12/2026) |
| I16 | Salida y ajuste piden **motivo** obligatorio; entrada y traspaso, opcional | [R] (decisión técnica, 06/12/2026) |

Preguntas abiertas después de H5:
- [?] ¿Los cristales tienen stock propio? Hoy la categoría "Cristales" de la semilla lleva stock; si se piden al laboratorio, basta con marcarla "por pedido".
- [?] Confirmar que el stock se lleva por sucursal (así se implementó).
- [?] Lista real de tipos de montura, materiales, colores y marcas (los de la semilla son de ejemplo y se editan en Catálogos).
- [?] ¿Gafas de sol y líquidos son categorías propias? (se crean desde Catálogos sin cambiar el sistema).
- [?] Tamaño de la etiqueta y tipo de impresora (A4 común o impresora de etiquetas).
- [?] ¿Qué pasa con el stock que queda en una campaña terminada? Hoy no se puede elegir como sucursal activa, así que ese stock no se puede traspasar de vuelta (habría que permitir traspasos desde campañas terminadas o cerrarlas con un traspaso).

---

## 5. Ventas y órdenes

| # | Requisito | Estado |
|---|---|---|
| V1 | Cobro en dos pasos: **anticipo** al encargar y **saldo** al entregar el lente | [C] (16:58) |
| V2 | **Venta directa** sin refracción: solo montura, gafa de sol, líquido u otro accesorio | [C] (16:58) |
| V3 | Venta de **solo cristal**, cuando el cliente trae su propia montura | [C] (16:58) |
| V4 | Venta de lentes de contacto **por pedido**, sin stock (ver I2) | [C] (13:35) |
| V5 | **Orden impresa** para el paciente. La dueña enviará la foto de la orden que usan hoy y le agregará algunos datos | [C] (07:12) |
| V6 | Queda registrado **quién** hizo cada transacción | [C] (16:58) |

Preguntas:
- [?] Foto del formato actual de orden (pendiente de la dueña).
- [?] ¿Hay un monto mínimo de anticipo? ¿Qué pasa si el cliente no regresa o cancela?
- [?] ¿Qué etapas sigue un trabajo (por ejemplo: encargado, en laboratorio, listo, entregado)? Que la dueña las nombre.
- [?] ¿Qué medios de pago aceptan (efectivo, QR, tarjeta)?
- [?] ¿Emiten factura? ¿Desde otro sistema?
- [?] Devoluciones y anulaciones: ¿quién las autoriza?

Decisiones de H8, parte A (Roger, 08/12/2026), pendientes de validar con la dueña:

| # | Decisión | Estado |
|---|---|---|
| V7 | **Precio fijo**: el producto se vende al precio de venta de su variante y el cristal al de la tarifa vigente del material para la medida de cada ojo; los pone el servidor. Solo el **servicio** lleva precio escrito a mano. **Sin descuentos** hasta que la dueña defina la política | [R] (Roger, 08/12/2026, opción A) |
| V8 | El cristal se vende en **una línea por ojo** con su tarifa; el **total de la venta es la suma de sus líneas** (no depende de la "regla del total" del cotizador, que sigue pendiente) | [R] (Roger, 08/12/2026) |
| V9 | **Anticipo y saldo**: una venta puede registrarse sin pago o con uno o varios pagos (en distintos medios); después se cobran los pagos que hagan falta. **Nunca más que el total** (lo impide también la base). **Sin anticipo mínimo** | [R] (Roger, 08/12/2026) |
| V10 | **Medios de pago**: catálogo editable por óptica (Administración → Medios de pago, permiso `ventas.administrar`); se desactivan, no se borran | [R] (Roger, 08/12/2026) |
| V11 | **Anulación** (`ventas.anular`, motivo obligatorio): se anula la **venta entera**; el stock vuelve a la sucursal de la venta y cada pago recibe una **reversión** (monto negativo) en la sucursal donde se cobró. No se anulan pagos sueltos. Nada se borra | [R] (Roger, 08/12/2026) |
| V12 | **Número de venta**: correlativo por óptica con prefijo opcional en Configuración (`VT-` → `VT-000123`) | [R] (Roger, 08/12/2026) |
| V13 | La venta y cada pago se registran en la **sucursal activa**. Quien no es administrador general ve y cobra solo las ventas de sus sucursales | [R] (Roger, 08/12/2026) |
| V14 | "Convertir en venta" lleva el cristal cotizado (y el paciente, si se usó su medida) a una venta nueva; **la cotización no se guarda** | [R] (Roger, 08/12/2026) |

Preguntas abiertas después de H8, parte A:
- [?] ¿Hay anticipo mínimo? ¿Qué pasa con el anticipo si el cliente cancela o no recoge el trabajo (se devuelve, se retiene, hay plazo)?
- [?] ¿Emiten factura? ¿Desde este sistema u otro? (hoy no se emite nada)
- [?] ¿Hay descuentos o precios especiales? ¿Quién los autoriza?
- [?] ¿Se aceptan devoluciones parciales (un producto de la venta) o solo anular la venta completa?
- [?] ¿Quién autoriza las anulaciones? Hoy, quien tenga `ventas.anular` (la plantilla Vendedor lo trae marcado).
- [?] Lista real de medios de pago (los de la semilla son de ejemplo).

Decisiones de H8, parte B (Roger, 08/12/2026), pendientes de validar con la dueña:

| # | Decisión | Estado |
|---|---|---|
| V15 | **Orden de trabajo** (B1): se crea **sola** al registrar una venta que lleva cristales, en la misma transacción, con los datos del laboratorio escritos en la misma pantalla (laboratorio, montura, fecha prometida, indicaciones; texto libre, todos opcionales). Una orden por venta; una venta sin cristales no tiene orden. Numeración propia por óptica con prefijo opcional en Configuración | [R] (Roger, 08/12/2026) |
| V16 | **Etapas** (B2): catálogo editable y ordenado por óptica (Administración → Etapas de la orden, `ventas.administrar`), **sin reglas de transición**: se pasa a cualquier etapa activa (también hacia atrás) y cada cambio queda en el **historial** con quién, cuándo y una nota opcional. La orden nueva empieza en la primera etapa activa (sin etapas, empieza sin etapa). Una etapa puede marcarse **"cierra la orden"** para separar pendientes de terminadas. Se desactivan, no se borran | [R] (Roger, 08/12/2026) |
| V17 | **Orden imprimible** (B3): vista del navegador en A5, **provisional**; el formato vive en un solo componente para cambiarlo cuando llegue la foto de la orden actual (V5) | [R] (Roger, 08/12/2026) |
| V18 | **Medida usada** (B4): la graduación se **copia** en la orden al crearla. Si el cristal salió de una medida del paciente, se copia la medida completa (con ADD y DIP); si se escribió a mano, esfera, cilindro y eje de las líneas, más ADD y DIP escritos en la sección de la orden. **No se edita después**: un error se corrige anulando la venta. Quien tiene `ventas.ver` ve esos números | [R] (Roger, 08/12/2026) |
| V19 | La orden de una **venta anulada** queda en solo lectura (ni etapa ni datos del laboratorio; lo impide también la base) | [R] (Roger, 08/12/2026) |
| V20 | Pestaña **"Órdenes y pagos"** del paciente (P3): cada venta con fecha, tipo de lente (clasificación del material), material, medida de la orden, total, pagado, saldo y etapa. Exige `ventas.ver` y `pacientes.ver`; respeta las sucursales del usuario | [R] (Roger, 08/12/2026) |

Preguntas abiertas después de H8, parte B:
- [?] Nombres reales de las etapas y cuál "cierra la orden" (las de la semilla son de ejemplo).
- [?] Formato real de la orden impresa (foto pendiente, V5) y qué datos agrega la dueña.
- [?] ¿Se avisa al paciente cuando su trabajo está listo (WhatsApp, llamada)? Hoy no se envía nada.
- [?] ¿Qué pasa con los trabajos que el cliente no recoge (plazo, anticipo)?
- [?] ¿Se registra el laboratorio como catálogo (lista fija) o basta texto libre?

---

## 6. Caja

| # | Requisito | Estado |
|---|---|---|
| K1 | Todos los **ingresos y egresos** de la sucursal | [C] (18:14, 18:22) |
| K2 | Suma todo: anticipos, saldos, ventas directas, pedidos | [C] (16:58) |
| K3 | Cada vendedor ve **su propia caja** | [C] (20:00) |
| K4 | Total por sucursal y detalle de quién realizó cada movimiento | [C] (16:58) |
| K5 | El egreso que genera **anular una venta** (reverso de cada pago) queda a nombre de **quien anula**, en la sucursal donde se cobró ese pago | [R] Roger, 08/12/2026 |
| K6 | Un egreso manual mal registrado **se anula con motivo** (no se borra ni se edita) y deja de sumar. Los movimientos de una venta no se anulan en caja: se anula la venta | [R] Roger, 08/12/2026 |
| K7 | Comprobante de un egreso: **número** (texto) opcional y **archivo** opcional (JPG, PNG, WebP o PDF, hasta 5 MB), guardado como las fotos de la consulta | [R] Roger, 08/12/2026 |

Implementado en H9 (08/12/2026): cada pago genera su ingreso y cada reversión su egreso en la misma transacción (trigger de la base); "Mi caja" (`caja.ver_propia`) y "Caja de la sucursal" (`caja.ver_sucursal`) con totales por medio, por usuario y por sucursal; egresos manuales con tipo de un catálogo editable (`caja.administrar`). Los tipos de egreso de la semilla son de ejemplo.

Preguntas (apertura, cierre y arqueo **no implementados** hasta que la dueña responda):
- [?] ¿Hay apertura y cierre de caja? ¿Por día, por turno o por usuario? ¿Con monto inicial (fondo de cambio)?
- [?] ¿Se puede cobrar una venta sin una caja abierta?
- [?] ¿Qué egresos se registran (gastos menores, pagos a proveedores, compras de pedidos)? Hoy el catálogo es editable.
- [?] ¿Cómo se hace hoy el arqueo? ¿Solo del efectivo o de cada medio de pago? ¿Quién revisa y qué se hace con las diferencias?
- [?] ¿El administrador de sucursal ve la caja de su sucursal? (ver la sección 8). Hoy depende de la casilla `caja.ver_sucursal`.

---

## 7. Reportes e inicio

| # | Requisito | Estado |
|---|---|---|
| R1 | Filtros combinables: **sucursal, usuario y rango de fechas** (un día, varios días, mes, año) | [C] (02:34) |
| R2 | Las **campañas** se manejan como otra sucursal | [C] (02:34) |
| R3 | **Rendimiento por persona**, para calcular comisiones | [C] (02:34) |
| R4 | Panel con: ingresos del mes, monturas vendidas, lo más vendido y lo menos vendido | [C] (01:00, propuesto por Roger y aceptado) |
| R5 | El inicio muestra datos y estadísticas **en tiempo real** | [C] (04:53) |
| R6 | Picos de venta por mes o por año | [C] (02:34) |

Decisiones de H10 (Roger, 08/12/2026, pendientes de validar con la dueña):
| # | Decisión | Estado |
|---|---|---|
| E1 | **Ventas** = total de las ventas vigentes por la fecha de la venta; las anuladas se muestran aparte (cantidad y monto). **Cobrado** = pagos menos reversiones por la fecha y la sucursal del cobro: lo mismo que la caja de esos pagos | [R] Roger, 08/12/2026 |
| E2 | **Monturas vendidas** (R4) = unidades de la categoría elegida en Configuración → "Inicio y reportes". Sin categoría elegida no hay tarjeta. La semilla elige "Monturas" en Norte, de ejemplo | [R] Roger, 08/12/2026 |
| E3 | Los **menos vendidos** incluyen los productos activos que no se vendieron (0 unidades) | [R] Roger, 08/12/2026 |
| E4 | El **inicio** muestra la sucursal activa del selector; los reportes tienen su propio filtro de sucursal o campaña | [R] Roger, 08/12/2026 |
| E5 | El **rendimiento por usuario** se atribuye al **vendedor** de la venta, incluido lo cobrado de sus ventas (en la caja queda a nombre de quien cobró). Sin comisiones | [R] Roger, 08/12/2026 |

Implementado en H10 (08/12/2026): inicio que se actualiza cada 30 s y reportes de ventas por periodo con picos, rendimiento por usuario, productos más y menos vendidos, cristales por material, pacientes nuevos y stock valorizado (con `inventario.ver_costos`), con exportación a Excel y PDF.

Preguntas:
- [?] ¿Cómo se calculan las comisiones? El sistema mostrará el rendimiento; la fórmula de la comisión debe darla la dueña, si se quiere calcular.
- [?] Una campaña: ¿es temporal (con fecha de inicio y fin), tiene su propio stock y su propia caja?
- [?] "Monturas vendidas": ¿es una sola categoría del inventario o varias (por ejemplo, monturas y lentes de sol)?
- [?] ¿Las ventas anuladas deben restar en el rendimiento de quien las vendió? Hoy se muestran aparte y no suman.
- [?] ¿Qué otros reportes usa hoy la óptica (por medio de pago, por paciente, por laboratorio)?

Decisiones tomadas para H2 (pendientes de validar):
| # | Decisión | Estado |
|---|---|---|
| R7 | En el **selector de sucursal activa** solo aparecen las sucursales y campañas **vigentes**: sin fecha de fin o con fecha de fin desde hoy en adelante (hora de La Paz). Las campañas pasadas siguen en la base y en los reportes | [R] (Roger, 06/12/2026) |
| R8 | El **administrador general** elige una sucursal a la vez; el selector **no** tiene la opción "Todas las sucursales". Los reportes tendrán su propio filtro de sucursal (R1) | [R] (Roger, 06/12/2026) |

---

## 8. Usuarios, roles y permisos

| # | Requisito | Estado |
|---|---|---|
| U1 | Al crear un usuario, la administradora **marca las secciones** a las que tiene acceso | [C] (19:29) |
| U2 | **Administrador general:** ve y hace todo | [C] (20:00) |
| U3 | **Administrador de sucursal** (propuesta de Roger): ventas, órdenes e inventario; sin reportes, administración ni usuarios; ver o no ver precios de compra según se marque | [C/?] (20:00) |
| U4 | **Vendedor:** pacientes (afiliación), ventas y órdenes, su propia caja, cotizador; inventario sin costos | [C/?] (20:00, 21:39) |
| U5 | **Personal clínico:** solo historias clínicas | [C/?] (20:00) |
| U6 | Las colaboradoras llenan la afiliación de los pacientes para ahorrar tiempo | [C] (21:39) |
| U7 | **Sin escalada de privilegios:** quien no es administrador general no puede otorgar permisos que él no tiene, ni crear, nombrar o modificar administradores generales, ni restablecer la contraseña de alguien que tenga permisos que él no tiene. Debe quedar al menos un administrador general activo, y nadie se desactiva ni se quita el administrador general a sí mismo | [R] (Roger, 06/12/2026) |
| U8 | **Visor de auditoría** con permiso propio `auditoria.ver` (ninguna plantilla lo premarca) | [R] (Roger, 06/12/2026) |
| U9 | **Logo de la óptica** guardado en la base: PNG, JPG o WebP de hasta 512 KB (SVG no, por seguridad) | [R] (Roger, 06/12/2026) |
| U10 | **Sufijo de usuarios** en la configuración de la óptica (`norte` → `maria.norte`): si está definido, el sistema exige esa forma en los nombres de usuario nuevos o cambiados | [R] (Roger, 06/12/2026) |
| U11 | **Contraseñas** de 8 a 128 caracteres; la administradora fija la inicial y puede restablecerla (cierra las sesiones abiertas de esa persona). No se obliga a cambiarla en el primer ingreso | [R] (Roger, 06/12/2026) |

Propuesta de diseño: los roles son **plantillas** de permisos y, al crear el usuario, la administradora puede marcar o desmarcar módulos. Un permiso aparte, "ver costos", controla el precio de compra.

Preguntas:
- [?] Confirmar los roles reales de la óptica y qué marca cada uno.
- [?] Roger propuso que el administrador de sucursal no vea la caja, pero la dueña pide caja por sucursal. ¿Quién ve la caja de cada sucursal?
- [?] ¿Un usuario puede trabajar en varias sucursales?
- [?] Una campaña que todavía no empezó (fecha de inicio futura): ¿se puede elegir ya como sucursal activa para preparar cosas? Hoy sí (solo se excluyen las terminadas, R7).
- [?] Cuando un usuario trabaja en varias sucursales, ¿el sistema debe recordar la última sucursal elegida en cualquier equipo, o basta con que la recuerde cada equipo? Hoy la recuerda cada navegador.
- [?] Datos de contacto de la óptica: hoy teléfono, WhatsApp, correo, dirección y sitio web. ¿Hace falta NIT, razón social u otros datos para las impresiones?
- [?] ¿Todo usuario necesita correo? Hoy es obligatorio (el nombre de usuario es opcional).
- [?] Fechas de las campañas: hoy son opcionales. ¿Se exige fecha de fin?
- [?] ¿Quién debe ver la auditoría además de la dueña? Hoy, solo quien tenga `auditoria.ver` marcado (o el administrador general).
- [?] Las tres plantillas (Administrador de sucursal, Vendedor, Clínico) siguen siendo propuesta: confirmar los roles reales y qué marca cada uno.

---

## 9. Web y catálogo

| # | Requisito | Estado |
|---|---|---|
| W1 | Se hace **al final**, cuando el inventario esté definido | [C] (02:30, 04:00) |
| W2 | Muestra productos del inventario que la dueña elija publicar | [C] (02:30) |
| W3 | Necesita más trabajo de diseño; la dueña buscará referencias que le gusten | [C] (04:00) |
| W4 | **Una web por óptica**: el servidor fija qué óptica muestra (`WEB_ORGANIZACION`, su slug); el visitante no puede elegir otra. La web lee solo lo publicado de esa óptica | [R] (Roger, 09/12/2026) |
| W5 | **Todo el contenido es administrable** desde el sistema (Web y catálogo, permiso `web.administrar`): portada, servicios (hasta 8, con íconos de una lista fija), catálogo, nosotros, contacto, mapa, horarios, redes y textos para buscadores. Lo que falta se muestra como **marcador** entre corchetes, sin inventar datos de la óptica | [R] (Roger, 09/12/2026) |
| W6 | **Publicar desde Inventario**: casilla "Publicar en la web", nombre y descripción públicos opcionales, hasta 8 fotos (la primera es la portada) y casilla **"Mostrar precio"** (precio de venta de las variantes activas: "Bs X" o "Desde Bs X"; sin marcar, "Precio a consultar"). **Nunca** se publican costos, stock, códigos internos ni proveedores. Un producto desactivado no se publica | [R] (Roger, 09/12/2026) |
| W7 | **Promociones** con título, descripción, condiciones, imagen opcional y vigencia por fechas de La Paz (desde/hasta incluidos); cuenta regresiva opcional. Se desactivan, no se borran | [R] (Roger, 09/12/2026) |
| W8 | Contacto por **WhatsApp** con el mensaje ya escrito (en el producto, con su nombre). Sin WhatsApp propio de la web se usa el de Configuración. El mapa de Google se carga solo cuando el visitante lo pide | [R] (Roger, 09/12/2026) |

Implementado en H12 (09/12/2026). Preguntas para la dueña:
- [?] Textos reales: titular y subtítulo de la portada, servicios que ofrece, historia de "Nosotros" (hoy son marcadores o textos de ejemplo).
- [?] Fotos propias: portada, local y productos (sin fotos, el catálogo muestra un dibujo de montura).
- [?] ¿Se muestran los precios en la web? ¿En todos los productos o solo en algunos?
- [?] WhatsApp, horarios, dirección, enlace de Google Maps y redes sociales reales.
- [?] ¿Promociones que se piensan publicar (campañas escolares, segunda montura…) y sus condiciones?
- [?] Dominio de la web (H11-P2) y logo con "ÓPTICA" (D5).

---

## 10. Diseño e interfaz

| # | Requisito | Estado |
|---|---|---|
| D1 | Tema **claro y oscuro**, a elección de cada usuario | [C] (25:42–29:24) |
| D2 | Menú lateral que se **reduce a iconos** | [C] (25:42–29:24) |
| D3 | Pensado también para el **celular** | [C] (29:15) |
| D4 | Colores aprobados: predomina el blanco; menú lateral negro y dorado | [C] (29:42) |
| D5 | Logo: debajo de NALUX debe decir **"ÓPTICA"** en lugar de "VISION". La dueña enviará esa versión | [C] (25:54) |
| D6 | Opciones de contraste del logo (un toque de blanco con el dorado), para definir el logo final | [C] (29:56) |

**Sistema de diseño (08/12/2026, aplicado sin cambiar reglas de negocio, API ni base de datos):** tokens de tipografía, espaciado, radios, sombras y alto de controles en `frontend/src/app/globals.css` (`:root`); objetivo táctil de 44 px; contraste WCAG AA en ambos temas; tablas que en el celular se ven como tarjetas; filtros plegables en el celular; resumen fijo en la venta nueva; accesos directos a los flujos diarios en el inicio; "Cerrar consulta" separado de "Guardar".

**Rediseño del sistema interno (09/12/2026, aprobado por Roger; sin cambiar reglas, API ni base de datos):** el sistema usa el mismo lenguaje que la web pública. Tokens de marca compartidos en `frontend/src/app/tokens.css` (negro profundo, blanco cálido, dorado como acento fino; movimiento de 150–200 ms) y la capa visual del sistema en `frontend/src/app/sistema.css`. Cinzel solo en la marca y en los títulos de inicio y de las páginas principales de módulo; Inter en todo lo demás. Inicio tipo panel: saludo con fecha y sucursal, accesos rápidos, indicadores con comparación (hoy vs. ayer, mes vs. el mismo tramo del mes anterior) y mini gráficos con datos reales de los reportes (solo con `reportes.ver`). Encabezado común con migas de pan en todas las páginas; fichas de paciente, venta y consulta con cabecera tipo perfil; línea de tiempo de etapas y pagos; avatares con iniciales en pacientes y usuarios; filtros cortos como chips; estados vacíos con ilustración; esqueletos de carga; acciones de la consulta fijas al pie; buscador global con Ctrl+K (pacientes, productos y ventas, con los listados existentes).

Dudas nuevas para la dueña:

| # | Pregunta | Estado |
|---|---|---|
| D7 | ¿Qué accesos directos quiere en el inicio y en qué orden? Hoy: buscar paciente, nueva consulta, cotizar, nueva venta y ver caja, según los permisos de cada persona | [P] |
| D8 | En el celular, ¿qué datos de un paciente deben verse primero en la lista? Hoy: nombre, C.I., celular, edad, tipo, sucursal y estado | [P] |
| D9 | ¿Qué indicadores quiere ver primero en el inicio? Hoy la cifra destacada es "Ventas de hoy"; las comparaciones y tendencias solo las ve quien tiene permiso de reportes | [P] |

---

## 11. Cronograma mencionado en la reunión

| Fecha | Compromiso |
|---|---|
| Viernes 11/12 (si se adelanta) o lunes **15/12** (fecha firme) | Mostrar avances con las bases de cada módulo |
| 30/12 o 03–04/01/2027 | Prototipo publicado en la web para que la dueña lo use con datos |
| Del 03–04/01 al **fin de enero** | Pruebas con la versión de desarrollo y ajustes |
| Antes de las pruebas | Plantilla de inventario lista para cargar datos reales |

---

## 12. Puntos a comparar con la propuesta firmada [A]

- **Carga masiva:** la propuesta excluye "la carga masiva de información histórica", pero en la reunión se acordó una plantilla para cargar el inventario. Conviene dejar por escrito que la plantilla de inventario (y quizá la de precios del cotizador) sí está incluida.
- **Anticipo:** en el audio se habla de Bs 1.500; la propuesta dice Bs 1.666,67 por pago.
- **Exportación a Excel y PDF, tema claro y oscuro, y menú reducible:** no figuran en la propuesta, pero se acordaron en la reunión.
- **Ampliaciones clínicas** (biomicroscopía, tonometría, retinoscopía): quedan para después, fuera de la primera etapa.
- **Comisiones:** el sistema mostrará el rendimiento por persona. Calcular comisiones requiere que la dueña defina la regla.

---

## 12 bis. Publicación y hosting (H11) [P]

El hosting lo proveerá NALUX y aún no está definido. Roger (08/12/2026) pidió preparar todo con valores por defecto y dejar estas preguntas pendientes. La guía está en `docs/despliegue.md`.

| # | Pregunta pendiente [P] | Valor por defecto mientras tanto |
|---|---|---|
| H11-P1 | ¿Qué proveedor y sistema operativo tendrá el servidor? | VPS con Ubuntu 24.04 LTS |
| H11-P2 | ¿Qué dominio? ¿Un solo dominio o subdominios separados para la web y la API? | Un solo dominio; Nginx envía `/api` a la API (`DOMINIO-PENDIENTE` en las plantillas) |
| H11-P3 | ¿Dónde se guardará la copia externa de los respaldos (fuera del servidor)? | Copia con rclone preparada y **desactivada** (`COPIA_EXTERNA` vacío); hasta entonces, solo en el VPS con aviso |
| H11-P4 | ¿A qué correo deben llegar los avisos (por ejemplo, un respaldo fallido)? | `CORREO_AVISOS` vacío, para completar después |
| H11-P6 | ¿Cuánto tiempo se conserva la auditoría (quién vio o cambió qué)? | Se conserva todo; solo se limpian intentos de ingreso (> 30 días) y sesiones viejas (> 90 días) |
| H11-P5 | Datos reales de NALUX: nombre legal de la óptica, sucursal principal y nombre, correo y usuario de la administradora | Se piden al ejecutar `pnpm db:crear-organizacion`; nunca se guardan en el repositorio |

---

## 13. Pendientes de la dueña

1. Lista de evaluaciones principales de la consulta (C4).
2. Foto de la orden que entregan hoy (V5) y nombres de las etapas de un trabajo (V16).
3. **Tabla de precios del cotizador** por material y rango de medidas (Q).
4. Logo con "ÓPTICA" (D5).
5. Respuesta a las preguntas [?].
6. Referencias de diseño para la web (W3) y contenido real: textos, fotos, WhatsApp, horarios, mapa, redes y si se muestran precios (sección 9).
7. Datos del hosting y de la publicación (H11-P1 a H11-P5, sección 12 bis).
