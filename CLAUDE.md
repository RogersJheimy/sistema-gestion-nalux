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
pnpm typecheck
pnpm build
```

Configuración: `database/.env` (usuario dueño `nalux`) y `backend/.env` (usuario `nalux_app`), copiados desde sus `.env.example`. PostgreSQL local instalado en Windows (sin Docker).

## Verificar antes de cerrar una tarea

- `pnpm typecheck` y `pnpm build` sin errores.
- Si hubo migración: `pnpm db:migrar`, luego `pnpm db:revertir` y `pnpm db:migrar` otra vez (debe ir y volver limpia).
- Prueba de aislamiento entre las dos ópticas de demostración.
- Al terminar, informar: **qué cambió, qué comandos se ejecutaron y con qué resultado, y qué queda pendiente**. No afirmar que algo funciona sin haberlo ejecutado.

## Datos de prueba (semillas/demo.sql)

- Óptica Demo Norte `a0000000-0000-4000-8000-000000000001`: Sucursal Central, Campaña Demo Enero; `admin@demo-norte.test` (administradora general), `vendedora@demo-norte.test` (plantilla Vendedor); 4 pacientes.
- Óptica Demo Sur `b0000000-0000-4000-8000-000000000001`: Sucursal Única; `admin@demo-sur.test`; 1 paciente.
- Las contraseñas son `!pendiente-login` (no válidas) hasta implementar el login.

## Estado y siguiente paso

Hecho: esqueleto visual del frontend (paleta negro #0A0A0A, dorado #D0AD5C, blanco; Cinzel + Inter), backend conectado a PostgreSQL, migración V001 del núcleo con RLS, semillas.

**Siguiente: login y contexto de organización por petición.**
1. Hash de contraseñas (argon2 o bcrypt) y contraseñas de desarrollo para los usuarios de la semilla.
2. Búsqueda del usuario por correo antes de conocer la organización: función SQL `SECURITY DEFINER` limitada a esa búsqueda (en una migración V002).
3. Sesión con JWT en cookie httpOnly; el token lleva usuario y organización.
4. Interceptor o servicio que abre una transacción por petición y fija `app.organizacion_actual`.
5. Guardia de permisos por endpoint.
6. Pantalla `/login` del frontend conectada a la API.

Luego: pacientes conectados a `/sistema/pacientes`; usuarios y permisos con casillas.

## Prioridades del negocio (reunión del 01/12/2026)

Historia clínica, cotizador e inventario son los módulos más importantes. Web y catálogo van al final.
Cronograma acordado con la dueña: avances el 11/12 o el 15/12; prototipo publicado entre el 30/12 y el 04/01; pruebas hasta fin de enero.
Pendiente de la dueña: tabla de precios del cotizador, evaluaciones clínicas principales, foto de la orden impresa, logo con "ÓPTICA".

## Diseño de interfaz acordado

Predomina el blanco; menú lateral negro con dorado; tema claro y oscuro; menú lateral que se reduce a iconos; usable desde el celular.
