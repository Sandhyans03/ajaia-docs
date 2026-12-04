# Ajaia Docs

A lightweight collaborative document editor: rich-text editing, autosave, file import and per-user sharing.

**Live URL:** _add after deploying_

## Demo accounts

Password for all: `demo1234`

| Email | Name |
|---|---|
| alice@example.com | Alice (owns the seeded welcome document) |
| bob@example.com | Bob (welcome document is shared with him) |
| carol@example.com | Carol (no access, useful for checking permissions) |

The free hosting tier sleeps when idle, so the first request can take about a minute.

## Run locally

Requires Node 20.19+ (developed on Node 22).

```bash
npm ci
npm run build
npm start          # http://localhost:3001
npm test
```

Data is stored in `data/app.db`, created and seeded on first start. Delete it to reset.

For hot reload, run `npm run dev:server` and `npm run dev:client` in two terminals and open the Vite URL.

## Features

- Create, rename, edit, delete and reopen documents
- Bold, italic, underline, headings 1-3, bulleted and numbered lists, undo/redo
- Autosave with visible save status; Ctrl/Cmd+S saves immediately
- Import `.txt`, `.md` or `.docx` (max 2 MB, UTF-8 for text) as a new document
- Share by email as **editor** or **viewer**; change or revoke access
- Separate "My documents" and "Shared with me" lists
- Stale saves are rejected, and the user can keep their version as a copy

### Import limitations

Only content the editor supports is kept. Images are dropped, tables lose their structure, and heading levels 4-6 become level 3.

## Reviewing the sharing flow

1. Sign in as Alice, create a document, click **Share**, add `bob@example.com`.
2. In a private window, sign in as Bob. The document is under "Shared with me".
3. As Alice, change Bob to "Can view". Bob reloads and the editor is read-only.
4. To see conflict handling, give Bob edit access, open the document in both windows, edit in one, then in the other.

## Deploy (Render + Turso, both have free plans)

1. At turso.tech, create a database. Copy its URL (`libsql://...`) and create an auth token.
2. Push this folder to a GitHub repository.
3. At render.com choose **New > Blueprint**, select the repository (`render.yaml` is included).
4. Enter `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` when prompted.

Render's free disk is wiped on restart, which is why the hosted app uses Turso. The server refuses to start in production without it.

## Layout

```
server/   Express API, access control, sanitising, import
client/   React + TipTap
tests/    API tests
```
