import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const hooksDir = join(dirname(fileURLToPath(import.meta.url)), '../pocketbase/pb_hooks');

class HttpError extends Error { constructor(m) { super(m); this.name = this.constructor.name; } }
class BadRequestError extends HttpError {}
class ForbiddenError extends HttpError {}
class NotFoundError extends HttpError {}

/** Loads hub.pb.js with a fake of the PocketBase JS environment and records what it registers. */
function load(extra = {}) {
  const reg = { routes: {}, create: {}, deleted: {} };
  const env = {
    __hooks: hooksDir,
    require,
    console: { log() {} },
    Collection: class { constructor(s) { Object.assign(this, s); this.id = 'cid'; this.fields = { getByName() { return {}; } }; } },
    BadRequestError, ForbiddenError, NotFoundError,
    toString: (b) => String(b),
    $security: { randomStringWithAlphabet: () => 'abc123abc123' },
    $apis: { requireAuth: (c) => ({ requireAuth: c }) },
    $os: { cmd: () => ({ output: () => 'OK' }), dirFS: (d) => ({ dir: d }), removeAll() {} },
    onServe: (fn) => { reg.serve = fn; },
    onRecordCreateRequest: (fn, col) => { reg.create[col] = fn; },
    onRecordAfterDeleteSuccess: (fn, col) => { reg.deleted[col] = fn; },
    routerAdd: (m, p, fn, mw) => { reg.routes[`${m} ${p}`] = { fn, mw }; },
    ...extra,
  };
  const src = readFileSync(join(hooksDir, 'hub.pb.js'), 'utf8');
  new Function(...Object.keys(env), src)(...Object.values(env));
  return { reg, env };
}

function record(fields = {}, id = 'g1') {
  const data = { ...fields };
  return {
    id,
    getString: (k) => String(data[k] ?? ''),
    set: (k, v) => { data[k] = v; },
    baseFilesPath: () => 'col/' + id,
    data,
  };
}

test('server start creates the collections, then continues', () => {
  const { reg } = load();
  const saved = [];
  const store = {};
  let next = false;
  const app = {
    findCollectionByNameOrId(n) { if (!store[n]) throw new Error('none'); return store[n]; },
    save: (c) => { store[c.name] = c; saved.push(c.name); },
  };
  reg.serve({ app, next: () => { next = true; return 'n'; } });
  assert.deepEqual(saved, ['players', 'games']);
  assert.ok(next);
});

test('a setup failure does not stop the server from starting', () => {
  const { reg } = load();
  let next = false;
  reg.serve({ app: { findCollectionByNameOrId() { throw new Error('x'); }, save() { throw new Error('boom'); } }, next: () => { next = true; } });
  assert.ok(next);
});

test('sign up: bad nickname rejected, role forced, email filled in', () => {
  const { reg } = load();
  const bad = record({ username: 'a' });
  assert.throws(() => reg.create.players({ record: bad, next: () => 1 }), BadRequestError);
  const rec = record({ username: 'Nice_One', role: 'developer' });
  let ran = false;
  reg.create.players({ record: rec, next: () => { ran = true; } });
  assert.ok(ran);
  assert.equal(rec.data.role, 'player');
  assert.match(rec.data.email, /^p[a-z0-9]+@players\.invalid$/);
});

test('upload: needs sign in, a valid link or one zip; forces owner and pending', () => {
  const { reg } = load();
  const auth = { id: 'u1', getString: () => 'Dev' };
  const mk = (fields, files = 0, a = auth) => ({ record: record(fields), auth: a, findUploadedFiles: () => new Array(files), next: () => 'ok' });
  assert.throws(() => reg.create.games(mk({ kind: 'link', url: 'https://a.b' }, 0, null)), ForbiddenError);
  assert.throws(() => reg.create.games(mk({ kind: 'link', url: 'javascript:alert(1)' })), BadRequestError);
  assert.throws(() => reg.create.games(mk({ kind: 'zip' }, 0)), BadRequestError);
  assert.throws(() => reg.create.games(mk({ kind: 'other' })), BadRequestError);

  const e = mk({ kind: 'zip', url: 'https://evil', tags: 'a, a, B', status: 'live', owner: 'someone' }, 1);
  reg.create.games(e);
  assert.deepEqual([e.record.data.owner, e.record.data.author, e.record.data.status, e.record.data.url, e.record.data.tags],
    ['u1', 'Dev', 'pending', '', 'a, B']);
  const e2 = mk({ kind: 'link', url: ' https://a.b/x ' });
  reg.create.games(e2);
  assert.equal(e2.record.data.url, 'https://a.b/x');
});

test('publish: owner only, shows the unpack error, goes live', () => {
  const calls = [];
  let out = 'OK';
  const { reg } = load({ $os: { cmd: (...a) => { calls.push(a); return { output: () => out }; }, dirFS() {}, removeAll() {} } });
  const route = reg.routes['POST /api/hub/games/{id}/publish'];
  assert.deepEqual(route.mw, { requireAuth: 'players' });
  const rec = record({ owner: 'u1', kind: 'zip', bundle: 'file.zip' });
  const saved = [];
  const mk = (uid) => ({
    auth: { id: uid },
    request: { pathValue: () => 'g1' },
    app: { dataDir: () => '/d', findRecordById: () => rec, save: (r) => saved.push(r.data.status) },
    json: (c, b) => ({ c, b }),
  });
  assert.throws(() => route.fn(mk('u2')), ForbiddenError);
  out = 'ERR:The zip needs an index.html at its top level.';
  assert.throws(() => route.fn(mk('u1')), /needs an index\.html/);
  assert.deepEqual(saved, []);
  out = 'OK';
  assert.deepEqual(route.fn(mk('u1')), { c: 200, b: { id: 'g1', status: 'live' } });
  assert.deepEqual(saved, ['live']);
  const last = calls.at(-1);
  assert.deepEqual(last.slice(0, 2), ['sh', '-c']);
  assert.deepEqual(last.slice(3), ['sh', '/d/storage/col/g1/file.zip', '/d/games/g1']);

  const link = record({ owner: 'u1', kind: 'link', url: 'https://a.b' });
  const e = mk('u1'); e.app.findRecordById = () => link;
  assert.equal(route.fn(e).c, 200);
  assert.equal(calls.length, 2, 'no unzip for link games');
});

test('play route: only live zip games, sandbox header, no path tricks', () => {
  const { reg } = load();
  const route = reg.routes['GET /api/play/{id}/{path...}'];
  const headers = {};
  let served = null;
  const mk = (rec, path) => ({
    request: { pathValue: (k) => (k === 'id' ? 'g1' : path) },
    app: { dataDir: () => '/d', findRecordById: () => { if (!rec) throw new Error('x'); return rec; } },
    response: { header: () => ({ set: (k, v) => { headers[k] = v; } }) },
    fileFS: (fs, p) => { served = [fs, p]; return 'served'; },
  });
  const live = record({ status: 'live', kind: 'zip', entry: 'index.html' });
  assert.equal(route.fn(mk(live, '')), 'served');
  assert.deepEqual(served, [{ dir: '/d/games/g1' }, 'index.html']);
  assert.match(headers['Content-Security-Policy'], /^sandbox allow-scripts/);
  assert.ok(!headers['Content-Security-Policy'].includes('allow-same-origin'));
  assert.equal(headers['X-Content-Type-Options'], 'nosniff');
  route.fn(mk(live, 'js/game.js'));
  assert.equal(served[1], 'js/game.js');
  assert.throws(() => route.fn(mk(live, '../secret')), NotFoundError);
  assert.throws(() => route.fn(mk(null, '')), NotFoundError);
  assert.throws(() => route.fn(mk(record({ status: 'pending', kind: 'zip' }), '')), NotFoundError);
  assert.throws(() => route.fn(mk(record({ status: 'live', kind: 'link' }), '')), NotFoundError);
});

test('deleting a game removes its folder', () => {
  const removed = [];
  const { reg } = load({ $os: { removeAll: (p) => removed.push(p), cmd() {}, dirFS() {} } });
  reg.deleted.games({ app: { dataDir: () => '/d' }, record: { id: 'g9' }, next: () => 1 });
  assert.deepEqual(removed, ['/d/games/g9']);
});
