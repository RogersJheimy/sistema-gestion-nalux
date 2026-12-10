# Revisión general del sistema NALUX

Fecha: 10/12/2026 · Alcance: frontend, backend, base de datos, scripts y despliegue (commit `175728d`).
Modo de la revisión: solo lectura. Las correcciones aprobadas por Roger se hicieron después, el mismo día (sección 8); cada hallazgo indica su **Estado**.
La revisión original no cambió código. Las pruebas de flujo y de concurrencia se hicieron contra la API local (`nalux_dev`, Óptica Demo, datos ficticios); dejaron pacientes y ventas de prueba que `pnpm db:semilla-demo -- --rehacer` elimina.

## 1. Resumen ejecutivo

El sistema está bien construido para su etapa. La base de datos es la que garantiza las reglas importantes (aislamiento por óptica con RLS, totales, pagos, stock, caja), y eso es lo más valioso: un error en el backend no rompe el aislamiento ni los saldos.

- **Aislamiento por óptica: sólido.** RLS en todas las tablas de negocio, la óptica sale siempre del token firmado, la API se niega a arrancar con un rol que se salta RLS, claves foráneas compuestas. No se encontró ninguna fuga.
- **Permisos: completos.** Todos los endpoints no públicos tienen permiso; las excepciones están justificadas.
- **Flujo de punta a punta: cuadra.** Paciente → consulta → medida → cotización → venta con anticipo → orden → saldo → caja → reportes → inicio → ficha del paciente: las cifras coinciden en todos los pasos (detalle en la sección 4).
- **Sin hallazgos críticos.** Hay **3 altos**: un interbloqueo real entre ventas simultáneas (500 en 5 de 30 intentos), la falta de copia externa de los respaldos y la falta de integración continua.
- El resto son medios y bajos: una regla clínica (C10) que no se aplica al subir fotos, errores 500 en carreras que deberían ser 409, CSP con `'unsafe-inline'`, índices faltantes, crecimiento sin purga de tablas de sistema, código de archivos repetido.

| Severidad | Cantidad | Resueltos (10/12/2026) |
|---|---|---|
| Crítico | 0 | — |
| Alto | 3 | 2 + A2 preparado (falta el destino) |
| Medio | 8 | 7 + M8 parcial |
| Bajo | 9 | 5 |

## 2. Arquitectura actual

```
 Navegador (sistema /sistema/*, web pública /, ingreso /login)
        │  cookie httpOnly nalux_sesion (JWT 8 h con sid) · X-Sucursal-Id
        ▼
 ┌─────────────────────────── Next.js 15 (puerto 3000) ───────────────────────────┐
 │ middleware.ts (protege /sistema) · lib/api.ts (único cliente HTTP)             │
 │ SesionProvider/useSesion · components/ui · páginas por módulo                  │
 │ web pública: render en servidor (lib/web-servidor.ts → API_URL)                │
 │ next.config.mjs: /api/* → API (rewrite) · CSP y encabezados en producción     │
 └──────────────────────────────────────┬─────────────────────────────────────────┘
                                        ▼  /api
 ┌─────────────────────────── NestJS 11 (puerto 4000) ────────────────────────────┐
 │ configurar-app: encabezados, CORS (WEB_ORIGIN), JSON ≤ 1 MB, ValidationPipe    │
 │ Guards globales: SesionGuard → PermisosGuard → SucursalGuard                   │
 │ ContextoOrganizacionInterceptor: transacción + SET LOCAL app.organizacion_actual│
 │ Módulos: auth · administracion · pacientes · clinica · cotizador · inventario  │
 │          ventas (ventas, pagos, órdenes, etapas) · caja · reportes · web        │
 │ comun/: paginación, auditoría, contadores, exportación, excel, archivos, errores│
 └───────────────┬───────────────────────────────────────────┬────────────────────┘
                 ▼ rol nalux_app (sin BYPASSRLS, sin DELETE)  ▼ ARCHIVOS_DIR
 ┌──────────── PostgreSQL ─────────────────────────┐   fotos clínicas, comprobantes
 │ RLS: organizacion_id = app_organizacion_actual() │   de caja, imágenes web
 │ Triggers: stock, totales, pagos→caja, etapas,    │   (servidos solo por la API)
 │   protección de cerradas/anuladas (NX001–NX008)  │
 │ Funciones SECURITY DEFINER con search_path fijo  │
 │ Migraciones V001–V013 con .down.sql (dueño nalux)│
 └──────────────────────────────────────────────────┘
 Despliegue (preparado, sin desplegar): Nginx → systemd (web, api) · respaldo.sh (cron 03:00)
```

Dependencias entre módulos: `ventas` usa `cotizador` (precio de cristales) e `inventario` (stock vía `bloquear_stock`); `ordenes` vive dentro de `ventas`; `caja` no llama a `ventas`: recibe los pagos por el trigger `registrar_pago_en_caja()`; `reportes` lee de todas las tablas. No hay ciclos.

## 3. Hallazgos

Formato: **evidencia** (archivo:línea) · **impacto** · **solución propuesta**.

### Altos

**A1. Interbloqueo entre ventas simultáneas con varios productos → 500.**
- Evidencia: `backend/src/ventas/ventas.service.ts:279-280` bloquea el stock de cada variante en el orden en que llegan las líneas (`Map` por orden de inserción). Prueba: 30 ventas simultáneas, la mitad con [A, B] y la otra mitad con [B, A]: **25 × 201 y 5 × 500**. Log de la API: `40P01 se ha detectado un deadlock` en `bloquear_stock(uuid,uuid)` (`database/migraciones/V006__inventario.sql:214-234`).
- Impacto: en la óptica, dos vendedoras que cobran a la vez un estuche y un líquido pueden recibir "Internal server error". La base revierte bien (no hay datos dañados), pero la venta no se registra y el mensaje no orienta.
- Solución: bloquear las variantes en un orden fijo (ordenar los `varianteId` antes del bucle) en `ventas.crear`, en `movimientos.service.ts:171` (traspasos) y en `anular`. Además, mapear `40P01`/`40001` a 409 "Otra operación usó el mismo stock, vuelve a intentar" o reintentar una vez. Prueba: el mismo escenario de ventas cruzadas en `ventas.e2e-spec.ts`, sin ningún 500.
- **Estado: resuelto.** Bloqueo en orden fijo por id de variante en `ventas.crear` y `anular`, y por id de sucursal en los traspasos (`movimientos.service.ts`); 40P01 → 409 por el filtro global (M3). Prueba: `concurrencia.e2e-spec.ts` (ventas y traspasos cruzados sin ningún error; sin la corrección, la prueba falla).

**A2. Los respaldos solo quedan en el mismo servidor.**
- Evidencia: `docs/despliegue.md:9` ("Falta la copia externa"); `despliegue/respaldo.sh` guarda en `/var/backups/nalux`.
- Impacto: si se pierde o se compromete el VPS se pierden la base, las historias clínicas y las fotos. Para vender el sistema a otras ópticas es un requisito básico.
- Solución: copia externa cifrada (rclone/restic a un almacenamiento de otro proveedor) en `respaldo.sh`, con aviso si falla, y una restauración de prueba mensual documentada. Depende de H11-P3 (hosting): se puede dejar listo y configurable por variable.
- **Estado: preparado, desactivado.** `respaldo.sh` sube el trío con rclone, lo verifica con `rclone check` y aplica `RETENER_EXTERNA_DIAS`; si falla conserva el respaldo local, sale con error y avisa. Se activa con `COPIA_EXTERNA` (vacío por defecto) cuando haya destino (H11-P3); pasos en `docs/despliegue.md` → «Copia externa de respaldos». Probado en local con un rclone simulado (copia, fallo y desactivada).

**A3. No hay integración continua.**
- Evidencia: no existe `.github/` ni otro CI; las 318 pruebas e2e, `typecheck` y `build` solo corren a mano.
- Impacto: un cambio que rompa el aislamiento o un cuadre puede llegar a producción sin que nadie corra las pruebas. Es el control que más protege las reglas 4 y 5 de CLAUDE.md.
- Solución: flujo de GitHub Actions con PostgreSQL de servicio: `pnpm install --frozen-lockfile`, `typecheck`, `build`, `db:migrar` → `db:revertir` → `db:migrar` sobre una base `_test` y `pnpm test:e2e`. Exigirlo antes de desplegar.
- **Estado: resuelto.** `.github/workflows/ci.yml`: en cada push y pull request, PostgreSQL 16 de servicio, typecheck, build, migrar → revertir → migrar → semilla y `pnpm test:e2e`.

### Medios

**M1. Subir fotos al borrador de otro profesional se salta C10.**
- Evidencia: `backend/src/clinica/adjuntos.service.ts:43` (`subir`) no llama a `borradorPropio`; `quitar` sí lo hace. La prueba `clinica.e2e-spec.ts:415` solo cubre quitar.
- Impacto: cualquiera con `clinica.registrar` puede agregar fotos a un borrador ajeno, contra C10 ("solo lo editan quien lo abrió o la administradora general"). En una consulta cerrada subir está permitido a propósito.
- Solución: en `subir`, si la consulta está en borrador, exigir `borradorPropio`. Prueba: otro clínico → 403 al subir a un borrador ajeno; 201 en una cerrada.
- **Estado: resuelto.** `adjuntos.service.ts` exige ser quien abrió el borrador o la administradora general. Prueba en `clinica.e2e-spec.ts` (403 sin fila ni archivo; la administradora sí).

**M2. Dos anulaciones simultáneas de la misma venta → 500.**
- Evidencia: `ventas.service.ts:516-519`: `ficha()` comprueba "ya anulada" **antes** del `SELECT … FOR UPDATE`; la segunda petición espera el bloqueo, sigue y choca con el trigger `proteger_venta_anulada()` (NX003) en el `UPDATE` de la línea 554, que no se traduce. Prueba: respuesta 201 + 500; los datos quedan bien (una sola reversión).
- Impacto: mensaje "Internal server error" ante un doble clic; ruido en los registros.
- Solución: volver a leer el estado después del `FOR UPDATE` (o tomar el bloqueo primero) y traducir NX003 a 409. Prueba: dos anulaciones a la vez → 201 y 409.
- **Estado: resuelto.** El estado se vuelve a leer con el `FOR UPDATE` tomado. Prueba: dos anulaciones a la vez → 201 y 409, una sola reversión y un solo egreso de caja.

**M3. Los códigos de la base (NX00x, 40P01, 23505) se traducen caso por caso.**
- Evidencia: `caja.service.ts:304`, `adjuntos.service.ts:100`, `ordenes.service.ts:427`, `ventas.service.ts:480`… Cada servicio decide; lo que no se traduce sale como 500 (M2 es un ejemplo).
- Impacto: inconsistencias y 500 en casos raros.
- Solución: un `ExceptionFilter` global que convierta NX003/NX002/NX008 → 409, NX004 → 400, 23505 → 409 y 40P01/40001 → 409 "vuelve a intentar", dejando los mensajes específicos donde ya existen.
- **Estado: resuelto.** `comun/filtro-errores-base.ts` (registrado en `configurar-app.ts`): 40P01/40001/55P03 → 409 «vuelve a intentarlo», NX001–NX008 y 23505 → 400/409; lo demás sigue en 500 sin detalles. Pruebas en `concurrencia.e2e-spec.ts`.

**M4. CSP de producción con `'unsafe-inline'` en scripts.**
- Evidencia: `frontend/next.config.mjs:19`. El único script en línea propio es `SCRIPT_PREFERENCIAS` (`app/sistema/layout.tsx:17`).
- Impacto: si apareciera una inyección de HTML (por ejemplo en textos de la web pública administrables), la CSP no la frenaría. No se encontró ninguna inyección hoy (React escapa y no hay otro `dangerouslySetInnerHTML`).
- Solución: CSP con *nonce* generado en `middleware.ts` (Next lo propaga a sus scripts) o hash del script de preferencias; quitar `'unsafe-inline'` de `script-src`.
- **Estado: resuelto.** La CSP la pone `middleware.ts` con un nonce por petición (`'nonce-…' 'strict-dynamic'`, sin `'unsafe-inline'` en scripts); el script del tema lleva el nonce y las páginas se generan en cada petición. Verificado con `next start` (producción): ingreso, inicio y web pública sin errores de consola y todos los scripts con nonce.

**M5. La carga masiva de inventario inserta fila por fila.**
- Evidencia: `backend/src/inventario/carga.service.ts:263-295` (un `INSERT` por producto, otro por variante y otro por movimiento). La carga de tarifas ya usa `unnest` (`cotizador/carga.service.ts:235-274`).
- Impacto: 2.000 filas ≈ 6.000 consultas en una transacción que bloquea el stock mientras dura; tolerable hoy, lento en una óptica grande.
- Solución: mismo patrón `unnest` por lotes (productos, variantes, movimientos). Prueba: la carga de 2.000 filas existente con un tiempo máximo.
- **Estado: resuelto.** Tres `INSERT … unnest` para todo el archivo y los códigos internos generados de una vez (`generarCodigosInternos`). Prueba: 2.000 filas en `inventario.e2e-spec.ts`.

**M6. Tablas de sistema sin purga.**
- Evidencia: `sesiones`, `intentos_ingreso` y `auditoria` solo crecen (V003; `nalux_app` sin DELETE, a propósito). No hay tarea de limpieza en `despliegue/`.
- Impacto: `intentos_ingreso` y `sesiones` vencidas no aportan nada después de días; con varias ópticas crecen sin límite.
- Solución: tarea programada como dueño (cron) que borre intentos > 30 días y sesiones vencidas > 90 días; la auditoría se conserva (decisión de la dueña sobre retención).
- **Estado: resuelto** (intentos > 30 días y sesiones cerradas o vencidas > 90). V014 `limpiar_tablas_sistema()` (solo el dueño), `despliegue/limpieza.sh` y `cron-limpieza` (domingos 04:00). Pruebas en `produccion.e2e-spec.ts`. **Pendiente:** la retención de la auditoría la decide la dueña.

**M7. Lógica de archivos repetida en tres servicios.**
- Evidencia: `clinica/adjuntos.service.ts` (`carpetaArchivos`, `rutaAbsoluta`), `caja/caja.service.ts:273,316,325`, `web/imagenes-web.service.ts:87,147,162`.
- Impacto: una corrección de seguridad (ruta, firma, tamaño) hay que hacerla tres veces.
- Solución: `comun/almacen.ts` con `guardar(org, carpeta, buffer, tipos)`, `ruta(org, relativa)` y la comprobación de firma.
- **Estado: resuelto.** `comun/almacen.ts` (`carpetaArchivos`, `rutaEnAlmacen`, `leerDelAlmacen`, `guardarEnAlmacen`) en fotos clínicas, comprobantes de caja e imágenes web.

**M8. Faltan pruebas de los caminos más delicados.**
- Evidencia: ninguna prueba de concurrencia (A1 y M2 se encontraron recién ahora); no hay pruebas del frontend ni una prueba de navegador del flujo completo.
- Solución: archivo `concurrencia.e2e-spec.ts` (última unidad, ventas cruzadas, dos pagos del saldo, dos anulaciones, contadores) y una prueba de navegador (Playwright) del recorrido del guion de demostración.
- **Estado: parcial.** Hecho: `concurrencia.e2e-spec.ts` (9 pruebas). **Pendiente:** prueba de navegador (Playwright) del recorrido del guion.

### Bajos

| # | Hallazgo | Evidencia | Solución | Estado |
|---|---|---|---|---|
| B1 | Archivo huérfano si falla la auditoría después de escribirlo | `clinica/adjuntos.service.ts` (insertar fila → `writeFile` → auditoría) | Escribir a un temporal y renombrar al final, o borrar el archivo en el `catch` | Resuelto: `guardarEnAlmacen` borra el archivo si falla lo que sigue en el servicio |
| B2 | Tres transacciones por petición (dos guards + interceptor) | `auth/sesion.guard.ts`, `auth/sucursal.guard.ts`, `contexto/contexto-organizacion.interceptor.ts` | Cachear la sesión validada unos segundos o unir las consultas de los guards | Pendiente |
| B3 | Sin `FORCE ROW LEVEL SECURITY`: los scripts del dueño (`nalux`) no pasan por RLS | consulta a `pg_class.relforcerowsecurity` | Aceptable (migraciones y respaldos lo necesitan); documentarlo y no usar el dueño en la API | Pendiente (aceptado: la API nunca usa el dueño) |
| B4 | Funciones de trigger ejecutables por PUBLIC | `comprobar_total_venta`, `validar_pago`, `registrar_pago_en_caja`… | `REVOKE EXECUTE … FROM PUBLIC` en una migración nueva | Resuelto en V014 (prueba en `produccion.e2e-spec.ts`) |
| B5 | Sin token CSRF; analizador urlencoded activo | `configurar-app.ts` | SameSite=Lax + CORS ya cubre; desactivar urlencoded (la API solo usa JSON y multipart) | Resuelto: sin analizador urlencoded; CSRF sigue cubierto por SameSite=Lax + CORS |
| B6 | Nombres de columna interpolados en SQL (hoy constantes del servidor) | `comun/paginacion.ts:78-88`, `caja.service.ts:75,183`, `sucursales.service.ts:46` | Mantener la lista blanca; comentario de advertencia y `pg-format` si algún día vienen del cliente | Pendiente |
| B7 | ~35 claves foráneas sin índice que las cubra | `pagos(organizacion_id, medio_pago_id)`, `movimientos_caja(…, venta_id)`, `venta_lineas(…, medida_id)`, `usuario_permisos(…, usuario_id)`… | Migración con los índices de las que se usan en filtros y uniones (pagos, caja, líneas, permisos); el resto no hace falta | Resuelto en V014 (13 índices) |
| B8 | Servicios grandes | `reportes.service.ts` 666 líneas, `productos.service.ts` 663, `ventas.service.ts` 617 | Separar al tocarlos (consultas de reportes por reporte; ventas en crear/pagos/anular) | Pendiente |
| B9 | Tamaño del frontend no medido en producción | `.next` actual es de desarrollo; no se compiló para no detener los servidores de otra sesión | Medir con `pnpm build` (con los servidores detenidos) y `@next/bundle-analyzer`; revisar exceljs/pdfkit solo en el backend y jsbarcode cargado de forma diferida | Resuelto: medido; 103 kB compartidos, la página más pesada (etiquetas) 128 kB de carga inicial |

## 4. Flujo del negocio de punta a punta (ejecutado)

Por API como `admin.demo` en la Sucursal Centro, y comprobado en el navegador (ficha del paciente → "Órdenes y pagos"):

| Paso | Resultado |
|---|---|
| Paciente nuevo | 201 |
| Consulta: borrador → refracción final → cerrar | 201; genera la medida |
| `cotizador/medida-paciente` | devuelve la medida recién cerrada |
| Cotizar material 101 (OD −1.25 −0.50 90, OI −1.00) | 80 + 80 por ojo |
| Venta: 2 cristales + servicio 20,00, anticipo 50,00, orden | total **180 = 80 + 80 + 20** ✔, pagado 50, saldo 130, orden creada con la graduación copiada |
| Etapas de la orden hasta "Entregado" | se cierra |
| Pago del saldo 130,00 | saldo 0; un pago extra → 409 "La venta ya está pagada" ✔ |
| Caja del día | 2 ingresos (50 y 130) para esa venta ✔ |
| Resumen de caja vs reporte de ventas | ingresos 230 = cobrado 230 ✔ |
| Inicio | ventas de hoy y cobrado iguales al reporte ✔ |
| Ficha del paciente | venta, medida, total, pagado, saldo y orden correctos ✔ |

Concurrencia (10 a la vez o en pares):

| Escenario | Resultado |
|---|---|
| Última unidad, dos ventas | 201 + 409 "No hay stock suficiente" ✔ |
| Ventas cruzadas [A,B] / [B,A] | **5 de 30 → 500 por interbloqueo** (A1) |
| Dos pagos del saldo completo | 201 + 400; un solo pago ✔ |
| Dos anulaciones | 201 + **500** (M2); una sola reversión ✔ |
| 10 ventas a la vez | 10 números distintos ✔ |

Nada confuso en las pantallas recorridas. Sin cambios de reglas: los pendientes de la dueña (apertura y cierre de caja, comisiones, tarifas reales) siguen en `docs/requisitos-nalux.md`.

## 5. Seguridad: lo que se verificó y está bien

- RLS en todas las tablas de negocio; `intentos_ingreso` y `permisos` son de sistema y `nalux_app` no tiene acceso de escritura.
- `VerificarRolBaseDatos` impide arrancar como superusuario, BYPASSRLS o dueño.
- `nalux_app` sin DELETE salvo en las tablas puente de permisos y sucursales; `stock` solo lectura; ventas, pagos y movimientos solo INSERT + UPDATE por columnas.
- Funciones SECURITY DEFINER con `search_path = public, pg_temp`.
- SQL siempre parametrizado; `patronContiene` escapa `% _ \`.
- argon2id con hash simulado (sin diferencia de tiempo); bloqueo por cuenta e IP; sesión revocable en la base; cookie `__Host-` en producción.
- Subidas: ruta generada por el servidor, tipo por firma, límites de tamaño, comprobación de que la ruta no sale de `ARCHIVOS_DIR`; archivos servidos solo por la API con `no-store` en lo clínico.
- Datos clínicos: permiso propio, auditoría sin valores, la web pública nunca envía costos, stock ni códigos (prueba de claves exactas).
- `entorno-produccion.ts` rechaza secretos y orígenes de desarrollo; HSTS, nosniff, frame DENY.

## 6. Preparación para producción y para otras ópticas

- **Listo:** scripts de base de producción, creación de organización real, plantillas systemd y Nginx, respaldo y restauración probados, validación del entorno.
- **Falta antes de publicar:** A2 (copia externa), A3 (CI), A1 (interbloqueo), monitoreo básico (salud de `/api/salud`, espacio en disco, aviso si falla el respaldo) y la purga de M6.
- **Para vender a otras ópticas:** el modelo multi-óptica ya existe; falta un procedimiento de alta documentado de punta a punta (organización, catálogos iniciales, dominio de su web con `WEB_ORGANIZACION` — hoy **una sola web por instancia**), retención y exportación de datos por óptica, y términos de tratamiento de datos clínicos.

## 7. Orden propuesto de corrección

1. A1 interbloqueo (+ M2 y M3, que se corrigen juntos) con `concurrencia.e2e-spec.ts`.
2. M1 regla C10 al subir fotos, con su prueba.
3. A3 CI.
4. A2 copia externa de respaldos (configurable hasta que haya hosting).
5. Medios restantes y bajos, en entregas pequeñas.

## 8. Correcciones (10/12/2026, aprobadas por Roger)

Orden seguido: A1 + M2 + M3 → M1 + M4 → A3 → A2 → medios y bajos seguros (B7 índices, M6 limpieza, M5 carga en bloque, M7 + B1 archivos, B4, B5). Migración nueva: **V014** (`.down.sql` incluido). Pruebas e2e: 318 → **331**, todas pasan.

Siguen pendientes: M8 (prueba de navegador), B2, B3, B6, B8, la activación de A2 cuando haya hosting y la retención de la auditoría (dueña).
