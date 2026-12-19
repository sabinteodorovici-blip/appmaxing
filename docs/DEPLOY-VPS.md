# AppMaxing pe un VPS propriu (Docker)

> Varianta gratuita (site pe Vercel, baza + fisiere pe Supabase, worker pe Mac) e in [DEPLOY.md](DEPLOY.md).
> Aici e varianta platita, totul pe un singur server: Postgres, interfata, worker, HTTPS.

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
nano .env    # completeaza POSTGRES_PASSWORD, APP_PASSWORD, MCP_TOKEN (openssl rand -hex 32), APPMAXING_DOMAIN, APP_URL, cheile Meta, APPMAXING_SECRET
docker compose --profile https up -d --build
```

Prima pornire a worker-ului descarca modelul Whisper (~1.6 GB) in volumul de date.
Urmaresti cu `docker compose logs -f worker`.

Deschide `https://<domeniu>`: apare pagina de login (parola din `APP_PASSWORD`).

## Ce ruleaza

| Serviciu | Rol |
| --- | --- |
| `db` | Postgres 17 (volumul `pgdata`) |
| `web` | interfata + API + MCP prin HTTP (`/api/mcp`) |
| `worker` | coada de joburi: import, Whisper, randari ffmpeg |
| `caddy` | HTTPS automat (Let's Encrypt), upload-uri mari, timeouts lungi |

Baza sta in volumul `pgdata`; videourile, randarile si modelul Whisper in `appmaxing-data`.

## Conectarea lui Claude la server

```bash
claude mcp add --transport http appmaxing https://<domeniu>/api/mcp \
  --header "Authorization: Bearer <MCP_TOKEN>"
```

Pe server Claude nu poate citi fisiere de pe calculatorul tau: la `import_video` / `produce_video`
da linkul direct de download al videoului (ex. din Higgsfield), iar serverul il descarca.

## Mutarea datelor de pe Mac

Pe Mac datele stau in Postgres local + `storage/`. Cel mai simplu:

```bash
# pe Mac
pg_dump --no-owner --data-only appmaxing > appmaxing.sql
tar czf storage.tgz storage
scp appmaxing.sql storage.tgz root@<server>:/opt/appmaxing/

# pe server (dupa prima pornire, ca sa existe tabelele)
cd /opt/appmaxing
docker compose stop web worker
docker compose exec -T db psql -U appmaxing appmaxing < appmaxing.sql
docker run --rm -v appmaxing_appmaxing-data:/data -v "$PWD":/in ubuntu:24.04 bash -c \
  "tar xzf /in/storage.tgz -C /tmp && cp -r /tmp/storage/. /data/storage/"
docker compose --profile https up -d
```

Daca vii direct de la versiunea veche cu SQLite (`data/appmaxing.db`), foloseste
`pnpm db:import-sqlite` (vezi [DEPLOY.md](DEPLOY.md#datele-vechi-de-pe-mac)).

## Actualizare

```bash
cd /opt/appmaxing && git pull && docker compose --profile https up -d --build
```

Migrarile bazei de date ruleaza singure la pornire.

## Backup

```bash
# zilnic, din cron: baza + transcrierile (fara originale si model, care sunt mari)
cd /opt/appmaxing
docker compose exec -T db pg_dump -U appmaxing appmaxing | gzip > /root/backups/db-$(date +%F).sql.gz
```

Pentru siguranta completa, copiaza si `/data/storage/originals` pe un storage extern (ex. Hetzner Storage Box, S3/R2).

## Mai departe

- **Fisiere pe S3/R2 in loc de disc**: seteaza `STORAGE_DRIVER=s3` + blocul `S3_*` din `.env.example`.
- **Worker pe alt calculator**: acelasi cod cu `pnpm worker`, legat la aceeasi baza (`DATABASE_URL`)
  si acelasi storage S3. Joburile se impart singure (`FOR UPDATE SKIP LOCKED`).
