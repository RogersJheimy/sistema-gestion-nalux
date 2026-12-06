# Sistema NALUX

Sistema de gestión y web institucional para Óptica NALUX. Monorepo con **pnpm** (no usar npm ni yarn).

## Estructura

```
├── frontend/              Next.js: web institucional (/), ingreso (/login) y sistema (/sistema)  → puerto 3000
├── backend/               NestJS + TypeORM: API REST (/api)                                        → puerto 4000
├── database/              PostgreSQL: scripts SQL del esquema y datos de prueba                    → puerto 5432
│   ├── sql/00_crear_base_y_roles.sql   crea la base y sus dos usuarios (una sola vez)
│   ├── migraciones/                    V001__nucleo.sql, V002__…  (y su .down.sql para deshacer)
│   ├── semillas/demo.sql               datos ficticios para ver y probar
│   └── scripts/db.mjs                  aplica los scripts en orden y lleva el registro
├── docs/                  requisitos y modelo de datos
└── package.json           comandos de todo el proyecto
```

| Carpeta | Responsabilidad | Usuario de PostgreSQL |
|---|---|---|
| `database` | Define y cambia el esquema (tablas, índices, seguridad) | `nalux`, dueño de las tablas |
| `backend` | Lee y escribe datos; aplica permisos y reglas del negocio | `nalux_app`, sin privilegios sobre el esquema |
| `frontend` | Pantallas; solo habla con el backend | ninguno |

## Requisitos

- Node.js 20 o superior y pnpm (`corepack enable` si no lo tienes)
- PostgreSQL 13 o superior instalado (recomendado 16), con pgAdmin o psql

## Primera vez

**1. Crear la base y sus usuarios.** En pgAdmin, conectado como `postgres`: abre el *Query Tool* sobre la base `postgres`, abre el archivo `database/sql/00_crear_base_y_roles.sql` y ejecútalo (F5). O en una terminal:

```bash
psql -U postgres -f database/sql/00_crear_base_y_roles.sql
```

**2. Configuración** (Windows, cmd):

```bash
copy database\.env.example database\.env
copy backend\.env.example backend\.env
```

**3. Instalar, crear las tablas y cargar datos de prueba:**

```bash
pnpm install
pnpm db:migrar
pnpm db:semilla
```

**4. Ver la base:** en pgAdmin, registra un servidor nuevo o usa el que ya tienes, y abre la base `nalux_dev` → Schemas → public → Tables. Para ver todo, conéctate como `nalux` (contraseña `nalux_dev_local`).

> Nota: si consultas como `nalux_app`, las tablas aparecen vacías. Es lo esperado: ese usuario solo ve los datos de la óptica que el backend fija en cada petición.

## Día a día

```bash
pnpm dev:frontend    # http://localhost:3000
pnpm dev:backend     # http://localhost:4000/api/salud  → debe decir "baseDatos": "ok"
```

| Comando | Qué hace |
|---|---|
| `pnpm db:migrar` | Aplica las migraciones pendientes, en orden, cada una en una transacción |
| `pnpm db:estado` | Lista las migraciones aplicadas y pendientes |
| `pnpm db:revertir` | Deshace la última migración (**borra** sus tablas y datos) |
| `pnpm db:semilla` | Carga los datos ficticios (se puede repetir sin duplicar) |
| `pnpm typecheck` | Revisa tipos de TypeScript |
| `pnpm build` | Compila frontend y backend |

### Cómo se agrega un cambio a la base

1. Crear `database/migraciones/V002__descripcion_corta.sql` con los cambios.
2. Crear `database/migraciones/V002__descripcion_corta.down.sql` que los deshace.
3. `pnpm db:migrar`.

Una migración ya aplicada **no se edita**: los cambios siempre van en una nueva.

### Empezar de cero

En pgAdmin como `postgres`: `DROP DATABASE nalux_dev;`, luego `CREATE DATABASE nalux_dev OWNER nalux ENCODING 'UTF8' TEMPLATE template0; GRANT CONNECT ON DATABASE nalux_dev TO nalux_app;`, y después `pnpm db:migrar` y `pnpm db:semilla`.

## Datos de prueba (todos ficticios)

| Óptica | Sucursales | Usuarios | Pacientes |
|---|---|---|---|
| Óptica Demo Norte | Sucursal Central, Campaña Demo Enero | admin@demo-norte.test (administradora general), vendedora@demo-norte.test (vendedora) | Ana Prueba, Luis Ejemplo, María Demo (externa), Carlos Ficticio |
| Óptica Demo Sur | Sucursal Única | admin@demo-sur.test | Sofía Muestra (externa) |

Las contraseñas se asignarán cuando esté el login.

## Separación por óptica

Cada tabla de negocio tiene `organizacion_id`. PostgreSQL solo muestra al backend las filas de la organización fijada en la conexión (`SET LOCAL app.organizacion_actual = '<uuid>'`); sin ese valor no muestra nada. Las claves foráneas compuestas impiden enlazar datos de dos ópticas distintas. Detalle en `docs/modelo-datos-nucleo.md`.

## Estado

- [x] Esqueleto visual (frontend) con datos ficticios
- [x] Backend conectado a PostgreSQL con TypeORM
- [x] Base de datos: núcleo con Row Level Security (V001)
- [x] Datos de prueba: dos ópticas ficticias
- [ ] Login y contexto de organización por petición
- [ ] Pacientes conectados a la pantalla
- [ ] Usuarios y permisos con casillas
