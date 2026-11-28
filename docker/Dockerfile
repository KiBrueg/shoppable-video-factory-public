# n8n + FFmpeg + шрифт DejaVu.
# FFmpeg берём статической сборкой из отдельного образа: не зависим от того,
# есть ли в базовом образе n8n пакетный менеджер (apk).
ARG N8N_VERSION=2.49.8

FROM mwader/static-ffmpeg:7.1 AS ffmpeg
FROM debian:bookworm-slim AS fonts
RUN apt-get update \
 && apt-get install -y --no-install-recommends fonts-dejavu-core \
 && rm -rf /var/lib/apt/lists/*

FROM n8nio/n8n:${N8N_VERSION}
USER root
COPY --from=ffmpeg /ffmpeg /ffprobe /usr/local/bin/
COPY --from=fonts /usr/share/fonts/truetype/dejavu /usr/share/fonts/truetype/dejavu
USER node
