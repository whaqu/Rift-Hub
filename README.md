# Rift Hub 2.0

A black and white hub for browser games. Static site (`index.html`, `hub/`, `shared/`) plus
a PocketBase backend (`pocketbase/`) for accounts and developer uploads.

```
index.html          hub page
hub/                UI (app.js grid, account.js, dev.js, play.js, api.js, models.js, ui.js, style.css)
games.json          curated games (links)
shared/             PocketBase client, input mode, dev tools guard
pocketbase/         server hooks, smoke test, notes
tests/              node --test tests/*.test.mjs
test/               Interaction Playground
```

See `pocketbase/README.md` for accounts, developer access and deploy.
