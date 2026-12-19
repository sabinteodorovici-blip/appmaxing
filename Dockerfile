# AppMaxing: o singura imagine pentru interfata (web), worker (ffmpeg + Whisper) si serverul MCP.
# Build:   docker build -t appmaxing .
# Pornire: docker compose up -d   (vezi docker-compose.yml si docs/DEPLOY.md)

ARG NODE_VERSION=22.23.5
ARG WHISPER_VERSION=v1.9.6

# ---------- baza: Ubuntu + ffmpeg + Node ----------
FROM ubuntu:24.04 AS base
ARG NODE_VERSION
ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl xz-utils ffmpeg tini \
 && rm -rf /var/lib/apt/lists/*
RUN ARCH="$(dpkg --print-architecture)"; case "$ARCH" in amd64) A=x64;; arm64) A=arm64;; *) echo "arhitectura nesuportata: $ARCH"; exit 1;; esac \
 && curl -fsSL "https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-${A}.tar.xz" | tar -xJ -C /usr/local --strip-components=1 \
 && corepack enable
WORKDIR /app

# ---------- whisper.cpp (whisper-cli static) ----------
FROM base AS whisper
ARG WHISPER_VERSION
RUN apt-get update && apt-get install -y --no-install-recommends build-essential cmake git && rm -rf /var/lib/apt/lists/*
RUN git clone --depth 1 --branch "${WHISPER_VERSION}" https://github.com/ggml-org/whisper.cpp /src/whisper \
 && cmake -S /src/whisper -B /src/whisper/build -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF -DWHISPER_BUILD_TESTS=OFF -DGGML_NATIVE=OFF \
 && cmake --build /src/whisper/build -j"$(nproc)" --target whisper-cli \
 && cp /src/whisper/build/bin/whisper-cli /usr/local/bin/whisper-cli

# ---------- dependinte + build Next.js ----------
FROM base AS build
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build

# ---------- imaginea finala ----------
FROM base AS runtime
ENV NODE_ENV=production \
    APPMAXING_DATA_DIR=/data \
    APPMAXING_DB=/data/db/appmaxing.db \
    APPMAXING_STORAGE=/data/storage \
    WHISPER_BIN=/usr/local/bin/whisper-cli \
    WHISPER_MODEL=/data/models/ggml-large-v3-turbo.bin \
    WHISPER_THREADS=4 \
    PORT=3000
COPY --from=whisper /usr/local/bin/whisper-cli /usr/local/bin/whisper-cli
COPY --from=build /app /app
COPY scripts/docker-entrypoint.sh /usr/local/bin/appmaxing
RUN chmod +x /usr/local/bin/appmaxing && mkdir -p /data
VOLUME ["/data"]
EXPOSE 3000
ENTRYPOINT ["tini", "--", "appmaxing"]
CMD ["web"]
