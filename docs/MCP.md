# Serverul MCP AppMaxing

Serverul MCP ii da lui Claude acces la biblioteca, editor, randari si programari. Refoloseste
exact serviciile din `src/server/services`, deci Claude face aceleasi lucruri ca interfata.

## Pornire

| Unde | Cum |
| --- | --- |
| Claude Code pe Mac | `claude mcp add appmaxing --scope user -- /cale/catre/appmaxing/scripts/mcp-stdio.sh` |
| Claude Desktop | in `claude_desktop_config.json`: `{"mcpServers":{"appmaxing":{"command":"/cale/catre/appmaxing/scripts/mcp-stdio.sh"}}}` |
| De la distanta (server) | `claude mcp add --transport http appmaxing https://<domeniu>/api/mcp --header "Authorization: Bearer <MCP_TOKEN>"` |

Pagina **Server MCP** din aplicatie afiseaza comenzile cu caile tale reale.
Worker-ul trebuie sa ruleze (`pnpm dev` / `pnpm start` / Docker) ca joburile sa avanseze.
Pentru depanare: `pnpm mcp:inspect` deschide MCP Inspector.

## Tool-uri

| Grup | Tool-uri |
| --- | --- |
| Produse | `list_products`, `get_product`, `find_or_create_product`, `update_product` |
| Biblioteca | `list_videos`, `get_video`, `import_video`, `update_videos` |
| Subtitrari | `get_transcript`, `transcribe_video`, `correct_transcript` |
| Stil | `list_templates`, `list_pages`, `resync_pages`, `list_logos` |
| Edit | `create_edit`, `update_edit`, `get_edit`, `preview_variants` |
| Randare | `render`, `list_renders`, `retry_render`, `job_status`, `wait_for` |
| Programare | `suggest_slots`, `preview_post`, `schedule_post`, `list_posts`, `get_post`, `cancel_post`, `reschedule_target` |
| Flux complet | `produce_video` |

## Exemplu de cerere catre Claude

> Am generat 3 videouri in Higgsfield pentru "Mini Projector" (linkurile de mai jos).
> Importa-le, pune hook-uri in engleza de max 7 cuvinte, cu subtitrari, si programeaza-le pe toate
> Paginile incepand de maine dimineata, cu caption-uri diferite.

Claude va folosi `find_or_create_product`, `produce_video` (sau `import_video` + `wait_for` +
`create_edit`), `preview_variants`, `preview_post` si `schedule_post`.

## Note

- `import_video` cu `path` (fisier local) merge doar prin stdio, pe Mac. Prin HTTP se foloseste `url`.
- Videourile duplicate (acelasi fisier) sunt recunoscute dupa amprenta SHA-256.
- Fara `hooks`, editul foloseste unghiurile de vanzare ale produsului: primul e hook-ul, restul
  devin variante distribuite pe Pagini.
- Erorile se intorc ca text lizibil (`isError`), nu opresc conversatia.
