# Despliegue de NALUX en un VPS Linux (H11)

Guía para publicar el prototipo en un servidor propio. **Todavía no se desplegó**: el hosting lo proveerá NALUX. Las cinco preguntas pendientes están en `docs/requisitos-nalux.md` (sección 12 bis, H11-P1 a H11-P5). Mientras no se respondan, esta guía usa los valores por defecto acordados con Roger (08/12/2026):

| Tema | Valor por defecto |
|---|---|
| Servidor | VPS con **Ubuntu 24.04 LTS** (mínimo 2 GB de RAM, 2 vCPU, 30 GB de disco) |
| Dominio | **Uno solo**; Nginx envía `/api` a la API y el resto a la web. Se escribe como `DOMINIO-PENDIENTE` |
| Respaldos | En el VPS (`/var/backups/nalux`) y, cuando se active, **copia externa cifrada con rclone** (`COPIA_EXTERNA` en `respaldo.env`). Preparada y **desactivada** hasta definir el destino (H11-P3) |
| Correo de avisos | Variable vacía (`CORREO_AVISOS=`), para completar después |
| Datos de NALUX | Se piden al ejecutar `pnpm db:crear-organizacion`; no se guardan en el repositorio |

## Arquitectura

```
Internet ──HTTPS──> Nginx (443) ──/api/*──> API NestJS   127.0.0.1:4000 ──> PostgreSQL 127.0.0.1:5432 (base "nalux")
                                 └──/*─────> Web Next.js  127.0.0.1:3000
Archivos (fotos clínicas, comprobantes): /var/lib/nalux/archivos   (solo la API los sirve)
Respaldos: /var/backups/nalux  (cron diario 03:00)
```

- Solo Nginx escucha hacia afuera (puertos 80 y 443). La API, la web y PostgreSQL escuchan en `127.0.0.1`.
- La API se conecta como `nalux_app` (sin privilegios sobre el esquema y sujeta a Row Level Security). Las migraciones, el script de la organización y los respaldos usan el dueño `nalux`.
- **Configuración de producción comprobada al arrancar.** Con `NODE_ENV=production`, la API se niega a arrancar si:
  - `JWT_SECRETO` es débil o el de ejemplo;
  - `WEB_ORIGIN` no es `https://` o es localhost;
  - la contraseña de `nalux_app` es la de desarrollo;
  - la base termina en `_dev` o `_test`;
  - falta `TRUST_PROXY`;
  - `ARCHIVOS_DIR` no es una ruta absoluta.

  El código está en `backend/src/entorno-produccion.ts` y lo prueba `backend/test/produccion.e2e-spec.ts`.
- **Cookie de sesión.** En producción se llama `__Host-nalux_sesion` y es `HttpOnly`, `Secure`, `SameSite=Lax` y `Path=/`.
- **CORS.** Solo se permite `WEB_ORIGIN`, con credenciales.
- **Encabezados de seguridad de la API:** `nosniff`, `X-Frame-Options: DENY`, `frame-ancestors 'none'`, `Referrer-Policy: no-referrer`, CORP/COOP y HSTS. Sin `X-Powered-By`.
- **Encabezados de las páginas:** CSP, `nosniff`, marcos solo del mismo origen y `Permissions-Policy`. Nginx agrega HSTS.
- **Límites de tamaño:**
  - JSON: 1 MB.
  - Logo: 512 KB.
  - Fotos y comprobantes: 5 MB.
  - Cargas masivas: 2 MB (inventario) y 5 MB (cotizador).
  - Nginx: `client_max_body_size 8m`.

Archivos de esta guía, en `despliegue/`:

| Archivo | Destino en el servidor |
|---|---|
| `backend.env.produccion.example` | `/opt/nalux/app/backend/.env` |
| `database.env.produccion.example` | `/opt/nalux/app/database/.env` |
| `nalux-api.service`, `nalux-web.service` | `/etc/systemd/system/` |
| `nginx-nalux.conf` | `/etc/nginx/sites-available/nalux` |
| `respaldo.sh`, `restaurar.sh` | se usan desde `/opt/nalux/app/despliegue/` |
| `respaldo.env.example` | `/etc/nalux/respaldo.env` |
| `cron-respaldo` | `/etc/cron.d/nalux-respaldo` |
| `limpieza.sh`, `cron-limpieza` | `/etc/cron.d/nalux-limpieza` (intentos de ingreso > 30 días y sesiones viejas > 90; la auditoría no se toca) |
| `database/sql/00_produccion.sql` | se ejecuta una vez con `psql` |

---

## 1. Preparar el servidor

```bash
sudo timedatectl set-timezone America/La_Paz
sudo apt update && sudo apt -y upgrade
sudo apt -y install postgresql nginx certbot python3-certbot-nginx git ufw unattended-upgrades
# Node.js 22 LTS (NodeSource) y pnpm con corepack
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt -y install nodejs
sudo corepack enable

# Firewall: solo SSH y web
sudo ufw allow OpenSSH && sudo ufw allow 'Nginx Full' && sudo ufw enable

# Usuario del sistema y carpetas
sudo adduser --system --group --home /opt/nalux nalux
sudo mkdir -p /opt/nalux/app /var/lib/nalux/archivos /var/backups/nalux /var/log/nalux /etc/nalux
sudo chown -R nalux:nalux /opt/nalux /var/lib/nalux /var/backups/nalux /var/log/nalux
sudo chmod 700 /var/lib/nalux/archivos /var/backups/nalux
```

PostgreSQL de Ubuntu 24.04 (versión 16) escucha solo en `localhost` por defecto: no lo cambies.

## 2. Código

```bash
sudo -u nalux git clone <URL-DEL-REPOSITORIO> /opt/nalux/app
cd /opt/nalux/app
sudo -u nalux pnpm install --frozen-lockfile
```

## 3. Base de datos (sin datos de demostración)

```bash
# Contraseñas fuertes, escritas sin eco (no quedan en el historial)
read -rs -p "Clave del dueño nalux: " CLAVE_DUENIO; echo
read -rs -p "Clave de nalux_app: " CLAVE_APP; echo
sudo -u postgres psql -v ON_ERROR_STOP=1 -v clave_duenio="$CLAVE_DUENIO" -v clave_app="$CLAVE_APP" \
  -f /opt/nalux/app/database/sql/00_produccion.sql
unset CLAVE_DUENIO CLAVE_APP
```

Crea `database/.env` desde `despliegue/database.env.produccion.example`, con permisos 600 y la clave del dueño. Luego:

```bash
cd /opt/nalux/app
sudo -u nalux pnpm db:migrar      # V001… hasta la última
sudo -u nalux pnpm db:estado
```

**Nunca ejecutes `pnpm db:semilla` en producción.** Además, el script se niega si la base no termina en `_dev` o `_test`.

## 4. API y web

1. Crea `backend/.env` desde `despliegue/backend.env.produccion.example` (permisos 600):
   - `WEB_ORIGIN=https://DOMINIO`;
   - `WEB_ORGANIZACION=<slug de la óptica>` (el que se eligió en `pnpm db:crear-organizacion`): la web pública muestra solo esa óptica; sin él, la web responde "no está configurada";
   - la clave de `nalux_app`;
   - un `JWT_SECRETO` nuevo, generado con `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`.
2. Compila (el `API_URL` del reenvío de Next.js se fija al compilar; por defecto `http://localhost:4000`):

   ```bash
   cd /opt/nalux/app
   sudo -u nalux env NODE_ENV=production pnpm build
   ```

   En `despliegue/nalux-web.service`, cambia `SITIO_URL=https://DOMINIO-PENDIENTE` por el dominio real: es la dirección que llevan los enlaces para compartir (Open Graph), el mapa del sitio y `robots.txt`.
3. Instala y arranca los servicios:

   ```bash
   sudo cp despliegue/nalux-api.service despliegue/nalux-web.service /etc/systemd/system/
   sudo systemctl daemon-reload
   sudo systemctl enable --now nalux-api nalux-web
   curl -s http://127.0.0.1:4000/api/salud       # → "baseDatos":"ok"
   journalctl -u nalux-api -n 50                  # si no arranca, aquí dice qué variable falta
   ```

## 5. Nginx y HTTPS

```bash
sudo cp despliegue/nginx-nalux.conf /etc/nginx/sites-available/nalux
sudo sed -i 's/DOMINIO-PENDIENTE/sistema.ejemplo.bo/g' /etc/nginx/sites-available/nalux   # el dominio real
sudo ln -s /etc/nginx/sites-available/nalux /etc/nginx/sites-enabled/nalux
sudo rm -f /etc/nginx/sites-enabled/default
# Primero el certificado (comenta temporalmente el bloque 443 si nginx -t se queja de que no existe)
sudo certbot --nginx -d sistema.ejemplo.bo
sudo nginx -t && sudo systemctl reload nginx
```

`TRUST_PROXY=loopback` es correcto: Nginx está en la misma máquina y **reemplaza** `X-Forwarded-For` por la IP real del cliente (`$remote_addr`). Así, el límite de intentos de ingreso por IP no se puede burlar enviando ese encabezado.

## 6. Organización real de NALUX

```bash
cd /opt/nalux/app
sudo -u nalux pnpm db:crear-organizacion
```

El script pregunta estos datos:
- nombre de la óptica y slug;
- sufijo de usuarios (convención `nombre.optica`) y prefijo de códigos;
- sucursal principal;
- nombre, correo y usuario de la administradora;
- contraseña: al menos 12 caracteres y no se muestra.

En una sola transacción crea la óptica, la sucursal y la administradora general, y lo deja en `auditoria`. **No crea** plantillas, catálogos, medios de pago, etapas ni precios: los carga la administradora desde el sistema. Lo prueba `backend/test/produccion.e2e-spec.ts`: la nueva óptica ingresa y no ve ningún dato de las de demostración.

## 7. Respaldos diarios

```bash
sudo cp despliegue/respaldo.env.example /etc/nalux/respaldo.env
sudo chown nalux:nalux /etc/nalux/respaldo.env && sudo chmod 600 /etc/nalux/respaldo.env
# Contraseña del dueño en ~/.pgpass del usuario nalux (mejor que en respaldo.env)
sudo -u nalux bash -c 'echo "localhost:5432:nalux:nalux:CLAVE_DEL_DUENO" > ~/.pgpass && chmod 600 ~/.pgpass'
sudo chmod +x despliegue/respaldo.sh despliegue/restaurar.sh
sudo -u nalux despliegue/respaldo.sh /etc/nalux/respaldo.env     # primera vez, a mano
sudo cp despliegue/cron-respaldo /etc/cron.d/nalux-respaldo       # luego, todos los días a las 03:00
sudo cp despliegue/cron-limpieza /etc/cron.d/nalux-limpieza       # limpieza de tablas de sistema, domingos 04:00
```

Cada respaldo deja tres archivos con la misma fecha:
- `nalux_FECHA.dump`: `pg_dump -Fc` de la base.
- `archivos_FECHA.tar.gz`: la carpeta `ARCHIVOS_DIR`.
- `nalux_FECHA.sha256`: las sumas de verificación de los dos anteriores.

Funcionamiento:
- El script comprueba que el dump y el `tar` se puedan leer.
- Conserva 7 respaldos diarios y 4 semanales (la copia del domingo).
- Si falla, borra los archivos incompletos y sale con error. Con `CORREO_AVISOS` y `mail` instalado, además envía un aviso.
- Revisa `/var/log/nalux/respaldo.log`.

### Copia externa de respaldos (preparada, desactivada)

`respaldo.sh` sube cada día el trío `.dump`, `.tar.gz` y `.sha256` a otro proveedor con **rclone**, comprueba que llegó igual (`rclone check`) y borra allí los de más de `RETENER_EXTERNA_DIAS` (30 por defecto). Si la copia externa falla, el respaldo local se conserva y el script sale con error (y aviso por correo si hay `CORREO_AVISOS`). Con `COPIA_EXTERNA` vacío (así viene) solo deja un aviso en el registro.

Para activarla, cuando NALUX defina el destino (H11-P3):

```bash
sudo apt install -y rclone
# 1. Remoto del proveedor (S3 compatible, Backblaze B2, Google Drive…), con credenciales de
#    una cuenta que SOLO pueda escribir en esa carpeta.
sudo -u nalux rclone config --config /etc/nalux/rclone.conf     # p. ej. "nalux-b2"
# 2. Remoto "crypt" encima del anterior: los respaldos salen cifrados (historias clínicas).
#    Guarda la contraseña del crypt FUERA del servidor (sin ella no se recuperan).
sudo -u nalux rclone config --config /etc/nalux/rclone.conf     # "nalux-cifrado" → nalux-b2:respaldos
sudo chmod 600 /etc/nalux/rclone.conf
# 3. En /etc/nalux/respaldo.env:
#    COPIA_EXTERNA=nalux-cifrado:respaldos
#    RCLONE_CONFIG=/etc/nalux/rclone.conf
# 4. Probar a mano y bajar una copia para restaurarla (sección 8):
sudo -u nalux /opt/nalux/app/despliegue/respaldo.sh /etc/nalux/respaldo.env
sudo -u nalux rclone --config /etc/nalux/rclone.conf copy nalux-cifrado:respaldos/diario /tmp/prueba-externa
```

Recomendado: que el proveedor tenga versiones o bloqueo de borrado (*object lock*), para que un atacante con acceso al VPS no pueda borrar también la copia externa.

## 8. Prueba de restauración

**Hacerla al publicar y luego una vez al mes.** Un respaldo que nunca se restauró no es un respaldo.

```bash
sudo -u postgres createdb -O nalux nalux_restauracion
ULTIMO=$(ls -1t /var/backups/nalux/diario/nalux_*.dump | head -1)
sudo -u nalux despliegue/restaurar.sh "$ULTIMO" nalux_restauracion /tmp/nalux-restauracion --comparar-con=nalux
# → "OK: las N tablas tienen las mismas filas que nalux" y "Archivos restaurados: M"
sudo -u postgres dropdb nalux_restauracion && rm -rf /tmp/nalux-restauracion
```

`restaurar.sh` hace cinco cosas:
1. Verifica las sumas sha256.
2. Exige que la base de destino esté vacía (`--limpiar` solo para bases de prueba).
3. Restaura con `pg_restore --exit-on-error`.
4. Descomprime los archivos.
5. Compara el conteo exacto de filas de cada tabla con la base original y termina con error si alguna no coincide.

Haz la comparación en un momento sin uso, porque un cambio entre el respaldo y la comparación también aparece como diferencia.

**Prueba realizada (08/12/2026, en la máquina de desarrollo, PostgreSQL 16.3, Git Bash):**
- `respaldo.sh` sobre `nalux_dev` y una carpeta de archivos con un archivo ficticio: dump de 244 KB, `tar.gz` y `.sha256`.
- Tres corridas con `RETENER_DIARIOS=2` dejaron los 2 pares más recientes: la rotación funciona.
- Un fallo a mitad (la primera versión fallaba al rotar con la carpeta vacía) borró los archivos parciales y salió con código 1, como corresponde.
- `restaurar.sh` sobre `nalux_test` sin `--limpiar` se negó ("no está vacía (40 tablas)").
- Con `--limpiar --comparar-con=nalux_dev`: sumas verificadas, 40 tablas restauradas, "OK: las 40 tablas tienen las mismas filas que nalux_dev", 1 archivo restaurado e idéntico al original.
- Después, `pnpm test:e2e` volvió a rehacer `nalux_test` desde esa base restaurada (revertir todo, migrar y sembrar) y pasaron todas las pruebas.

## 9. Recuperación ante un desastre (servidor nuevo o base dañada)

1. Prepara el servidor (pasos 1–2 y 4) sin crear la organización.
2. Con la API detenida (`sudo systemctl stop nalux-api nalux-web`), crea la base vacía con `00_produccion.sql` (o `dropdb nalux && createdb -O nalux nalux`, dejando `GRANT CONNECT` a `nalux_app`).
3. Restaura el último par:

   ```bash
   restaurar.sh nalux_FECHA.dump nalux /var/lib/nalux
   ```

   El `tar` contiene la carpeta `archivos`, así que el destino es la carpeta que la contiene.
4. `pnpm db:estado` debe mostrar todas las migraciones aplicadas. Luego `sudo systemctl start nalux-api nalux-web` y comprueba `/api/salud`.

Si la nueva instalación tiene contraseñas distintas, los privilegios de `nalux_app` vienen dentro del respaldo (los `GRANT` de las migraciones). Solo cambia su contraseña con `ALTER ROLE`.

## 10. Actualizar a una nueva versión

```bash
sudo -u nalux despliegue/respaldo.sh /etc/nalux/respaldo.env      # SIEMPRE antes
cd /opt/nalux/app && sudo -u nalux git pull
sudo -u nalux pnpm install --frozen-lockfile
sudo -u nalux pnpm db:migrar
sudo systemctl stop nalux-web                                      # el build reemplaza .next
sudo -u nalux env NODE_ENV=production pnpm build
sudo systemctl restart nalux-api nalux-web
```

## 11. Lista de verificación de salida

- [ ] `https://DOMINIO` abre con candado; `http://` redirige a `https://`.
- [ ] `curl -sI https://DOMINIO/login` muestra `Content-Security-Policy`, `X-Frame-Options`, `Strict-Transport-Security`.
- [ ] `curl -sI https://DOMINIO/api/salud` muestra `X-Content-Type-Options: nosniff` y no muestra `X-Powered-By`.
- [ ] `/api/salud` responde `"baseDatos":"ok"`; `journalctl -u nalux-api` no muestra errores.
- [ ] `pnpm db:estado`: todas las migraciones aplicadas; **ninguna** óptica de demostración en la base:

  ```bash
  sudo -u postgres psql nalux -c "select slug from organizaciones"
  ```

- [ ] La administradora de NALUX ingresa, cambia su contraseña si la compartió, sube el logo, crea plantillas, usuarios, medios de pago, tipos de egreso y etapas de orden.
- [ ] Al ingresar, en el navegador la cookie se llama `__Host-nalux_sesion` y es `Secure` y `HttpOnly`.
- [ ] Cinco contraseñas incorrectas seguidas bloquean la cuenta 15 minutos (y no a toda la óptica).
- [ ] Una foto de consulta se sube y aparece en `/var/lib/nalux/archivos`.
- [ ] El primer respaldo existe, y la prueba de restauración (paso 8) dio "OK".
- [ ] `sudo ufw status` muestra solo OpenSSH y Nginx Full. PostgreSQL no responde desde afuera.
- [ ] Están anotados en un lugar seguro, fuera del servidor y del repositorio: contraseñas de `nalux` y `nalux_app`, `JWT_SECRETO` y contraseña inicial de la administradora.
- [ ] Pendientes del hosting: activar la copia externa de los respaldos (`COPIA_EXTERNA`, H11-P3) y el correo de avisos (H11-P4).
- [ ] Limpieza periódica de tablas de sistema instalada (`cron-limpieza`, sección 7).
