#!/usr/bin/env bash
# AppMaxing: instalare pe macOS (Apple Silicon). Se poate rula de mai multe ori fara probleme.
set -euo pipefail
cd "$(dirname "$0")/.."

say() { printf "\n\033[1;32m==>\033[0m %s\n" "$1"; }

if ! command -v brew >/dev/null 2>&1; then
  echo "Homebrew lipseste. Instaleaza-l de pe https://brew.sh si ruleaza scriptul din nou."
  exit 1
fi

say "Instalez ffmpeg, whisper-cpp si Node 22 (daca lipsesc)"
brew list ffmpeg >/dev/null 2>&1 || brew install ffmpeg
brew list whisper-cpp >/dev/null 2>&1 || brew install whisper-cpp
brew list postgresql@17 >/dev/null 2>&1 || brew install postgresql@17
brew services start postgresql@17 >/dev/null 2>&1 || true
PG_BIN="$(brew --prefix postgresql@17)/bin"
for _ in 1 2 3 4 5 6 7 8 9 10; do "$PG_BIN/pg_isready" -q && break; sleep 1; done
"$PG_BIN/psql" -lqt 2>/dev/null | cut -d '|' -f 1 | grep -qw appmaxing || "$PG_BIN/createdb" appmaxing
if ! command -v node >/dev/null 2>&1 || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 22 ]; then
  brew install node@22
  brew link --overwrite --force node@22
fi
command -v pnpm >/dev/null 2>&1 || corepack enable pnpm || npm install -g pnpm

say "Verific ffmpeg (trebuie sa aiba libass si libx264)"
ffmpeg -hide_banner -filters 2>/dev/null | grep -q " ass " || { echo "ffmpeg nu are filtrul ass (libass)."; exit 1; }
ffmpeg -hide_banner -encoders 2>/dev/null | grep -q libx264 || { echo "ffmpeg nu are libx264."; exit 1; }

WHISPER_BIN="$(command -v whisper-cli || true)"
if [ -z "$WHISPER_BIN" ]; then
  echo "Nu gasesc whisper-cli dupa instalare. Ruleaza: brew reinstall whisper-cpp"
  exit 1
fi

MODEL="models/ggml-large-v3-turbo.bin"
if [ ! -f "$MODEL" ]; then
  say "Descarc modelul Whisper large-v3-turbo (~1.6 GB, o singura data)"
  mkdir -p models
  curl -L --fail --progress-bar -o "$MODEL.part" \
    "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo.bin"
  mv "$MODEL.part" "$MODEL"
fi

if [ ! -f .env.local ]; then
  say "Creez .env.local"
  cp .env.example .env.local
  sed -i '' "s|^WHISPER_BIN=.*|WHISPER_BIN=$WHISPER_BIN|" .env.local
fi

# Cheia cu care se cripteaza token-urile Meta. Se genereaza o singura data; nu o schimba dupa ce conectezi conturi.
if ! grep -q "^APPMAXING_SECRET=." .env.local; then
  say "Generez cheia de criptare pentru token-uri"
  sed -i '' '/^APPMAXING_SECRET=/d' .env.local
  echo "APPMAXING_SECRET=$(openssl rand -hex 32)" >> .env.local
fi

say "Instalez dependintele"
pnpm install

mkdir -p storage
say "Gata. Porneste aplicatia cu:  pnpm dev   apoi deschide http://localhost:3000"
