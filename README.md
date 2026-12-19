# AppMaxing · Faza 1: biblioteca + editor video

Aplicatie locala (Mac) pentru videouri short-form: importi clipuri, le legi de produse,
pui hook-uri, subtitrari automate (Whisper) si logo, apoi generezi cate o varianta
unica 1080x1920 pentru fiecare Pagina.

## Instalare pe Mac (o singura data)

Ai nevoie de [Homebrew](https://brew.sh). Apoi, din folderul proiectului:

```bash
bash scripts/setup-mac.sh
```

Scriptul instaleaza `ffmpeg`, `whisper-cpp`, Node 22 si pnpm (doar ce lipseste),
descarca modelul Whisper **large-v3-turbo** (~1.6 GB) in `models/`, creeaza `.env.local`
si instaleaza dependintele.

## Pornire

```bash
pnpm dev
```

Deschide http://localhost:3000. Comanda porneste doua procese: interfata (Next.js) si
**worker-ul** care ruleaza ffmpeg si Whisper. Daca worker-ul nu ruleaza, importurile si
randarile raman "in coada".

Pentru folosire zilnica, mai rapid: `pnpm build` o data, apoi `pnpm start`.

## Cum se foloseste

1. **Pagini**: adauga Paginile tale (poti lipi o lista de nume). Fiecare Pagina poate avea
   un pool de hook-uri si un template implicit.
2. **Produse**: adauga produsele din magazin.
3. **Biblioteca**: trage clipurile. La import se calculeaza amprenta (duplicatele sunt
   oprite), se face thumbnail, proxy 540p pentru preview si se porneste transcrierea.
4. **Pagina video**: verifici transcriptul. Click pe cuvant = sari in video, dublu click =
   corectezi. Corecturile se folosesc la randare.
5. **Edit nou**: alegi template-ul, scrii hook-ul (si variante, una pe linie), ajustezi
   subtitrarile, logo-ul, crop-ul si trim-ul. Totul se salveaza automat.
6. **Randeaza master** = un fisier fara variatie. **Genereaza pentru N Pagini** = cate un
   fisier per Pagina activa, fiecare cu zoom, viteza, culoare, trim, hook si culoare de
   highlight putin diferite. Din selectorul de preview vezi varianta oricarei Pagini
   inainte sa randezi.
7. **Randari**: urmaresti coada, descarci MP4-urile (sunt si in `storage/renders/`).

## Variante unice per Pagina

Parametrii se genereaza determinist din `videoId + pageId + seed-ul Paginii`, deci acelasi
buton apasat de doua ori da aceleasi variante. Butonul de reincarcare de langa o Pagina
schimba seed-ul (variante noi pentru acea Pagina). Intervalele se seteaza in tab-ul
**Variante** din template sau edit. Metadatele originale se sterg la fiecare randare.

## Produse

Sectiunea **Produse** grupeaza produsele pe categorii, cu status (activ, in test, castigator,
pauza, arhivat), pret, taguri si **unghiuri de vanzare**. Unghiurile devin hook-urile implicite
cand creezi un edit pentru un video al produsului (primul = hook, restul = variante per Pagina).
In **Biblioteca** poti vedea videourile grupate pe produse (butonul *Pe produse*) si poti selecta
mai multe clipuri ca sa le muti la un produs, sa le pui taguri sau sa le stergi.

## Server MCP (Claude)

Claude poate importa videouri (ex. linkuri din Higgsfield), pune hook-uri si subtitrari, genera
variante si programa postari. Instalare in Claude Code:

```bash
claude mcp add appmaxing --scope user -- "$(pwd)/scripts/mcp-stdio.sh"
```

Detalii si lista de tool-uri: [docs/MCP.md](docs/MCP.md) si pagina **Server MCP** din aplicatie.

## Structura

```
src/app/(dashboard)/   ecranele: Acasa, Biblioteca, Produse, Editor, Template-uri, Pagini, Randari, Composer, Calendar, Postari, Server MCP
src/app/api/           API REST (folosit de interfata) + /api/mcp (MCP prin HTTP)
src/server/services/   logica: videos, transcripts, edits, templates, pages, renders, assets
src/server/media/      ffprobe, ffmpeg, whisper, generare .ass, filter_complex (graph.ts)
src/server/jobs/       coada in SQLite + handler-ele ingest / transcribe / render / publish
src/server/scheduler/  bucla care trimite postarile la publicare
src/server/publish/    interfata de publicare + mock (Meta se adauga aici)
src/lib/               cod comun client + server: schema template (Zod), variante, crop, subtitrari
src/server/mcp/        serverul MCP (tool-urile pentru Claude)
worker/                procesul care ruleaza joburile
mcp/                   pornirea serverului MCP pe stdio (scripts/mcp-stdio.sh)
public/fonts/          fonturile folosite si in preview, si in randare (licenta OFL)
data/  storage/  models/   create la rulare, nu intra in git
```

## Configurare (`.env.local`)

| Variabila | Implicit | Rol |
| --- | --- | --- |
| `VIDEO_ENCODER` | `libx264` | `h264_videotoolbox` foloseste encoderul hardware Apple, de cateva ori mai rapid |
| `WORKER_CONCURRENCY` | `2` | joburi simultane (transcrierea merge mereu una cate una) |
| `WHISPER_MODEL` | `models/ggml-large-v3-turbo.bin` | alt model ggml, daca vrei |
| `WHISPER_LANGUAGE` | `en` | limba videourilor |
| `WHISPER_THREADS` | `8` | fire pentru Whisper |
| `APPMAXING_DB`, `APPMAXING_STORAGE` | `data/appmaxing.db`, `storage` | unde stau datele |
| `APPMAXING_PASSWORD` | gol | parola pentru interfata (obligatorie pe server) |
| `MCP_TOKEN` | gol | activeaza MCP prin HTTP la `/api/mcp` |
| `APPMAXING_PUBLIC_URL` | `http://localhost:3000` | adresa folosita in linkurile din raspunsurile MCP |

## Composer, calendar si scheduler

Dupa ce ai un edit, apesi **Programeaza** in editor (sau mergi in **Composer**):

1. alegi videoul (editul) si Paginile;
2. scrii caption-ul cu spintax: `{This gadget|This tiny tool} {is insane|went viral}`, plus
   `{{page}}` pentru numele Paginii. Fiecare Pagina primeste alta combinatie si alta ordine /
   alt subset de hashtag-uri (cele din postare + cele ale Paginii);
3. alegi **Esalonat automat** (de la o ora), **Ore manuale** sau **Draft**. In dreapta vezi
   exact ce va pleca, unde si cand; ce vezi in previzualizare e ce se salveaza.

Randarile lipsa (sau mai vechi decat ultima modificare a editului) se pun automat in coada;
postarea asteapta randarea ei.

**Reguli anti-spam** (planificatorul din `src/lib/schedule.ts`):

- per Pagina: maxim N postari pe zi, pauza minima intre postari, ore active, in fusul orar
  al publicului (se seteaza in **Pagini**);
- aceeasi postare pleaca pe Pagini in ordine aleatoare, la intervale aleatoare intre
  esalonarea min si max (implicit 12-40 min);
- pauza globala intre oricare doua publicari (implicit 6 min) si o singura publicare odata;
- orele nu sunt niciodata rotunde (minute si secunde aleatoare);
- daca aplicatia a fost oprita si s-au ratat programari (peste 30 min), nu le publica pe toate
  deodata: le reesaloneaza de acum, respectand regulile;
- erorile temporare se reincearca automat (5, 15, 45, 120 min).

**Calendar**: saptamana / luna, filtru pe Pagina, drag & drop in alta zi, click pentru detalii
(muta, urmatorul loc liber, publica acum, anuleaza, reincearca, caption per Pagina).
**Postari**: coada completa si regulile globale.

**Publicarea** trece prin interfata din `src/server/publish/types.ts`. Implicit
`PUBLISHER_MODE=mock`: nimic nu iese din aplicatie, fiecare "publicare" se scrie in
`storage/mock-published.jsonl`. Modulul Meta se inregistreaza in `src/server/publish/index.ts`
si se activeaza cu `PUBLISHER_MODE=live`. Scheduler-ul ruleaza in worker (`pnpm dev` /
`pnpm start`); `POST /api/scheduler/tick` ruleaza un pas manual.

API folosit de interfata si de serverul MCP: `src/server/services/posts.ts`
(`createPost`, `previewPost`, `suggestSlots`, `listPosts`, `getPost`, `updatePost`,
`schedulePost`, `cancelPost`, `rescheduleTarget`, `cancelTarget`, `retryTarget`,
`publishTargetNow`).

## Teste

```bash
pnpm test        # unitare + pipeline complet cu ffmpeg real (randeaza clipuri de test)
pnpm typecheck
pnpm lint
```

## Probleme frecvente

- **"Modelul Whisper lipseste"**: ruleaza din nou `bash scripts/setup-mac.sh`.
- **Randarile stau "In coada"**: worker-ul nu ruleaza. Porneste cu `pnpm dev` (nu `pnpm dev:web`).
- **Fontul arata altfel in fisierul final**: verifica sa folosesti unul din fonturile din
  `public/fonts`; numele trebuie sa fie identic in preview si in ffmpeg.
- **Reset complet**: opreste aplicatia si sterge `data/` si `storage/`.

## Mutarea pe server

Exista `Dockerfile` + `docker-compose.yml` (web, worker, HTTPS automat cu Caddy). Pasii, backup,
mutarea datelor de pe Mac si conectarea lui Claude la server: [docs/DEPLOY.md](docs/DEPLOY.md).
