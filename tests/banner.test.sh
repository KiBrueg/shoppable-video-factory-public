#!/bin/sh
# shellcheck disable=SC2015  # ok/bad всегда возвращают 0 → «A && ok || bad» безопасно
# =============================================================================
# Интеграционные тесты scripts/banner.sh на синтетических медиа (нужен ffmpeg).
#   sh tests/banner.test.sh            # текущий sh
#   SHELL_UNDER_TEST=dash sh tests/banner.test.sh
# =============================================================================
set -u
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SH="${SHELL_UNDER_TEST:-sh}"
BANNER="$ROOT/scripts/banner.sh"
W="$(mktemp -d)"
trap 'rm -rf "$W"' EXIT
FONT="${BANNER_FONT:-$(fc-match -f '%{file}' 'DejaVu Sans' 2>/dev/null || echo /usr/share/fonts/truetype/dejavu/DejaVuSans.ttf)}"
export BANNER_FONT="$FONT" BANNER_FONT_BOLD="$FONT"
pass=0 fail=0

ok()   { pass=$((pass + 1)); echo "  ✔ $1"; }
bad()  { fail=$((fail + 1)); echo "  ✖ $1"; }
expect_code() {  # expect_code <name> <expected_exit> <args...>
  name="$1"; want="$2"; shift 2
  "$SH" "$BANNER" "$@" >"$W/out.txt" 2>"$W/err.txt"; got=$?
  if [ "$got" -eq "$want" ]; then ok "$name (exit $got)"; else bad "$name: exit $got, ожидали $want — $(tail -c 200 "$W/err.txt")"; fi
}
probe() { ffprobe -v error -select_streams "$2" -show_entries "$3" -of csv=p=0 "$1" 2>/dev/null | head -n 1; }

echo "banner.sh tests ($SH, font: $FONT)"
ffmpeg -hide_banner -loglevel error -f lavfi -i testsrc=size=720x1280:rate=30 -f lavfi -i sine=f=440 -t 6 -c:v libx264 -pix_fmt yuv420p -c:a aac "$W/ok.mp4"
ffmpeg -hide_banner -loglevel error -f lavfi -i testsrc=size=720x1280:rate=30 -t 6 -c:v libx264 -pix_fmt yuv420p "$W/silent.mp4"
ffmpeg -hide_banner -loglevel error -f lavfi -i testsrc=size=720x1280:rate=30 -t 2 -c:v libx264 -pix_fmt yuv420p "$W/short.mp4"
ffmpeg -hide_banner -loglevel error -f lavfi -i testsrc=size=1280x720:rate=25 -t 70 -c:v libx264 -preset ultrafast -pix_fmt yuv420p "$W/long_landscape.mp4"
ffmpeg -hide_banner -loglevel error -f lavfi -i color=c=orange:s=800x800 -frames:v 1 "$W/prod.jpg"
ffmpeg -hide_banner -loglevel error -f lavfi -i color=c=blue:s=640x480 -frames:v 1 -c:v png -f image2 "$W/prod_is_png.jpg"
mkdir -p "$W/music" && ffmpeg -hide_banner -loglevel error -f lavfi -i sine=f=220 -t 3 "$W/music/track.mp3"
head -c 4096 /dev/urandom > "$W/broken.mp4"
head -c 2048 /dev/urandom > "$W/broken.jpg"
: > "$W/empty.mp4"
T64="$(printf '%s' "Kabellose Kopfhörer ANC, 40 h Akku" | base64 | tr -d '\n')"
C64="$(printf '%s' "29,99 €" | base64 | tr -d '\n')"

# --- успешные сценарии ---
expect_code "базовый рендер" 0 -i "$W/ok.mp4" -p "$W/prod.jpg" -T "$T64" -C "$C64" -o "$W/o1.mp4"
[ "$(probe "$W/o1.mp4" v:0 stream=width,height)" = "1080,1920" ] && ok "1080x1920" || bad "размер $(probe "$W/o1.mp4" v:0 stream=width,height)"
[ "$(probe "$W/o1.mp4" v:0 stream=codec_name)" = "h264" ] && ok "H.264" || bad "кодек"
[ "$(tail -n 1 "$W/out.txt")" = "$W/o1.mp4" ] && ok "stdout = путь к файлу" || bad "stdout: $(cat "$W/out.txt")"
set -- "$W"/.*.part.mp4; [ -e "$1" ] && bad "остался .part-файл" || ok "атомарная запись (нет .part)"

expect_code "видео без звука → тишина" 0 -i "$W/silent.mp4" -p "$W/prod.jpg" -t "T" -c "1 €" -o "$W/o2.mp4"
[ "$(probe "$W/o2.mp4" a:0 stream=codec_name)" = "aac" ] && ok "добавлена аудиодорожка" || bad "нет аудио"

expect_code "музыка из папки" 0 -i "$W/ok.mp4" -p "$W/prod.jpg" -t "T" -c "1 €" -M "$W/music" -o "$W/o3.mp4"
grep -q "music:" "$W/err.txt" && ok "трек выбран" || bad "музыка не подставлена"

expect_code "длинное горизонтальное видео обрезается до -x" 0 -i "$W/long_landscape.mp4" -p "$W/prod.jpg" -t "T" -c "1" -x 10 -o "$W/o4.mp4"
d="$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$W/o4.mp4" | cut -d. -f1)"
[ "${d:-0}" -le 10 ] && ok "длительность ≤ 10 c ($d)" || bad "длительность $d"

expect_code "PNG под именем .jpg" 0 -i "$W/ok.mp4" -p "$W/prod_is_png.jpg" -t "T" -c "1" -o "$W/o5.mp4"
expect_code "-s больше длительности" 0 -i "$W/ok.mp4" -p "$W/prod.jpg" -t "T" -c "1" -s 30 -o "$W/o6.mp4"

INJ="x'; drawtext=text=pwned:x=0:y=0 [v]; \$(touch $W/pwned) \`touch $W/pwned2\`"
expect_code "инъекция в названии" 0 -i "$W/ok.mp4" -p "$W/prod.jpg" -T "$(printf '%s' "$INJ" | base64 | tr -d '\n')" -c "1" -o "$W/o7.mp4"
[ ! -e "$W/pwned" ] && [ ! -e "$W/pwned2" ] && ok "команды из названия не выполнены" || bad "ИНЪЕКЦИЯ СРАБОТАЛА"

LONG="$(printf 'Sehr langer Produkttitel %.0s' 1 2 3 4 5 6)"
expect_code "очень длинное название" 0 -i "$W/ok.mp4" -p "$W/prod.jpg" -t "$LONG" -c "1" -o "$W/o8.mp4"

# --- ошибки ---
expect_code "нет аргументов" 2
expect_code "нет видео" 3 -i "$W/nope.mp4" -p "$W/prod.jpg" -t T -o "$W/x.mp4"
expect_code "нет картинки" 3 -i "$W/ok.mp4" -p "$W/nope.jpg" -t T -o "$W/x.mp4"
expect_code "пустой видеофайл" 4 -i "$W/empty.mp4" -p "$W/prod.jpg" -t T -o "$W/x.mp4"
expect_code "битое видео" 4 -i "$W/broken.mp4" -p "$W/prod.jpg" -t T -o "$W/x.mp4"
expect_code "битая картинка" 4 -i "$W/ok.mp4" -p "$W/broken.jpg" -t T -o "$W/x.mp4"
expect_code "видео короче минимума (2 c < 4 c)" 4 -i "$W/short.mp4" -p "$W/prod.jpg" -t T -o "$W/x.mp4"
expect_code "нечисловой -s" 2 -i "$W/ok.mp4" -p "$W/prod.jpg" -t T -s 'abc' -o "$W/x.mp4"
expect_code "битый base64" 2 -i "$W/ok.mp4" -p "$W/prod.jpg" -T '!!!' -o "$W/x.mp4"
[ ! -e "$W/x.mp4" ] && ok "при ошибках выходной файл не создан" || bad "остался частичный x.mp4"

echo "banner.sh: $pass passed, $fail failed"
[ "$fail" -eq 0 ]
