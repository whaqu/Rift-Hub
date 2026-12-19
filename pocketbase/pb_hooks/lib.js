'use strict';
/**
 * Rift Hub 2.0 server helpers (CommonJS, loaded by hub.pb.js with require()).
 * Everything here is plain JS so it can be unit tested in Node without PocketBase.
 */

const NAME_PATTERN = '^[A-Za-z0-9_\u3131-\u318E\uAC00-\uD7A3]{2,16}$';
const NAME_RE = new RegExp(NAME_PATTERN);
const RESERVED = ['admin', 'administrator', 'root', 'system', 'rift', 'riftonline', 'riftadmin',
  'moderator', 'mod', 'staff', 'owner', 'support', 'null', 'undefined'];

const MAX_ZIP_BYTES = 30 * 1024 * 1024;        // upload limit
const MAX_UNZIPPED_BYTES = 120 * 1024 * 1024;  // checked before extracting
const MAX_FILES = 3000;

// Served with every hosted game file. "sandbox" without allow-same-origin gives the game an
// opaque origin, so it cannot read the hub's localStorage (the login token) or call the API as you.
const PLAY_CSP = 'sandbox allow-scripts allow-popups allow-pointer-lock allow-forms allow-modals';

function validNickname(s) {
  return typeof s === 'string' && NAME_RE.test(s) && RESERVED.indexOf(s.toLowerCase()) === -1;
}

function safeHttpUrl(s) {
  if (typeof s !== 'string') return '';
  const v = s.trim();
  return v.length <= 300 && /^https?:\/\/[^\s<>"']+$/i.test(v) ? v : '';
}

function cleanTags(raw) {
  const seen = {};
  const out = [];
  String(raw || '').split(',').forEach(function (t) {
    const v = t.trim().slice(0, 20);
    const k = v.toLowerCase();
    if (v && !seen[k] && out.length < 5) { seen[k] = true; out.push(v); }
  });
  return out;
}

/** Turns the request path into a safe relative file path, or '' when it is not allowed. */
function safeRelPath(raw, entry) {
  let p = String(raw || '');
  if (p.indexOf('\0') !== -1 || p.indexOf('\\') !== -1) return '';
  if (p === '' || p.charAt(p.length - 1) === '/') p += (entry || 'index.html');
  const parts = p.split('/').filter(function (x) { return x !== '' && x !== '.'; });
  if (!parts.length || parts.indexOf('..') !== -1) return '';
  return parts.join('/');
}

function syntheticEmail(suffix) {
  return 'p' + suffix + '@players.invalid';
}

/**
 * sh script: $1 = zip file, $2 = destination dir. Prints "OK" or "ERR:<reason>" and always exits 0
 * so the caller can show the reason. Symlinks are deleted, and a single top-level folder is flattened.
 */
const UNZIP_SCRIPT = [
  'fail() { echo "ERR:$1"; exit 0; }',
  'src="$1"; dest="$2"',
  'info=$(unzip -Zt -- "$src" 2>/dev/null) || fail "That file is not a valid zip."',
  'files=$(echo "$info" | awk \'{print $1}\'); bytes=$(echo "$info" | awk \'{print $3}\')',
  '[ "$files" -le ' + MAX_FILES + ' ] 2>/dev/null || fail "The zip has too many files."',
  '[ "$bytes" -le ' + MAX_UNZIPPED_BYTES + ' ] 2>/dev/null || fail "The zip is too large once unpacked."',
  'rm -rf -- "$dest"; mkdir -p -- "$dest"',
  'unzip -qq -o -- "$src" -x "__MACOSX/*" -d "$dest" >/dev/null 2>&1 || { rm -rf -- "$dest"; fail "Could not unpack the zip."; }',
  'find "$dest" -type l -exec rm -f -- {} +',
  'if [ ! -f "$dest/index.html" ]; then',
  '  n=$(find "$dest" -mindepth 1 -maxdepth 1 | wc -l)',
  '  d=$(find "$dest" -mindepth 1 -maxdepth 1 -type d | head -n 1)',
  '  if [ "$n" -eq 1 ] && [ -n "$d" ] && [ -f "$d/index.html" ]; then',
  '    find "$d" -mindepth 1 -maxdepth 1 -exec mv -- {} "$dest"/ \\;',
  '    rmdir -- "$d"',
  '  fi',
  'fi',
  '[ -f "$dest/index.html" ] || { rm -rf -- "$dest"; fail "The zip needs an index.html at its top level."; }',
  'echo OK',
].join('\n');

/* ───────── collection definitions ───────── */

function playersSpec() {
  return {
    type: 'auth',
    name: 'players',
    listRule: 'id = @request.auth.id',
    viewRule: 'id = @request.auth.id',
    createRule: '@request.body.role:isset = false',
    updateRule: 'id = @request.auth.id && @request.body.role:isset = false',
    deleteRule: 'id = @request.auth.id',
    passwordAuth: { enabled: true, identityFields: ['username'] },
    fields: [
      { name: 'username', type: 'text', required: true, min: 2, max: 16, pattern: NAME_PATTERN },
      { name: 'role', type: 'select', maxSelect: 1, values: ['player', 'developer'] },
    ],
    indexes: ['CREATE UNIQUE INDEX `idx_players_username` ON `players` (`username` COLLATE NOCASE)'],
  };
}

function gamesSpec(playersId) {
  const own = 'owner = @request.auth.id';
  return {
    type: 'base',
    name: 'games',
    listRule: 'status = "live" || ' + own,
    viewRule: 'status = "live" || ' + own,
    createRule: '@request.auth.id != "" && @request.auth.role = "developer"',
    updateRule: own + ' && @request.body.owner:isset = false && @request.body.author:isset = false' +
      ' && @request.body.status:isset = false && @request.body.entry:isset = false' +
      ' && @request.body.kind:isset = false && @request.body.bundle:isset = false',
    deleteRule: own,
    fields: [
      { name: 'title', type: 'text', required: true, min: 1, max: 40 },
      { name: 'description', type: 'text', max: 280 },
      { name: 'tags', type: 'text', max: 120 },
      { name: 'kind', type: 'select', required: true, maxSelect: 1, values: ['zip', 'link'] },
      { name: 'url', type: 'text', max: 300 },
      { name: 'bundle', type: 'file', maxSelect: 1, maxSize: MAX_ZIP_BYTES },
      { name: 'thumbnail', type: 'file', maxSelect: 1, maxSize: 2 * 1024 * 1024,
        mimeTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] },
      { name: 'owner', type: 'relation', required: true, maxSelect: 1, cascadeDelete: true, collectionId: playersId },
      { name: 'author', type: 'text', max: 16 },
      { name: 'status', type: 'select', required: true, maxSelect: 1, values: ['pending', 'live'] },
      { name: 'entry', type: 'text', max: 200 },
      { name: 'created', type: 'autodate', onCreate: true },
    ],
    indexes: ['CREATE INDEX `idx_games_status` ON `games` (`status`)'],
  };
}

/** Creates the collections on first start. Safe to run on every start. */
function ensureCollections(app, Collection) {
  let players = null;
  try { players = app.findCollectionByNameOrId('players'); } catch (e) { players = null; }
  if (!players) {
    players = new Collection(playersSpec());
    // Email is optional: players sign up with a nickname only.
    try { players.fields.getByName('email').required = false; } catch (e) { /* synthetic email covers it */ }
    app.save(players);
    players = app.findCollectionByNameOrId('players');
  }
  let games = null;
  try { games = app.findCollectionByNameOrId('games'); } catch (e) { games = null; }
  if (!games) app.save(new Collection(gamesSpec(players.id)));
}

module.exports = {
  NAME_PATTERN, MAX_ZIP_BYTES, MAX_UNZIPPED_BYTES, MAX_FILES, PLAY_CSP, UNZIP_SCRIPT,
  validNickname, safeHttpUrl, cleanTags, safeRelPath, syntheticEmail,
  playersSpec, gamesSpec, ensureCollections,
};
