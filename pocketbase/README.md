# Rift Hub 2.0 server notes

The hub runs on PocketBase (f1ex web app). This folder is not served to visitors.

- `pb_hooks/hub.pb.js` creates the `players` and `games` collections on first start and adds the routes.
- `pb_hooks/lib.js` holds the plain-JS helpers (tested in `tests/`).
- `smoke.py` checks a running server: `python3 smoke.py http://127.0.0.1:8080`.

## Accounts

Players sign up with a nickname and a password (no email, so no password reset).
Everyone starts as `player`. To make someone a developer, open the PocketBase dashboard
(`/_/`), go to the `players` collection and set the user's `role` to `developer`.

## Games

Developers upload an HTML5 `.zip` (needs `index.html` at the top) or add an external link.
Zips are unpacked into `pb_data/games/<id>` and served from `/api/play/<id>/` with a
`Content-Security-Policy: sandbox` header, so games cannot read the hub login.

## Deploy

Push to branch `rift-hub-2`, run the python app on f1ex (it downloads the branch, replaces
`site/`, copies `pb_hooks/`, then runs `smoke.py`), and stop the python app afterwards.
