# Mutarea AppMaxing pe server

Pe Mac totul merge local (`pnpm dev`). Cand vrei sa ruleze non-stop (programari, MCP de oriunde),
muti aplicatia pe un server cu Docker. Aceeasi imagine contine interfata, worker-ul (ffmpeg +
Whisper) si serverul MCP.

## Ce server

| Nevoie | Recomandare |
| --- | --- |
| 10-25 Pagini, cateva zeci de randari pe zi | 4 vCPU, 8 GB RAM, 160 GB SSD (ex. Hetzner CPX31 / CCX23, ~15-30 EUR/luna) |
| Multe randari + transcrieri | 8 vCPU, 16 GB RAM |

Whisper large-v3-turbo pe CPU transcrie un clip de 30 s in ~20-60 s, ok pentru short-form.
Orice VPS cu Ubuntu 24.04 merge. Ai nevoie si de un domeniu (sau subdomeniu, ex. `app.brandul-tau.com`)
cu un record `A` catre IP-ul serverului.

## Instalare (o singura data)

```bash
# pe server, ca root
curl -fsSL https://get.docker.com | sh
git clone https://github.com/sabinteodorovici-blip/appmaxing.git /opt/appmaxing
cd /opt/appmaxing
cp deploy/env.server.example .env
nano .env    # completeaza APPMAXING_PASSWORD, MCP_TOKEN (openssl rand -hex 32), APPMAXING_DOMAIN, APP_URL, cheile Meta, APPMAXING_SECRET
docker compose --profile https up -d --build
```

Prima pornire a worker-ului descarca modelul Whisper (~1.6 GB) in volumul de date.
Urmaresti cu `docker compose logs -f worker`.

Deschide `https://<domeniu>`: browserul cere parola (`APPMAXING_PASSWORD`, utilizator oricare).

## Ce ruleaza

| Serviciu | Rol |
| --- | --- |
| `web` | interfata + API + MCP prin HTTP (`/api/mcp`) |
| `worker` | coada de joburi: import, Whisper, randari ffmpeg |
| `caddy` | HTTPS automat (Let's Encrypt), upload-uri mari, timeouts lungi |

Toate datele (baza SQLite, videouri, randari, modelul Whisper) stau in volumul Docker `appmaxing-data`.

## Conectarea lui Claude la server

```bash
claude mcp add --transport http appmaxing https://<domeniu>/api/mcp \
  --header "Authorization: Bearer <MCP_TOKEN>"
```

Pe server Claude nu poate citi fisiere de pe calculatorul tau: la `import_video` / `produce_video`
da linkul direct de download al videoului (ex. din Higgsfield), iar serverul il descarca.

## Mutarea datelor de pe Mac

```bash
# pe Mac, cu aplicatia oprita
tar czf appmaxing-data.tgz data storage
scp appmaxing-data.tgz root@<server>:/opt/appmaxing/

# pe server
cd /opt/appmaxing
docker compose stop
docker run --rm -v appmaxing_appmaxing-data:/data -v "$PWD":/in ubuntu:24.04 bash -c \
  "mkdir -p /data/db /data/storage && tar xzf /in/appmaxing-data.tgz -C /tmp && cp /tmp/data/appmaxing.db* /data/db/ && cp -r /tmp/storage/. /data/storage/"
docker compose --profile https up -d
```

## Actualizare

```bash
cd /opt/appmaxing && git pull && docker compose --profile https up -d --build
```

Migrarile bazei de date ruleaza singure la pornire.

## Backup

```bash
# zilnic, din cron: baza + fisierele generate (fara originale si model, care sunt mari)
docker run --rm -v appmaxing_appmaxing-data:/data -v /root/backups:/out ubuntu:24.04 \
  tar czf /out/appmaxing-$(date +%F).tgz /data/db /data/storage/transcripts
```

Pentru siguranta completa, copiaza si `/data/storage/originals` pe un storage extern (ex. Hetzner Storage Box, S3/R2).

## Mai departe

- **Postgres + storage S3/R2**: cand vrei mai multe servere sau worker-e separate. Codul acceseaza
  baza doar prin Drizzle si fisierele doar prin `src/server/config.ts`, deci trecerea e locala.
- **Worker pe alt calculator**: acelasi `docker compose` cu doar serviciul `worker`, legat la aceeasi
  baza si acelasi storage (dupa trecerea pe Postgres + S3).
