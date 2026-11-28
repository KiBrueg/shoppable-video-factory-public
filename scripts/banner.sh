#!/bin/sh
# =============================================================================
# banner.sh — накладывает товарный баннер на вертикальное видео (9:16).
#
# Что делает:
#   1. Проверяет вход: видео читается и имеет видеопоток, длительность в рамках,
#      фото товара декодируется (битые файлы отсекаются до рендера).
#   2. Приводит видео к 1080x1920 / 30 fps (letterbox, без обрезки).
#   3. Постоянно показывает метку "Werbung" (маркировка рекламы, UWG §5a).
#   4. В последние N секунд показывает карточку: фото товара, название, цена, CTA.
#   5. Звук: лицензированная музыка (-M) → иначе исходный → иначе тишина (совместимость).
#   6. Пишет результат атомарно (tmp → mv): n8n никогда не прочитает недописанный файл.
#
# Безопасность: пользовательский текст (название, цена, CTA) НЕ подставляется
# в filtergraph напрямую — он пишется во временные файлы и читается через
# drawtext=textfile=..., поэтому символы вроде ' : , ; [ ] не ломают фильтр.
# Из n8n текст передаётся в base64 (-T/-C/-L): в команду не попадают кавычки/$()/`.
#
# Использование:
#   banner.sh -i in.mp4 -p product.jpg -t "Titel" -c "29,99 €" -o out.mp4
#             [-a "Link im Pin ↓"] [-s 4] [-l "Werbung"] [-f font.ttf]
#             [-M music_dir] [-m min_sec] [-x max_sec]
#   -T/-C/-L  : то же, что -t/-c/-l, но значение в base64
#   -s        : сколько секунд в конце показывать карточку (по умолчанию 4)
#   -m / -x   : минимальная / максимальная длительность (по умолчанию 4 / 60 c);
#               короче минимума — ошибка, длиннее максимума — обрезается
#   -M <dir>  : случайный трек (.mp3/.m4a/.aac/.wav) заменяет звук, fade-out в конце.
#               Только музыка с коммерческой лицензией!
#   Переменные: BANNER_FONT, BANNER_FONT_BOLD, BANNER_TIMEOUT (сек, по умолчанию 300)
#
# Коды выхода: 0 успех (путь к файлу — последней строкой stdout) · 2 аргументы ·
#   3 нет файла/зависимости · 4 битое/неподходящее медиа · 5 сбой/таймаут FFmpeg
# =============================================================================
set -eu   # POSIX sh: работает в dash/busybox/bash

usage() { awk 'NR>1 && /^#/ { sub(/^# ?/, ""); print; next } NR>1 { exit }' "$0" >&2; exit 2; }
die() { code="$1"; shift; echo "banner.sh: $*" >&2; exit "$code"; }
b64d() { printf '%s' "$1" | base64 -d 2>/dev/null || die 2 "invalid base64 argument"; }
is_num() { case "$1" in ''|*[!0-9.]*|*.*.*) return 1 ;; *) return 0 ;; esac; }

IN="" PRODUCT="" TITLE="" PRICE="" OUT="" MUSIC_DIR=""
CTA="Link im Pin ↓"
BANNER_SECONDS=4
MIN_SEC=4
MAX_SEC=60
LABEL="Werbung"
FONT="${BANNER_FONT:-/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf}"
FONT_BOLD="${BANNER_FONT_BOLD:-/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf}"
TIMEOUT_SEC="${BANNER_TIMEOUT:-300}"

while getopts ":i:p:t:c:T:C:o:a:s:l:L:M:f:m:x:h" opt; do
  case "$opt" in
    i) IN="$OPTARG" ;;        p) PRODUCT="$OPTARG" ;;
    t) TITLE="$OPTARG" ;;     c) PRICE="$OPTARG" ;;
    T) TITLE="$(b64d "$OPTARG")" ;;
    C) PRICE="$(b64d "$OPTARG")" ;;
    o) OUT="$OPTARG" ;;       a) CTA="$OPTARG" ;;
    s) BANNER_SECONDS="$OPTARG" ;;
    l) LABEL="$OPTARG" ;;     f) FONT="$OPTARG"; FONT_BOLD="$OPTARG" ;;
    L) LABEL="$(b64d "$OPTARG")" ;;
    M) MUSIC_DIR="$OPTARG" ;;
    m) MIN_SEC="$OPTARG" ;;   x) MAX_SEC="$OPTARG" ;;
    *) usage ;;
  esac
done

# --- Валидация аргументов и окружения -----------------------------------------
{ [ -n "$IN" ] && [ -n "$PRODUCT" ] && [ -n "$TITLE" ] && [ -n "$OUT" ]; } || usage
for v in "$BANNER_SECONDS" "$MIN_SEC" "$MAX_SEC" "$TIMEOUT_SEC"; do
  is_num "$v" || die 2 "numeric option expected, got: $v"
done
command -v ffmpeg  >/dev/null 2>&1 || die 3 "ffmpeg not found"
command -v ffprobe >/dev/null 2>&1 || die 3 "ffprobe not found"
[ -f "$IN" ]      || die 3 "input video not found: $IN"
[ -s "$IN" ]      || die 4 "input video is empty: $IN"
[ -f "$PRODUCT" ] || die 3 "product image not found: $PRODUCT"
[ -f "$FONT" ]    || die 3 "font not found: $FONT"
[ -f "$FONT_BOLD" ] || FONT_BOLD="$FONT"

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
trap 'exit 130' INT TERM

# Таймаут для FFmpeg (busybox/coreutils timeout есть почти везде; если нет — без него).
run() {
  if command -v timeout >/dev/null 2>&1; then timeout "$TIMEOUT_SEC" "$@"; else "$@"; fi
}

# --- Проверка медиа ------------------------------------------------------------
VSTREAM="$(ffprobe -v error -select_streams v:0 -show_entries stream=codec_type -of csv=p=0 "$IN" 2>/dev/null || true)"
[ "$VSTREAM" = "video" ] || die 4 "no readable video stream in: $IN"
DUR="$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$IN" 2>/dev/null || true)"
is_num "$DUR" || die 4 "cannot determine duration of: $IN (got '$DUR')"
awk -v d="$DUR" -v m="$MIN_SEC" 'BEGIN{exit !(d+0 >= m+0)}' || die 4 "video too short: ${DUR}s < ${MIN_SEC}s"
DUR="$(awk -v d="$DUR" -v x="$MAX_SEC" 'BEGIN{if (d+0 > x+0) d = x; printf "%.3f", d}')"
HAS_AUDIO="$(ffprobe -v error -select_streams a:0 -show_entries stream=codec_type -of csv=p=0 "$IN" 2>/dev/null || true)"

# Фото товара → PNG во временной папке: проверка, что декодируется, и формат не зависит
# от расширения (сайт может отдать webp/png под именем .jpg).
ffmpeg -hide_banner -loglevel error -y -i "$PRODUCT" -frames:v 1 "$TMP/prod.png" 2>"$TMP/img.err" \
  || die 4 "product image is not decodable: $PRODUCT ($(head -c 200 "$TMP/img.err"))"

# --- Тексты --------------------------------------------------------------------
# Название: максимум 2 строки по ~26 символов, лишнее обрезаем многоточием.
printf '%s' "$TITLE" | tr -d '\r' | tr '\n' ' ' | fold -s -w 26 | head -n 2 > "$TMP/title.txt"
if [ "$(printf '%s\n' "$TITLE" | tr '\n' ' ' | fold -s -w 26 | awk 'END{print NR}')" -gt 2 ]; then
  sed -i '$ s/[[:space:]]*$/…/' "$TMP/title.txt"
fi
printf '%s' "$PRICE" | tr -d '\r\n' > "$TMP/price.txt"
printf '%s' "$CTA"   | tr -d '\r\n' > "$TMP/cta.txt"
printf '%s' "$LABEL" | tr -d '\r\n' > "$TMP/label.txt"

# --- Момент появления баннера ---------------------------------------------------
START="$(awk -v d="$DUR" -v s="$BANNER_SECONDS" 'BEGIN{x=d-s; if(x<0)x=0; printf "%.2f", x}')"
EN="enable='gte(t,${START})'"

# --- Filtergraph ---------------------------------------------------------------
# Координаты карточки: внизу, отступ 40 px, высота 380 px.
FG="[0:v]scale=1080:1920:force_original_aspect_ratio=decrease,\
pad=1080:1920:(ow-iw)/2:(oh-ih)/2:black,setsar=1,fps=30[base];\
[1:v]scale=300:300:force_original_aspect_ratio=decrease,\
pad=300:300:(ow-iw)/2:(oh-ih)/2:white,format=rgba[prod];\
[base]drawbox=x=40:y=1480:w=1000:h=380:color=white@0.94:t=fill:${EN}[b1];\
[b1][prod]overlay=x=80:y=1520:shortest=1:${EN}[b2];\
[b2]drawtext=fontfile=${FONT_BOLD}:textfile=${TMP}/title.txt:x=410:y=1530:\
fontsize=42:line_spacing=10:fontcolor=0x111111:${EN},\
drawtext=fontfile=${FONT_BOLD}:textfile=${TMP}/price.txt:x=410:y=1660:\
fontsize=56:fontcolor=0xE60023:${EN},\
drawtext=fontfile=${FONT}:textfile=${TMP}/cta.txt:x=410:y=1755:\
fontsize=38:fontcolor=0x333333:${EN},\
drawtext=fontfile=${FONT_BOLD}:textfile=${TMP}/label.txt:x=40:y=60:\
fontsize=34:fontcolor=white:box=1:boxcolor=black@0.55:boxborderw=12,format=yuv420p[v]"

# --- Звук: музыка → исходный → тишина -------------------------------------------
MUSIC=""
if [ -n "$MUSIC_DIR" ] && [ -d "$MUSIC_DIR" ]; then
  MUSIC="$(find "$MUSIC_DIR" -maxdepth 1 -type f \( -iname '*.mp3' -o -iname '*.m4a' -o -iname '*.aac' -o -iname '*.wav' \) \
    | awk 'BEGIN{srand()} {a[NR]=$0} END{if(NR) print a[int(rand()*NR)+1]}')"
fi

FADE="$(awk -v d="$DUR" 'BEGIN{x=d-1.5; if(x<0)x=0; printf "%.2f", x}')"
if [ -n "$MUSIC" ]; then
  set -- -stream_loop -1 -i "$MUSIC"
  FG="${FG};[2:a]atrim=0:${DUR},asetpts=N/SR/TB,afade=t=out:st=${FADE}:d=1.5[a]"
  AMAP="[a]"
  echo "music: $MUSIC" >&2
elif [ -n "$HAS_AUDIO" ]; then
  set --
  AMAP="0:a:0"
else
  set -- -f lavfi -i "anullsrc=r=44100:cl=stereo"
  AMAP="2:a"
fi

OUT_DIR="$(dirname "$OUT")"
mkdir -p "$OUT_DIR"
PART="$OUT_DIR/.$(basename "$OUT").part.mp4"
rm -f "$PART"

if ! run ffmpeg -hide_banner -loglevel error -y \
  -i "$IN" -loop 1 -i "$TMP/prod.png" "$@" \
  -filter_complex "$FG" \
  -map "[v]" -map "$AMAP" \
  -c:v libx264 -preset veryfast -crf 23 -maxrate 8M -bufsize 16M -pix_fmt yuv420p \
  -c:a aac -b:a 128k -ar 44100 -t "$DUR" -movflags +faststart \
  "$PART" 2>"$TMP/ffmpeg.err"; then
  rm -f "$PART"
  die 5 "ffmpeg failed: $(tail -c 400 "$TMP/ffmpeg.err")"
fi
[ -s "$PART" ] || die 5 "ffmpeg produced empty output"
mv -f "$PART" "$OUT"

echo "$OUT"
