# AppMaxing online, gratuit: Vercel + Supabase + worker pe Mac

```
 browser / telefon ──► Vercel (site Next.js, gratuit)
                          │  login cu parola, API, MCP pentru Claude
                          ▼
                    Supabase (gratuit)
                    ├─ Postgres: produse, videouri, edituri, coada de joburi, postari
                    └─ Storage (bucket "appmaxing"): originale, proxy, thumbnail-uri, randari
                          ▲
                          │  ia joburile din coada, descarca/urca fisierele
                    Mac-ul tau: pnpm worker (ffmpeg + Whisper + scheduler + publicare Meta)
```

De ce asa: ffmpeg, Whisper si randarile nu pot rula pe Vercel (functii scurte, fara GPU, fara
binare mari). Worker-ul ramane pe Mac (M2 Pro e mai rapid decat orice server gratuit) si lucreaza
cu aceeasi baza si acelasi storage ca site-ul. Daca Mac-ul e oprit, site-ul merge, iar joburile
asteapta in coada; in sidebar apare "Worker oprit".

Alternativa pentru alt fel de site sau server: [DEPLOY-VPS.md](DEPLOY-VPS.md) (Docker, platit).

## Ce primesti gratuit si limitele

| Serviciu | Plan gratuit | Ce inseamna pentru AppMaxing |
| --- | --- | --- |
| Supabase Postgres | 500 MB | ajunge pentru zeci de mii de videouri/postari (doar metadate) |
| Supabase Storage | 1 GB total, max 50 MB pe fisier | ~100-200 clipuri short-form; vezi mai jos cum economisesti |
| Supabase | proiectul se pune pe pauza dupa 7 zile fara activitate | worker-ul il tine activ; daca Mac-ul sta oprit o saptamana, dai "Restore" din dashboard |
| Vercel Hobby | functii pana la 300 s, 100 GB transfer | suficient; Hobby e gandit pentru uz personal, necomercial |

Spatiu: setarile implicite pastreaza tot. Ca sa ramai sub 1 GB:
- `RENDER_RETENTION_DAYS=14` in `.env.local` pe Mac: MP4-urile finale se sterg din cloud dupa 14 zile
  (dupa ce s-au postat). Editul ramane si le poti randa din nou oricand.
- Cand nu mai ajunge: **Cloudflare R2** are 10 GB gratuit si acelasi cod (doar alte `S3_*`).

## Pasii tai (o singura data, ~20 minute)

### 1. Supabase

1. Cont pe https://supabase.com, apoi **New project**: nume `appmaxing`, regiune **West EU (Ireland)** (alta regiune: schimba `regions` din `vercel.json`),
   o parola de baza de date (salveaz-o).
2. **Connect** (sus): copiaza
   - *Transaction pooler* (port **6543**) → `DATABASE_URL`
   - *Session pooler* (port **5432**) → `DIRECT_DATABASE_URL`

   Inlocuieste `[YOUR-PASSWORD]` cu parola de la pasul 1.
3. **Storage** → **New bucket**: nume `appmaxing`, **Private** (nu public), limita de fisier 50 MB.
4. **Storage** → **Settings** → **S3 Connection**: activeaza, copiaza *Endpoint* si *Region*,
   apoi **New access key** → `S3_ACCESS_KEY_ID` si `S3_SECRET_ACCESS_KEY`.

Tabelele le creeaza aplicatia singura (migrari la build si la pornirea worker-ului). Toate au
Row Level Security pornit fara reguli, deci API-ul public Supabase nu vede nimic; aplicatia
intra direct prin Postgres.

### 2. Vercel

1. Cont pe https://vercel.com cu GitHub, **Add New → Project**, alege repo-ul `appmaxing`.
2. **Environment Variables**: copiaza din [`.env.vercel.example`](../.env.vercel.example) si completeaza:
   - `DATABASE_URL`, `DIRECT_DATABASE_URL`, `S3_*` de la Supabase
   - `APP_PASSWORD`: codul de setup pentru primul cont (admin). Dupa deploy intri pe `/signup`, iti faci contul cu email + parola si pui `APP_PASSWORD` la "Setup code". Ceilalti isi fac singuri cont pe `/signup` si vad doar datele lor. Optional: `ADMIN_EMAILS`, `SIGNUPS_DISABLED=1`, `ADMIN_VAULT_PASSWORD` (parola pentru paginile ascunse, vizibile doar adminului)
   - `APPMAXING_SECRET` si `MCP_TOKEN`: cate un sir din `openssl rand -hex 32`
   - `APP_URL`: adresa site-ului, ex. `https://appmaxing.vercel.app` (o afli dupa primul deploy, apoi Redeploy)
   - cheile Meta, daca ai facut deja aplicatia Meta
3. **Deploy**. `vercel.json` seteaza build-ul (`pnpm vercel-build` = migrari + `next build`) si regiunea
   `dub1` (Dublin, langa Supabase din eu-west-1).
4. In aplicatia Meta, adauga `https://<site>/api/meta/callback` la *Valid OAuth Redirect URIs*.

### 3. Mac-ul (worker-ul)

```bash
bash scripts/setup-mac.sh     # o data: ffmpeg, Whisper, Postgres local, dependinte
```

In `.env.local` comenteaza blocul local si pune valorile de cloud (aceleasi ca pe Vercel):

```bash
DATABASE_URL=...6543...          # transaction pooler
DIRECT_DATABASE_URL=...5432...   # session pooler (pentru migrari)
STORAGE_DRIVER=s3
S3_ENDPOINT=... S3_REGION=... S3_BUCKET=appmaxing S3_ACCESS_KEY_ID=... S3_SECRET_ACCESS_KEY=...
APPMAXING_SECRET=...             # IDENTIC cu cel de pe Vercel (cripteaza token-urile Meta)
APP_URL=https://<site>
PUBLISHER_MODE=mock              # live cand vrei sa publice pe bune
```

Apoi doar worker-ul (site-ul e pe Vercel):

```bash
pnpm worker
```

Worker-ul aplica migrarile, trimite un semnal de viata la 30 s, ruleaza scheduler-ul la 15 s,
publica pe Meta, si tine o copie locala a fisierelor in `storage/` (stearsa automat dupa
`CACHE_RETENTION_DAYS`, implicit 7 zile).

Pornire automata la login (optional): **System Settings → General → Login Items** cu un script
`cd ~/appmaxing && pnpm worker`, sau `pm2 start "pnpm worker" --name appmaxing && pm2 save`.

### 4. Datele vechi de pe Mac

Daca ai lucrat deja local cu versiunea pe SQLite (`data/appmaxing.db`):

```bash
pnpm db:import-sqlite -- --upload-files
```

Copiaza produsele, videourile, transcrierile, editurile, randarile, template-urile, logo-urile si Paginile in Supabase si urca
fisierele in bucket. Poti rula de mai multe ori: ce exista deja nu se dubleaza.

### 5. Claude (MCP)

```bash
claude mcp add --transport http appmaxing https://<site>/api/mcp \
  --header "Authorization: Bearer <MCP_TOKEN>"
```

### 6. Alerte pe Telegram (optional)

Pune in Vercel `TELEGRAM_BOT_TOKEN` (de la @BotFather) si `TELEGRAM_CHAT_ID`, apoi Redeploy. La build, site-ul isi
programeaza singur in Supabase (extensiile `pg_cron` + `pg_net`) un apel la 10 minute catre `/api/cron/alerts`, deci
alertele merg si cu Mac-ul inchis. Primesti mesaj cand un reel trece de 5.000 de views (si cele postate manual), cand o
postare esueaza sau nu iese fiindca worker-ul e oprit si cand un magazin (linkul de produs al workspace-ului) sau
checkout-ul lui nu mai merge. Pragul si workspace-urile ignorate se schimba cu unealta MCP `alerts`.

## Cum functioneaza upload-ul

Vercel accepta maxim 4.5 MB intr-o cerere, asa ca browserul urca videoul **direct in Supabase
Storage** printr-un link semnat (valabil cateva minute), apoi anunta site-ul. Duplicatele se
recunosc dupa amprenta SHA-256 calculata in browser, inainte de upload. Fisierele se vad tot
prin linkuri semnate; bucket-ul ramane privat.

## Probleme frecvente

- **"Worker oprit" in sidebar**: porneste `pnpm worker` pe Mac. Joburile asteapta in coada.
- **Build-ul pe Vercel pica la migrari**: verifica `DIRECT_DATABASE_URL` (portul 5432, parola corecta).
- **"prepared statement already exists"**: `DATABASE_URL` trebuie sa fie pe portul 6543; aplicatia
  dezactiveaza deja prepared statements.
- **Upload refuzat peste 50 MB**: limita planului gratuit Supabase. Exporta clipul mai mic sau treci pe R2.
- **Site-ul nu raspunde dupa o pauza lunga**: proiectul Supabase s-a pus pe pauza; **Restore project**.
- **Token-urile Meta nu merg pe worker**: `APPMAXING_SECRET` difera intre Vercel si Mac.

## Lucru doar local (fara cloud)

Nu schimba nimic in `.env.local` (Postgres local + folderul `storage/`) si ruleaza `pnpm dev`.
