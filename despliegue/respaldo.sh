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
#
# Cada respaldo es un par con la misma fecha:
#   nalux_AAAA-MM-DD_HHMM.dump          pg_dump en formato personalizado (-Fc)
#   archivos_AAAA-MM-DD_HHMM.tar.gz     ARCHIVOS_DIR comprimido
#   nalux_AAAA-MM-DD_HHMM.sha256        sumas de verificación de ambos
# El respaldo se verifica al terminar (pg_restore --list y tar -tzf). Si algo falla, sale con
# error, lo deja en el registro y, si hay CORREO_AVISOS, envía un aviso.
#
# AVISO: por ahora los respaldos quedan SOLO en este servidor. Falta definir la copia externa
# (pregunta H11-P3 en docs/requisitos-nalux.md): si el servidor se pierde, se pierden también.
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
: "${PGDATABASE:?Falta PGDATABASE}" "${PGUSER:?Falta PGUSER}" "${ARCHIVOS_DIR:?Falta ARCHIVOS_DIR}"
if [[ -n "${PG_BIN:-}" ]]; then PATH="$PG_BIN:$PATH"; fi

FECHA="$(date +%F_%H%M)"
DIARIO="$DESTINO/diario"
SEMANAL="$DESTINO/semanal"
DUMP="$DIARIO/nalux_$FECHA.dump"
TAR="$DIARIO/archivos_$FECHA.tar.gz"
SUMAS="$DIARIO/nalux_$FECHA.sha256"

registrar() { echo "[$(date '+%F %T')] $*"; }

avisar_fallo() {
  local linea="$1"
  registrar "ERROR: el respaldo falló (línea $linea). Se borran los archivos incompletos."
  rm -f "$DUMP" "$TAR" "$SUMAS"
  if [[ -n "$CORREO_AVISOS" ]] && command -v mail >/dev/null 2>&1; then
    echo "El respaldo de NALUX del $FECHA falló en $(hostname). Revisa el registro." | mail -s "NALUX: falló el respaldo" "$CORREO_AVISOS" || true
  fi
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
registrar "AVISO: los respaldos están solo en este servidor; falta la copia externa."
