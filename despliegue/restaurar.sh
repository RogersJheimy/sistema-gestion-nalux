#!/usr/bin/env bash
# =====================================================================
# NALUX · Restaurar un respaldo (base y archivos) y comprobarlo
#
#   despliegue/restaurar.sh <nalux_FECHA.dump> <base_destino> <carpeta_archivos_destino> [--limpiar] [--comparar-con=<base>]
#
# - Verifica las sumas sha256 del par (si está el .sha256 junto al .dump).
# - Restaura el dump en <base_destino> con el usuario de PGUSER (dueño, nalux). La base debe
#   existir y estar VACÍA (en el VPS: sudo -u postgres createdb -O nalux nalux_restauracion).
#   --limpiar: borra antes los objetos que ya tenga (solo para bases de prueba).
# - Descomprime archivos_FECHA.tar.gz dentro de <carpeta_archivos_destino>.
# - Muestra cuántas filas tiene cada tabla y, con --comparar-con, las compara con otra base
#   (por ejemplo la de producción): si alguna no coincide, termina con error.
#
# Conexión: PGHOST, PGPORT, PGUSER y PGPASSWORD (o ~/.pgpass). PG_BIN si pg_restore no está en el PATH.
# NUNCA uses como destino la base de producción mientras la API esté funcionando: el
# procedimiento para un desastre real está en docs/despliegue.md.
# =====================================================================
set -Eeuo pipefail

DUMP="${1:?Uso: restaurar.sh <nalux_FECHA.dump> <base_destino> <carpeta_archivos_destino> [--limpiar] [--comparar-con=<base>]}"
DESTINO_BASE="${2:?Falta la base de destino}"
DESTINO_ARCHIVOS="${3:?Falta la carpeta de archivos de destino}"
shift 3
LIMPIAR=0
COMPARAR=""
for argumento in "$@"; do
  case "$argumento" in
    --limpiar) LIMPIAR=1 ;;
    --comparar-con=*) COMPARAR="${argumento#*=}" ;;
    *) echo "Opción desconocida: $argumento" >&2; exit 2 ;;
  esac
done
if [[ -n "${PG_BIN:-}" ]]; then PATH="$PG_BIN:$PATH"; fi

CARPETA="$(cd "$(dirname "$DUMP")" && pwd)"
SELLO="$(basename "$DUMP" .dump)"; SELLO="${SELLO#nalux_}"
TAR="$CARPETA/archivos_$SELLO.tar.gz"
SUMAS="$CARPETA/nalux_$SELLO.sha256"

registrar() { echo "[$(date '+%F %T')] $*"; }

if [[ -f "$SUMAS" ]]; then
  registrar "Verificando sumas sha256…"
  (cd "$CARPETA" && sha256sum --check --quiet "$(basename "$SUMAS")")
else
  registrar "AVISO: no está $SUMAS; se restaura sin verificar las sumas."
fi

TABLAS_EXISTENTES="$(psql -X -At -d "$DESTINO_BASE" -c "SELECT count(*) FROM pg_tables WHERE schemaname = 'public'")"
if [[ "$TABLAS_EXISTENTES" != "0" && "$LIMPIAR" != "1" ]]; then
  echo "La base $DESTINO_BASE no está vacía ($TABLAS_EXISTENTES tablas). Usa una base nueva o --limpiar (solo en pruebas)." >&2
  exit 1
fi

registrar "Restaurando $DUMP en $DESTINO_BASE…"
OPCIONES=(--exit-on-error --no-owner --dbname="$DESTINO_BASE")
if [[ "$LIMPIAR" == "1" ]]; then OPCIONES+=(--clean --if-exists); fi
pg_restore "${OPCIONES[@]}" "$DUMP"

if [[ -f "$TAR" ]]; then
  registrar "Restaurando archivos en $DESTINO_ARCHIVOS…"
  mkdir -p "$DESTINO_ARCHIVOS"
  tar -xzf "$TAR" -C "$DESTINO_ARCHIVOS"
  registrar "Archivos restaurados: $(find "$DESTINO_ARCHIVOS" -type f | wc -l)"
else
  registrar "AVISO: no está $TAR (respaldo de archivos)."
fi

# Filas por tabla (conteo exacto). Sale "tabla|filas", ordenado.
CONTEO="SELECT format('%s|%s', c.relname, (xpath('/row/n/text()', query_to_xml(format('SELECT count(*) AS n FROM public.%I', c.relname), false, true, '')))[1]::text)
         FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public' AND c.relkind = 'r' ORDER BY c.relname"
psql -X -At -d "$DESTINO_BASE" -c "$CONTEO" > "/tmp/nalux_conteo_restaurada.$$"
registrar "Filas por tabla en $DESTINO_BASE:"
column -t -s '|' "/tmp/nalux_conteo_restaurada.$$" 2>/dev/null || cat "/tmp/nalux_conteo_restaurada.$$"

if [[ -n "$COMPARAR" ]]; then
  psql -X -At -d "$COMPARAR" -c "$CONTEO" > "/tmp/nalux_conteo_original.$$"
  if diff -u "/tmp/nalux_conteo_original.$$" "/tmp/nalux_conteo_restaurada.$$"; then
    registrar "OK: las $(wc -l < "/tmp/nalux_conteo_restaurada.$$") tablas tienen las mismas filas que $COMPARAR."
  else
    registrar "ERROR: el conteo de filas no coincide con $COMPARAR (diferencias arriba)."
    rm -f /tmp/nalux_conteo_*."$$"
    exit 1
  fi
fi
rm -f /tmp/nalux_conteo_*."$$"
registrar "Restauración terminada."
