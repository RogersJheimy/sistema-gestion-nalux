#!/usr/bin/env bash
# =====================================================================
# NALUX · Respaldo diario de PostgreSQL y de ARCHIVOS_DIR (fotos, comprobantes)
#
#   despliegue/respaldo.sh [archivo-de-configuracion]
#
# Configuración (por defecto /etc/nalux/respaldo.env; ver despliegue/respaldo.env.example):
#   PGHOST, PGPORT, PGDATABASE, PGUSER (dueño: nalux) y PGPASSWORD o ~/.pgpass
#   ARCHIVOS_DIR       carpeta de archivos de la API (la misma de backend/.env)
#   DESTINO            carpeta de respaldos (por defecto /var/backups/nalux)
#   RETENER_DIARIOS    cuántos respaldos diarios guardar (por defecto 7)
#   RETENER_SEMANALES  cuántos semanales (copia del domingo; por defecto 4)
#   CORREO_AVISOS      correo para avisar si falla (vacío = sin correo; requiere "mail")
#   PG_BIN             carpeta de pg_dump/pg_restore si no están en el PATH (opcional)
#   COPIA_EXTERNA      destino rclone fuera del servidor, p. ej. "nalux-cifrado:respaldos"
#                      (vacío = desactivada; ver docs/despliegue.md, "Copia externa")
#   RETENER_EXTERNA_DIAS  días que se guardan en la copia externa (por defecto 30)
#   RCLONE_CONFIG      archivo de configuración de rclone (por defecto el del usuario)
#
# Cada respaldo es un par con la misma fecha:
#   nalux_AAAA-MM-DD_HHMM.dump          pg_dump en formato personalizado (-Fc)
#   archivos_AAAA-MM-DD_HHMM.tar.gz     ARCHIVOS_DIR comprimido
#   nalux_AAAA-MM-DD_HHMM.sha256        sumas de verificación de ambos
# El respaldo se verifica al terminar (pg_restore --list y tar -tzf). Si algo falla, sale con
# error, lo deja en el registro y, si hay CORREO_AVISOS, envía un aviso.
#
# Copia externa (revisión general A2): con COPIA_EXTERNA, el trío del día se sube con rclone a
# otro proveedor, se comprueba que llegó igual (rclone check) y se borran allí los de más de
# RETENER_EXTERNA_DIAS. Si la copia externa falla, el respaldo local se conserva y el script
# sale con error y aviso. Está DESACTIVADA hasta definir el destino (pregunta H11-P3).
# =====================================================================
set -Eeuo pipefail

CONFIG="${1:-/etc/nalux/respaldo.env}"
if [[ -f "$CONFIG" ]]; then
  set -a
  # shellcheck disable=SC1090
  source "$CONFIG"
  set +a
fi

DESTINO="${DESTINO:-/var/backups/nalux}"
RETENER_DIARIOS="${RETENER_DIARIOS:-7}"
RETENER_SEMANALES="${RETENER_SEMANALES:-4}"
CORREO_AVISOS="${CORREO_AVISOS:-}"
COPIA_EXTERNA="${COPIA_EXTERNA:-}"
RETENER_EXTERNA_DIAS="${RETENER_EXTERNA_DIAS:-30}"
: "${PGDATABASE:?Falta PGDATABASE}" "${PGUSER:?Falta PGUSER}" "${ARCHIVOS_DIR:?Falta ARCHIVOS_DIR}"
if [[ -n "${PG_BIN:-}" ]]; then PATH="$PG_BIN:$PATH"; fi

FECHA="$(date +%F_%H%M)"
DIARIO="$DESTINO/diario"
SEMANAL="$DESTINO/semanal"
DUMP="$DIARIO/nalux_$FECHA.dump"
TAR="$DIARIO/archivos_$FECHA.tar.gz"
SUMAS="$DIARIO/nalux_$FECHA.sha256"

registrar() { echo "[$(date '+%F %T')] $*"; }

enviar_aviso() {
  local asunto="$1" texto="$2"
  if [[ -n "$CORREO_AVISOS" ]] && command -v mail >/dev/null 2>&1; then
    echo "$texto" | mail -s "$asunto" "$CORREO_AVISOS" || true
  fi
}

avisar_fallo() {
  local linea="$1"
  registrar "ERROR: el respaldo falló (línea $linea). Se borran los archivos incompletos."
  rm -f "$DUMP" "$TAR" "$SUMAS"
  enviar_aviso "NALUX: falló el respaldo" "El respaldo de NALUX del $FECHA falló en $(hostname). Revisa el registro."
}
trap 'avisar_fallo $LINENO' ERR

umask 077
mkdir -p "$DIARIO" "$SEMANAL"

registrar "Respaldo de la base $PGDATABASE…"
pg_dump --format=custom --compress=6 --file="$DUMP" "$PGDATABASE"
pg_restore --list "$DUMP" >/dev/null

registrar "Respaldo de $ARCHIVOS_DIR…"
mkdir -p "$ARCHIVOS_DIR"
tar -czf "$TAR" -C "$(dirname "$ARCHIVOS_DIR")" "$(basename "$ARCHIVOS_DIR")"
tar -tzf "$TAR" >/dev/null

(cd "$DIARIO" && sha256sum "$(basename "$DUMP")" "$(basename "$TAR")" > "$(basename "$SUMAS")")

# Copia semanal (domingo = 7).
if [[ "$(date +%u)" == "7" ]]; then
  cp "$DUMP" "$TAR" "$SUMAS" "$SEMANAL/"
fi

# Rotación: se conservan los N pares más recientes de cada carpeta.
rotar() {
  local carpeta="$1" conservar="$2"
  local lista=() viejo sello
  mapfile -t lista < <(ls -1t "$carpeta"/nalux_*.dump 2>/dev/null || true)
  for viejo in "${lista[@]:$conservar}"; do
    sello="${viejo##*/nalux_}"; sello="${sello%.dump}"
    rm -f "$carpeta/nalux_$sello.dump" "$carpeta/archivos_$sello.tar.gz" "$carpeta/nalux_$sello.sha256"
  done
}
rotar "$DIARIO" "$RETENER_DIARIOS"
rotar "$SEMANAL" "$RETENER_SEMANALES"

registrar "Listo: $(du -h "$DUMP" | cut -f1) de base y $(du -h "$TAR" | cut -f1) de archivos en $DIARIO."

# El respaldo local ya está completo: un fallo de aquí en adelante no lo borra.
trap - ERR

copia_externa() {
  command -v rclone >/dev/null 2>&1 || { registrar "ERROR: COPIA_EXTERNA está configurada pero rclone no está instalado."; return 1; }
  local remoto="${COPIA_EXTERNA%/}/diario"
  registrar "Copia externa a $remoto…"
  rclone copy --immutable "$DUMP" "$remoto" &&
    rclone copy --immutable "$TAR" "$remoto" &&
    rclone copy --immutable "$SUMAS" "$remoto" &&
    rclone check --one-way --include "*_$FECHA.*" "$DIARIO" "$remoto" &&
    rclone delete --min-age "${RETENER_EXTERNA_DIAS}d" "$remoto"
}

if [[ -z "$COPIA_EXTERNA" ]]; then
  registrar "AVISO: copia externa desactivada (COPIA_EXTERNA vacío): los respaldos están solo en este servidor."
elif copia_externa; then
  registrar "Copia externa verificada en ${COPIA_EXTERNA%/}/diario (se guardan $RETENER_EXTERNA_DIAS días)."
else
  registrar "ERROR: falló la copia externa. El respaldo local de $FECHA se conserva en $DIARIO."
  enviar_aviso "NALUX: falló la copia externa del respaldo" "El respaldo local del $FECHA está bien, pero no se pudo copiar a $COPIA_EXTERNA desde $(hostname). Revisa el registro."
  exit 1
fi
