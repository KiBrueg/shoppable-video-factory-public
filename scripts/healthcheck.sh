#!/bin/sh
# =============================================================================
# healthcheck.sh — состояние медиа-хранилища для SVF 21 · Healthcheck.
#
#   healthcheck.sh <media_dir> [retention_days]
#
# 1. Создаёт недостающие подпапки (raw img out music personas reports).
# 2. Удаляет исходники raw/ и img/ старше retention_days (0 — не удалять),
#    готовые ролики out/ — старше 2×retention_days. reports/ и music/ не трогает.
# 3. Печатает одну строку JSON: права, диск, FFmpeg, шрифт, объём медиа, счётчики.
# Всегда exit 0 (ошибки — в полях JSON), чтобы workflow мог собрать полный отчёт.
# =============================================================================
set -u
DIR="${1:-/data/media}"
RET="${2:-14}"
case "$RET" in ''|*[!0-9]*) RET=14 ;; esac
case "$DIR" in /*) ;; *) echo '{"error":"media_dir must be absolute"}'; exit 0 ;; esac

for sub in raw img out music personas reports; do mkdir -p "$DIR/$sub" 2>/dev/null || true; done

deleted=0
if [ "$RET" -gt 0 ]; then
  for spec in "raw:$RET" "img:$RET" "out:$((RET * 2))"; do
    sub="${spec%%:*}"; days="${spec#*:}"
    n="$(find "$DIR/$sub" -type f -mtime +"$days" -print 2>/dev/null | wc -l | tr -d ' ')"
    find "$DIR/$sub" -type f -mtime +"$days" -exec rm -f {} + 2>/dev/null || true
    deleted=$((deleted + n))
  done
fi

writable=false
if touch "$DIR/.hc_probe" 2>/dev/null && rm -f "$DIR/.hc_probe"; then writable=true; fi
disk_pct="$(df -P "$DIR" 2>/dev/null | awk 'NR==2 {gsub(/%/, "", $5); print $5}')"
free_mb="$(df -Pm "$DIR" 2>/dev/null | awk 'NR==2 {print $4}')"
media_mb="$(du -sm "$DIR" 2>/dev/null | awk '{print $1}')"
# shellcheck disable=SC1003  # удаляем кавычки и обратные слэши для валидного JSON
ffmpeg_v="$(ffmpeg -hide_banner -version 2>/dev/null | head -n 1 | tr -d '"\\' | cut -c1-60)"
font=false; [ -f "${BANNER_FONT:-/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf}" ] && font=true
music="$(find "$DIR/music" -maxdepth 1 -type f 2>/dev/null | wc -l | tr -d ' ')"
outs="$(find "$DIR/out" -type f -name '*.mp4' 2>/dev/null | wc -l | tr -d ' ')"

printf '{"media_dir":"%s","writable":%s,"disk_used_pct":%s,"free_mb":%s,"media_mb":%s,"ffmpeg":"%s","font":%s,"music_files":%s,"rendered_files":%s,"deleted":%s,"retention_days":%s}\n' \
  "$DIR" "$writable" "${disk_pct:-0}" "${free_mb:-0}" "${media_mb:-0}" "$ffmpeg_v" "$font" "${music:-0}" "${outs:-0}" "$deleted" "$RET"
