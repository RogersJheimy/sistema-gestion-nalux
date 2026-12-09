# Guion de la demostración para la dueña

Recorrido de **10 minutos** por el flujo completo de un cliente: registrar al paciente, la consulta, cotizar, la venta con anticipo, la orden de trabajo, el pago del saldo, la caja y los reportes. Después vienen las **preguntas pendientes**, ordenadas por lo que bloquean, y la **lista de lo que la dueña debe entregar**.

Todos los datos de la demostración son **ficticios**. Los precios, materiales, etapas, medios de pago y tipos de egreso llevan "(ejemplo)", porque los reales los define la dueña.

---

## 1. Antes de empezar (15 minutos antes)

1. **Dejar la óptica de la demostración limpia** (borra solo "Óptica Demo" y la vuelve a cargar con fechas hasta hoy; lo que se registró en una demostración anterior desaparece):

   ```powershell
   pnpm db:semilla-demo -- --rehacer
   ```

   Debe terminar con "Óptica Demo cargada: 25 pacientes, 30 ventas, 21 órdenes." Solo funciona en una base `_dev`.
2. **Levantar el sistema**: en VS Code, la tarea "NALUX: levantar sistema" (o `pnpm dev:backend` y `pnpm dev:frontend`). Comprobar que `http://localhost:4000/api/salud` diga `"baseDatos":"ok"`.
3. Abrir `http://localhost:3000/login` en el navegador, en **tema claro**, con la ventana a pantalla completa. Si se mostrará en el celular, abrir la misma dirección desde un equipo de la misma red, cambiando `localhost` por la IP de la computadora.
4. Tener a mano los usuarios de la demostración. Todos usan la contraseña de desarrollo `Demo-2026!`:

   | Usuario | Rol de ejemplo | Para mostrar |
   |---|---|---|
   | `admin.demo` | Administradora general | El recorrido completo |
   | `optometrista.demo` | Optometrista | Que solo ve pacientes, historia clínica y cotizador |
   | `vendedora.demo` | Vendedora | Que no ve costos ni la caja de la sucursal, solo la suya |
   | `encargada.demo` | Encargada de sucursal | Caja de su sucursal, egresos y reportes |

5. Datos ya cargados en "Óptica Demo":
   - 2 sucursales (Centro y Plaza) y la campaña "Campaña Colegio Demo", vigente.
   - 25 pacientes, propios y externos, registrados durante 8 semanas; 3 de ellos en la campaña.
   - 17 consultas cerradas y 2 en borrador. 7 recetas externas.
   - 30 ventas: con cristales y orden de trabajo, y de mostrador. Algunas tienen saldo y 4 órdenes están atrasadas.
   - Egresos de caja, traspaso de stock y la auditoría de todo lo anterior.

## 2. Recorrido de 10 minutos

Paciente que se registra en vivo: **Teresa Gómez Demo**, C.I. `8000199`, nacida el 20/05/1984, celular `71000199`, docente. Todo con `admin.demo` en **Sucursal Centro**.

| Min. | Pantalla | Qué hacer | Qué decir o señalar |
|---|---|---|---|
| 0:00 | **Ingreso e inicio** | Ingresar con `admin.demo`. | El menú muestra solo lo que cada persona tiene permitido. Las cifras del día son de la **sucursal activa** (selector de arriba) y se actualizan solas. "Para continuar" lista las consultas en borrador y las ventas con saldo. |
| 1:00 | **Pacientes → Nuevo paciente** | Registrar a Teresa con los datos de arriba. Antes, escribir "Mariela Choque" en la búsqueda del listado para mostrar que encuentra sin tildes ni mayúsculas. | Se registra en la sucursal activa. El C.I. repetido no se acepta, y un nombre más fecha de nacimiento repetidos piden confirmación. Los pacientes **no se borran**: se desactivan. |
| 2:00 | **Consulta clínica** | Desde la ficha de Teresa, "Nueva consulta". Motivo, y en **Refracción final**: OD −1.50 / −0.50 / 180, OI −1.25, DIP 31 y 31. **Cerrar consulta**. | Cinco pasos, con borrador que se puede guardar. Al cerrar, la refracción final queda como **medida del paciente** y la consulta ya no se edita (solo notas). Mostrar "Imprimir receta" (formato provisional). |
| 3:30 | **Cotizador** | Material **102**, "Usar medida del paciente" → Teresa → **Cotizar**. | Precio **por ojo** según el rango de esfera y cilindro: Bs 150 cada ojo con la tarifa de ejemplo. Aviso: **falta la regla del total**, que debe definir la dueña. La cotización no se guarda ni toca el stock. |
| 4:30 | **Convertir en venta** | Agregar el producto "clásica" (montura **OD-000001**, Bs 350). Llenar la orden: laboratorio, montura y fecha prometida. Anticipo **Bs 300 en efectivo**. **Registrar venta**. | Los precios los pone el sistema (inventario y tarifas). La orden de trabajo se crea **sola** con la graduación copiada. Resumen: **total 650, pagado 300, saldo 350**. El stock de la montura baja en Centro. |
| 6:00 | **Orden de trabajo** | En la venta, bloque de la orden: **Cambiar etapa** a "En laboratorio". Abrir **Imprimir orden**. | Cada cambio de etapa queda en el historial con quién y cuándo. Las etapas y el formato impreso son de ejemplo: los define la dueña. Pestaña **Órdenes de trabajo**: pendientes y atrasadas. |
| 7:00 | **Pago del saldo** | En la misma venta: **Registrar pago** de **Bs 350 por QR**. | La venta queda sin saldo. Ficha de Teresa → pestaña **"Órdenes y pagos"**: su historial de compras. |
| 7:45 | **Caja** | Abrir Caja: "Mi caja" de hoy y "Caja de la sucursal". | Cada pago entró solo como ingreso: **Bs 650 hoy** en Mi caja (300 + 350), por medio de pago. Mostrar **Registrar egreso** con comprobante. Si se anula una venta, sus pagos salen como egreso. **Apertura, cierre y arqueo esperan las reglas de la dueña.** |
| 8:45 | **Reportes** | "Este mes" y luego "Mes pasado"; pestañas **Por usuario**, **Productos** y **Stock valorizado**. | Ventas por día con el pico, rendimiento por vendedor (**sin comisiones** hasta tener la regla), más y menos vendidos y stock a costo (solo con permiso de costos). Todo se exporta a Excel y PDF. |
| 9:30 | **Permisos** (cierre) | Salir e ingresar con `vendedora.demo`, o mostrar Administración → Usuarios. | Las casillas de cada usuario: la vendedora no ve costos, reportes ni la caja de la sucursal. Todo queda en **Auditoría**. |

Si sobra tiempo:
- el **tema oscuro** (botón de la luna) y el **menú reducido**;
- el **celular**: las tablas se ven como tarjetas, la venta tiene el resumen abajo, la consulta pasa por sus pasos deslizando;
- **Inventario**: carga masiva desde Excel y etiquetas con código de barras;
- **Campaña**: elegir "Campaña Colegio Demo" en el selector y ver su inicio.

Si algo falla durante la demostración, seguir con la siguiente pantalla. Al terminar, `pnpm db:semilla-demo -- --rehacer` deja todo como al principio.

---

## 3. Preguntas pendientes para la dueña (por lo que bloquean)

Tomadas de `docs/requisitos-nalux.md`, que tiene el detalle y el minuto del audio de cada una. Las marcadas **[R]** ya están aplicadas con una decisión provisional de Roger: basta con confirmarlas o corregirlas.

### Prioridad 1 · Bloquean el prototipo con datos reales (fin de diciembre)

1. **Hosting (H11-P1 a P5):** proveedor del servidor, dominio, dónde guardar la **copia externa** de los respaldos, correo para avisos y los datos de la óptica para crear su cuenta: nombre, sucursal principal y nombre, correo y usuario de la administradora.
2. **Tabla de precios del cotizador:** para cada material, los rangos de esfera y cilindro y su precio por ojo.
   - ¿Los rangos van de 0.25 en 0.25 y son cerrados?
   - ¿El cilindro es siempre negativo?
   - ¿El eje o la ADD cambian el precio?
3. **Regla del total del cotizador:** ¿suma de los dos ojos, precio por par o el del ojo de mayor medida? (Q13; hoy solo muestra el precio por ojo).
4. **Medios de pago reales** y **tipos de egreso** (hoy son de ejemplo y editables).
5. **Etapas reales de un trabajo** y cuál cierra la orden (V16; hoy "Encargado, En laboratorio, Listo para entregar, Entregado", de ejemplo).
6. **Roles reales y qué casillas marca cada uno.** ¿Quién ve la caja de cada sucursal? ¿Quién puede anular ventas? (U7–U11; hoy hay plantillas de ejemplo).

### Prioridad 2 · Bloquean caja, ventas y comisiones

7. **Caja:**
   - ¿Hay apertura y cierre? ¿Por día, por turno o por usuario? ¿Con fondo de cambio?
   - ¿Se puede cobrar sin caja abierta?
   - ¿Cómo se hace el arqueo y qué se hace con las diferencias?
8. **Anticipo:** ¿hay un monto mínimo? ¿Qué pasa si el cliente cancela o no recoge el trabajo: se devuelve, se retiene, hay plazo?
9. **Comisiones:** ¿se calculan? ¿Con qué fórmula? Hoy solo se muestra el rendimiento por vendedor (E5).
10. **Factura:** ¿se emite? ¿Desde este sistema o desde otro?
11. **Descuentos y precios especiales:** ¿existen? ¿Quién los autoriza? Hoy no hay descuentos (V7).
12. **Devoluciones:** ¿se devuelve parte de una venta, o solo se anula la venta completa (V11)?

### Prioridad 3 · Consulta clínica

13. **Evaluaciones principales** de la primera etapa: ¿son las de las imágenes que entregó? (C4).
14. **Presión intraocular:** ¿entra ahora o queda para después con la tonometría? Hoy se activa por óptica en la configuración (C12).
15. ¿Qué evaluaciones llevan valor de **ambos ojos (AO)**? (C8).
16. **Control:** ¿es una fecha, indicaciones o ambas? ¿Qué significa "CCA"? ¿Qué se anota en la cuadrícula de la lámpara de hendidura?
17. **Valores permitidos y pasos** de esfera, cilindro y eje (C13; hoy solo se valida el formato).
18. ¿Quién registra la consulta, médico u optometrista, y debe figurar su nombre en la receta?
19. ¿Se pueden agregar fotos a una consulta ya cerrada? Hoy sí, y quedan auditadas.
20. ¿Se avisa al paciente cuando su trabajo está listo (WhatsApp, llamada)?

### Prioridad 4 · Inventario y pacientes

21. ¿Los **cristales tienen stock** o se piden al laboratorio, como los lentes de contacto?
22. **Listas reales:** tipos de montura (aclarar "lenteras"), materiales, colores y marcas. ¿Gafas de sol y líquidos son categorías propias?
23. **Etiquetas:** tamaño y tipo de impresora (A4 común o de etiquetas).
24. **Stock de una campaña terminada:** ¿cómo vuelve a la sucursal?
25. **Pacientes:**
    - Formato del Nº de historia clínica (P7).
    - ¿El C.I. lleva extensión o complemento?
    - ¿Qué más datos de afiliación hacen falta ("y demás", P10)?
    - ¿Un paciente puede pasar de propio a externo?
    - ¿Quién puede desactivar pacientes?
26. ¿Todo usuario necesita correo? ¿Las campañas deben tener fecha de fin obligatoria? ¿Hace falta NIT o razón social en las impresiones?

### Prioridad 5 · Confirmar decisiones provisionales [R]

Mostrarlas en la demostración y preguntar "¿así está bien?":

| Módulo | Decisiones provisionales |
|---|---|
| Pacientes | C.I. opcional y único; duplicados; desactivar con `pacientes.editar`; exportación (P6–P11) |
| Clínica | Antecedentes precargados; ADD y DIP por ojo; borrador solo de quien lo abrió; fotos (C7–C14) |
| Cotizador | Tarifas por rango; eje y ADD no cambian el precio; receta externa; "usar medida" (Q11–Q18) |
| Inventario | Sin stock negativo; código interno; carga masiva; etiquetas (I9–I16) |
| Ventas y órdenes | Precio fijo; anticipo libre; anulación completa; orden automática; etapas sin reglas (V7–V20) |
| Caja | Reverso a nombre de quien anula; egresos anulables; comprobantes (K5–K7) |
| Reportes | Cuadre ventas/cobrado; monturas vendidas; rendimiento sin comisiones (E1–E5) |
| Usuarios | Sin escalada de permisos; visor de auditoría; contraseñas (U7–U11) |

### Prioridad 6 · Diseño y web (al final, como acordamos)

27. Accesos directos del inicio y su orden (D7). Qué datos del paciente ver primero en el celular (D8).
28. Referencias de diseño para la web y el catálogo (W3).

---

## 4. Lo que la dueña debe entregar

| # | Entregable | Para qué | Formato sugerido |
|---|---|---|---|
| 1 | **Tabla de precios del cotizador** | Cargar los materiales y sus tarifas reales | Excel con la plantilla de Cotizador → Carga masiva (o la lista del laboratorio) |
| 2 | **Evaluaciones de la consulta** que se usan hoy | Ajustar el formulario clínico | Lista o foto de la ficha marcando lo que se llena |
| 3 | **Foto de la orden de trabajo** que entregan hoy | Formato impreso de la orden y de la receta | Foto clara, de frente |
| 4 | **Etapas de un trabajo** y cuál lo cierra | Catálogo de etapas | Lista en orden |
| 5 | **Reglas de caja:** apertura, cierre, arqueo, fondo de cambio, anticipo mínimo y cancelaciones | Terminar el módulo de caja | Explicación de cómo se hace hoy |
| 6 | **Logo con "ÓPTICA"** | Sistema, impresiones y web | PNG o SVG de buena calidad, con fondo transparente |
| 7 | **Datos del hosting** (H11-P1 a P5) | Publicar el prototipo | Proveedor, dominio, destino de la copia de respaldos, correo de avisos y datos de la administradora |
| 8 | Medios de pago, tipos de egreso y roles con sus casillas | Configurar la óptica real | Lista |
| 9 | Inventario inicial | Cargar productos reales antes de las pruebas de enero | Excel con la plantilla de Inventario → Carga masiva |
