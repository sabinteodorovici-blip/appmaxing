#!/usr/bin/env bash
# Punctul de intrare al containerului: web | worker | mcp | shell
set -euo pipefail
cd /app
mkdir -p /data/storage /data/models

model_check() {
  if [ ! -f "$WHISPER_MODEL" ]; then
    if [ "${WHISPER_AUTO_DOWNLOAD:-1}" = "1" ]; then
      echo "[appmaxing] Descarc modelul Whisper in $WHISPER_MODEL (~1.6 GB, o singura data)"
      curl -fL --retry 3 -o "$WHISPER_MODEL.part" \
        "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/$(basename "$WHISPER_MODEL")" \
        && mv "$WHISPER_MODEL.part" "$WHISPER_MODEL" \
        || echo "[appmaxing] Nu am putut descarca modelul. Transcrierile vor da eroare pana il pui in /data/models."
    else
      echo "[appmaxing] Atentie: lipseste $WHISPER_MODEL. Transcrierile vor da eroare."
    fi
  fi
}

case "${1:-web}" in
  web)    node_modules/.bin/tsx scripts/db-migrate.ts
          exec node_modules/.bin/next start -p "${PORT:-3000}" ;;
  worker) model_check; exec node_modules/.bin/tsx worker/index.ts ;;
  mcp)    exec node_modules/.bin/tsx --tsconfig tsconfig.json mcp/index.ts ;;
  shell)  exec bash ;;
  *)      exec "$@" ;;
esac
