# AppMaxing · Faza 1: biblioteca, editor video, conectare Meta

Aplicatie locala (Mac) pentru videouri short-form: importi clipuri, le legi de produse,
pui hook-uri, subtitrari automate (Whisper) si logo, apoi generezi cate o varianta
unica 1080x1920 pentru fiecare Pagina.

## Instalare pe Mac (o singura data)

Ai nevoie de [Homebrew](https://brew.sh). Apoi, din folderul proiectului:

```bash
bash scripts/setup-mac.sh
```

Scriptul instaleaza `ffmpeg`, `whisper-cpp`, Node 22 si pnpm (doar ce lipseste),
descarca modelul Whisper **large-v3-turbo** (~1.6 GB) in `models/`, porneste Postgres local
(baza `appmaxing`), creeaza `.env.local`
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
src/server/meta/       Meta: OAuth, conturi, token-uri criptate, Reels FB + IG, publisher
src/server/publish/    contractul comun pentru publisher-i (folosit de scheduler)
src/server/media/      ffprobe, ffmpeg, whisper, generare .ass, filter_complex (graph.ts)
src/server/jobs/       coada in Postgres + handler-ele ingest / transcribe / render / publish
src/server/scheduler/  bucla care trimite postarile la publicare
src/lib/               cod comun client + server: schema template (Zod), variante, crop, subtitrari
src/server/mcp/        serverul MCP (tool-urile pentru Claude)
worker/                procesul care ruleaza joburile
mcp/                   pornirea serverului MCP pe stdio (scripts/mcp-stdio.sh)
public/fonts/          fonturile folosite si in preview, si in randare (licenta OFL)
storage/  models/   create la rulare, nu intra in git
```

## Configurare (`.env.local`)

| Variabila | Implicit | Rol |
| --- | --- | --- |
| `VIDEO_ENCODER` | `libx264` | `h264_videotoolbox` foloseste encoderul hardware Apple, de cateva ori mai rapid |
| `WORKER_CONCURRENCY` | `2` | joburi simultane (transcrierea merge mereu una cate una) |
| `WHISPER_MODEL` | `models/ggml-large-v3-turbo.bin` | alt model ggml, daca vrei |
| `WHISPER_LANGUAGE` | `en` | limba videourilor |
| `WHISPER_THREADS` | `8` | fire pentru Whisper |
| `DATABASE_URL` | `postgres://localhost:5432/appmaxing` | baza Postgres (local sau Supabase) |
| `STORAGE_DRIVER`, `APPMAXING_STORAGE` | `local`, `storage` | unde stau fisierele (`s3` = Supabase Storage / R2) |
| `APPMAXING_PASSWORD` | gol | parola pentru interfata (obligatorie pe server) |
| `MCP_TOKEN` | gol | activeaza MCP prin HTTP la `/api/mcp` |
| `APP_URL` | `http://localhost:3000` | adresa aplicatiei; din ea se face redirect-ul OAuth Meta si linkurile din raspunsurile MCP |
| `META_APP_ID`, `META_APP_SECRET` | gol | cheile app-ului Meta (vezi mai sus) |
| `META_LOGIN_CONFIG_ID` | gol | optional, Configuration ID din Facebook Login for Business |
| `META_IG_LOGIN_CONFIG_ID` | gol | Configuration ID pentru login direct cu Instagram (Unified Login); pentru aplicatia AppMaxing e deja in cod |
| `META_GRAPH_VERSION` | `v26.0` | versiunea Graph API |
| `APPMAXING_SECRET` | generat de setup | cheia de criptare a token-urilor Meta; nu o schimba dupa conectare |

## Conectare Facebook Pages + Instagram (Meta)

AppMaxing publica Reels direct pe Paginile tale Facebook si pe conturile Instagram Business/Creator
legate de ele, prin API-ul oficial Meta (Graph API v26). Videoul se urca din fisierul local, deci nu ai
nevoie de server public ca sa publici.

### Ce faci tu, o singura data (~10 minute)

1. **Instagram pe cont profesional.** Fiecare cont IG pe care vrei sa postezi trebuie sa fie Business
   sau Creator si legat de o Pagina Facebook (in aplicatia Instagram: Setari > Tip cont; apoi in Pagina
   FB: Setari > Conturi legate > Instagram).
2. **Creeaza app-ul Meta.** Intra pe [developers.facebook.com/apps](https://developers.facebook.com/apps) >
   **Create app** > tip **Business**, legat de Business Portfolio-ul tau.
3. **Use cases.** Adauga **Manage everything on your Page** si **Manage messaging & content on Instagram**
   (varianta "API setup with Facebook login"). La fiecare, apasa **Customize** si adauga permisiunile:
   `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`,
   `business_management`, `instagram_basic`, `instagram_content_publish`, `instagram_manage_comments`.
4. **Facebook Login for Business > Settings.** La **Valid OAuth Redirect URIs** pune exact:
   `http://localhost:3000/api/meta/callback` (pe server: `https://domeniul-tau/api/meta/callback`).
   Pagina Conectari Meta din aplicatie iti arata adresa exacta, cu buton de copiere.
5. **Cheile.** App settings > Basic: copiaza **App ID** si **App secret** in `.env.local`:
   ```
   META_APP_ID=...
   META_APP_SECRET=...
   ```
   `APPMAXING_SECRET` (cheia de criptare a token-urilor) o genereaza `scripts/setup-mac.sh`. Daca ai
   rulat scriptul inainte de acest pas, ruleaza-l din nou: nu strica nimic, doar adauga ce lipseste.
   Reporneste `pnpm dev`.
6. **Familia ca testeri.** App roles > Roles > **Add People** > rol **Tester**, pentru fiecare membru.
   Ei accepta invitatia din contul lor (developers.facebook.com/requests). Cat timp app-ul e in modul
   **Development**, doar tu si testerii va puteti conecta, si nu ai nevoie de App Review.

### Instagram fara Pagina Facebook

Un cont Instagram Business sau Creator se poate conecta singur: **Connect account > Instagram > Instagram login**.
Foloseste "Instagram API with Unified Login" (vechiul Instagram Login nu mai e disponibil aplicatiilor noi). O data per cont:

1. In aplicatia Meta: App roles > Roles > Add People > **Instagram Tester** > username-ul contului.
2. Din contul Instagram (pe web): Settings > Website permissions > Apps and websites > **Tester invites** > Accept.
3. In AppMaxing: **Continue with Instagram**. Token-ul nu expira.

Aplicatia Meta trebuie sa fie **Published**: ce se posteaza cat e in Development se vede doar de cei cu rol.

### Conectarea

1. In aplicatie: **Conectari Meta** > (optional) eticheta, ex. `Eu` > **Conecteaza cu Facebook**.
2. Pe ecranul Facebook alegi **toate** Paginile si conturile Instagram si lasi bifate toate permisiunile.
3. Te intorci in AppMaxing: Paginile FB si conturile IG legate apar automat si in sectiunea **Pagini**.
   Daca adaugasesi deja o Pagina manual cu acelasi nume, e legata de cea reala (isi pastreaza hook-urile
   si seed-ul de variante).
4. Pentru familie: membrul se logheaza **din browserul lui sau dupa ce tu iesi din Facebook**, cu eticheta
   ex. `Mama (tester)`. Paginile lui apar separat; le poti dezactiva din tabel cand nu le folosesti.

Token-ul contului e valabil ~60 de zile, dar token-urile Paginilor obtinute din el **nu expira**: publicarea
merge in continuare. Se invalideaza doar daca schimbi parola Facebook, scoti app-ul din setari sau pierzi
rolul pe Pagina. Atunci Pagina apare cu **Token expirat** si apesi **Reconecteaza**.

### Publicare

- **Publicare de test** (pagina Conectari Meta): alegi o randare gata si o Pagina, si o trimiti acum. Pe
  Facebook poti bifa **Doar ciorna**: Reelul ajunge in Meta Business Suite > Continut > Ciorne, nu apare
  public. Instagram nu are ciorne prin API, publica direct.
- **Programarea esalonata** pe toate Paginile vine din Composer / Calendar, care folosesc acelasi
  publisher (`src/server/meta/publisher.ts`).

Limite Meta de stiut: maximum **30 Reels prin API pe Pagina FB in 24h** si cota Instagram (de regula 100
postari prin API in 24h, verificata automat inainte de fiecare postare). Reels: 9:16, 3-90 secunde,
H.264 + AAC 48 kHz, exact ce produce editorul.

### Cand iesi din modul Development

Pentru Pagini ale altor oameni (nu ale tale sau ale testerilor) ai nevoie de **Business Verification** si
**App Review** pentru permisiunile de mai sus, apoi treci app-ul pe **Live**. Pentru Paginile tale si ale
familiei nu e necesar.

### Probleme frecvente Meta

- **"URL blocked" / "redirect_uri" la login**: adresa din pasul 4 nu e identica cu `APP_URL/api/meta/callback`.
- **Lipseste o Pagina**: la login nu ai bifat-o. Apasa **Reconecteaza** si alege toate Paginile.
- **IG nu apare**: contul nu e Business/Creator sau nu e legat de Pagina FB.
- **"Permisiuni lipsa"** pe cardul contului: reconecteaza si nu debifa nimic pe ecranul Facebook.
- **Fara drept de postare**: rolul tau pe Pagina nu permite crearea de continut (trebuie acces complet
  sau partial cu "Content").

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

**Publicarea** trece prin interfata din `src/server/publish/types.ts`. Implicit modul e
**test (mock)**: nimic nu iese din aplicatie, fiecare "publicare" se scrie in
`storage/mock-published.jsonl`. Din **Postari > Reguli** treci pe **Live**: postarile pleaca
prin Meta (Reels pe Facebook / Instagram) pe Paginile conectate in **Conectari Meta**; o Pagina
neconectata primeste eroare clara, fara reincercari. Erorile ambigue de la Meta (nu se stie daca
postarea a plecat) nu se reincearca automat, ca sa nu apara dubluri. Fara alegere in interfata
se foloseste `PUBLISHER_MODE` din `.env.local`. Scheduler-ul ruleaza in worker (`pnpm dev` /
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
- **Reset complet**: opreste aplicatia, `dropdb appmaxing && createdb appmaxing` si sterge `storage/`.

## Online (gratuit) sau pe server

- **Gratuit**: site pe Vercel, baza + fisiere pe Supabase, Mac-ul ruleaza doar worker-ul
  (`pnpm worker`). Pasii: [docs/DEPLOY.md](docs/DEPLOY.md).
- **VPS propriu**: `Dockerfile` + `docker-compose.yml` (Postgres, web, worker, HTTPS cu Caddy):
  [docs/DEPLOY-VPS.md](docs/DEPLOY-VPS.md).
