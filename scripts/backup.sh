#!/bin/sh
# =============================================================================
# backup.sh — бэкап стека SVF на хосте (НЕ внутри контейнера). docs/RUNBOOK.md §6.
#
#   scripts/backup.sh [-d backup_dir] [-k keep_days] [-p compose_project] [-n]
#
#   -d  куда класть архивы (по умолчанию ./backup рядом с docker-compose.yml)
#   -k  сколько дней хранить старые архивы (по умолчанию 30; 0 — не удалять)
#   -p  имя compose-проекта (по умолчанию svf → тома svf_n8n_data, svf_shlink_data)
#   -n  без остановки сервисов (быстрее, но копия SQLite может быть неконсистентной)
#
# Что сохраняет: тома n8n (workflow, Credentials, Data Tables) и Shlink,
# media/reports, media/music, media/personas. Ролики raw/img/out — нет (восстановимы).
# .env НЕ копируется: N8N_ENCRYPTION_KEY храни в менеджере паролей.
#
# Сервисы останавливаются на время копии (~30 с) и запускаются снова даже при
# ошибке (trap). Архивы — chmod 600. Коды выхода: 0 ок · 2 аргументы · 3 нет
# docker/тома · 4 ошибка архивации.
# Cron (вс 04:00): 0 4 * * 0 cd /opt/svf && sh scripts/backup.sh >> backup/backup.log 2>&1
# =============================================================================
set -eu
umask 077

DIR="./backup"; KEEP=30; PROJECT="svf"; STOP=1
while getopts "d:k:p:nh" opt; do
  case "$opt" in
    d) DIR="$OPTARG" ;;
    k) KEEP="$OPTARG" ;;
    p) PROJECT="$OPTARG" ;;
    n) STOP=0 ;;
    *) sed -n '2,22p' "$0" | sed 's/^# \{0,1\}//' >&2; exit 2 ;;
  esac
done
case "$KEEP" in ''|*[!0-9]*) echo "backup.sh: -k must be a number" >&2; exit 2 ;; esac
case "$PROJECT" in ''|*[!a-z0-9_-]*) echo "backup.sh: invalid project name" >&2; exit 2 ;; esac

command -v docker >/dev/null 2>&1 || { echo "backup.sh: docker not found" >&2; exit 3; }
[ -f docker-compose.yml ] || { echo "backup.sh: run from the stack directory (docker-compose.yml)" >&2; exit 3; }
for v in n8n_data shlink_data; do
  docker volume inspect "${PROJECT}_${v}" >/dev/null 2>&1 || { echo "backup.sh: volume ${PROJECT}_${v} not found" >&2; exit 3; }
done

mkdir -p "$DIR"
DIR_ABS="$(cd "$DIR" && pwd)"
TS="$(date +%F_%H%M)"
log() { echo "$(date '+%F %T') $*"; }

restart() { if [ "$STOP" = 1 ]; then docker compose -p "$PROJECT" start n8n shlink >/dev/null 2>&1 || true; fi; }
trap restart EXIT INT TERM

if [ "$STOP" = 1 ]; then log "stop n8n, shlink"; docker compose -p "$PROJECT" stop n8n shlink >/dev/null; fi

for v in n8n_data shlink_data; do
  out="${v}-${TS}.tgz"
  log "volume ${PROJECT}_${v} -> $DIR_ABS/$out"
  docker run --rm -v "${PROJECT}_${v}:/v:ro" -v "$DIR_ABS:/b" alpine:3 \
    tar czf "/b/$out" -C /v . || { echo "backup.sh: tar failed for $v" >&2; exit 4; }
done

restart; trap - EXIT INT TERM

set --
for d in media/reports media/music media/personas; do [ -d "$d" ] && set -- "$@" "$d"; done
if [ "$#" -gt 0 ]; then
  log "media meta -> $DIR_ABS/media-meta-${TS}.tgz"
  tar czf "$DIR_ABS/media-meta-${TS}.tgz" "$@" || { echo "backup.sh: tar media failed" >&2; exit 4; }
fi

chmod 600 "$DIR_ABS"/*.tgz 2>/dev/null || true
if [ "$KEEP" -gt 0 ]; then
  n="$(find "$DIR_ABS" -maxdepth 1 -name '*.tgz' -mtime +"$KEEP" -print | wc -l | tr -d ' ')"
  find "$DIR_ABS" -maxdepth 1 -name '*.tgz' -mtime +"$KEEP" -exec rm -f {} +
  log "removed $n archive(s) older than $KEEP days"
fi
log "done: $(du -sh "$DIR_ABS" | cut -f1) in $DIR_ABS — copy it OFF the VPS (scp)"
