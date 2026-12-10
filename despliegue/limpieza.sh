#!/usr/bin/env bash
# =====================================================================
# NALUX · Limpieza periódica de tablas de sistema (revisión general M6)
#
#   despliegue/limpieza.sh [archivo-de-configuracion]
#
# Borra, como dueño (nalux), los intentos de ingreso de más de DIAS_INTENTOS días (30) y las
# sesiones cerradas o vencidas hace más de DIAS_SESIONES días (90), con la función
# limpiar_tablas_sistema() de V014. La auditoría no se toca.
# Usa la misma configuración que respaldo.sh (/etc/nalux/respaldo.env: PGHOST, PGDATABASE,
# PGUSER y la contraseña en ~/.pgpass).
# =====================================================================
set -Eeuo pipefail

CONFIG="${1:-/etc/nalux/respaldo.env}"
if [[ -f "$CONFIG" ]]; then
  set -a
  # shellcheck disable=SC1090
  source "$CONFIG"
  set +a
fi
: "${PGDATABASE:?Falta PGDATABASE}" "${PGUSER:?Falta PGUSER}"
DIAS_INTENTOS="${DIAS_INTENTOS:-30}"
DIAS_SESIONES="${DIAS_SESIONES:-90}"
if [[ -n "${PG_BIN:-}" ]]; then PATH="$PG_BIN:$PATH"; fi

resultado="$(psql -X -v ON_ERROR_STOP=1 -At -F ' ' \
  -c "SELECT intentos_borrados, sesiones_borradas FROM limpiar_tablas_sistema($DIAS_INTENTOS, $DIAS_SESIONES)")"
read -r intentos sesiones <<<"$resultado"
echo "[$(date '+%F %T')] Limpieza: $intentos intentos de ingreso y $sesiones sesiones borrados."
