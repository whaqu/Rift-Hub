import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync, existsSync, symlinkSync, lstatSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const lib = require('../pocketbase/pb_hooks/lib.js');

test('nicknames: letters, digits, underscore, Korean; 2 to 16; no reserved names', () => {
  for (const ok of ['ab', 'Rift_77', '가나다', 'a'.repeat(16)]) assert.ok(lib.validNickname(ok), ok);
  for (const bad of ['a', 'a'.repeat(17), 'has space', 'x-y', 'Admin', 'ROOT', '', null, 5]) assert.ok(!lib.validNickname(bad), String(bad));
});

test('links must be http(s) and short', () => {
  assert.equal(lib.safeHttpUrl(' https://a.b/c '), 'https://a.b/c');
  assert.equal(lib.safeHttpUrl('javascript:alert(1)'), '');
  assert.equal(lib.safeHttpUrl('data:text/html,x'), '');
  assert.equal(lib.safeHttpUrl('https://a.b/<x>'), '');
  assert.equal(lib.safeHttpUrl('https://a.b/' + 'x'.repeat(300)), '');
});

test('tags are trimmed, unique, limited', () => {
  assert.deepEqual(lib.cleanTags(' RPG, rpg ,, Puzzle,a,b,c,d'), ['RPG', 'Puzzle', 'a', 'b', 'c']);
  assert.deepEqual(lib.cleanTags(''), []);
});

test('request paths cannot leave the game folder', () => {
  assert.equal(lib.safeRelPath('', 'index.html'), 'index.html');
  assert.equal(lib.safeRelPath('js/main.js'), 'js/main.js');
  assert.equal(lib.safeRelPath('img/', 'index.html'), 'img/index.html');
  for (const bad of ['../x', 'a/../../x', 'a\\b', 'a\0b', '..']) assert.equal(lib.safeRelPath(bad), '', bad);
});

test('collection specs: rules only mention fields that exist', () => {
  const players = lib.playersSpec();
  const games = lib.gamesSpec('PLAYERSID');
  const names = (s) => s.fields.map((f) => f.name);
  assert.ok(names(players).includes('role') && names(players).includes('username'));
  assert.deepEqual(players.passwordAuth.identityFields, ['username']);
  assert.equal(players.createRule, '@request.body.role:isset = false');
  for (const rule of [games.listRule, games.viewRule, games.createRule, games.updateRule, games.deleteRule]) {
    for (const m of rule.matchAll(/@request\.body\.(\w+)/g)) assert.ok(names(games).includes(m[1]), m[1]);
    for (const m of rule.matchAll(/\b(owner|status)\b/g)) assert.ok(names(games).includes(m[1]));
  }
  assert.equal(games.fields.find((f) => f.name === 'owner').collectionId, 'PLAYERSID');
  assert.ok(games.createRule.includes('"developer"'));
});

test('ensureCollections creates players then games once, and tolerates a missing email field', () => {
  const store = {};
  class Collection { constructor(spec) { Object.assign(this, spec); this.id = `id_${spec.name}`; this.specFields = spec.fields; this.fields = { getByName() { throw new Error('nope'); } }; } }
  const saved = [];
  const app = {
    findCollectionByNameOrId(n) { if (!store[n]) throw new Error('missing'); return store[n]; },
    save(c) { store[c.name] = c; saved.push(c.name); },
  };
  lib.ensureCollections(app, Collection);
  assert.deepEqual(saved, ['players', 'games']);
  assert.equal(store.games.specFields.find((f) => f.name === 'owner').collectionId, 'id_players');
  lib.ensureCollections(app, Collection);
  assert.deepEqual(saved, ['players', 'games'], 'second run changes nothing');
});

/* The real unzip script, run with the real unzip */
function sh(zip, dest) {
  return execFileSync('sh', ['-c', lib.UNZIP_SCRIPT, 'sh', zip, dest]).toString().trim();
}
function makeZip(dir, name, files, extra = () => {}) {
  const src = join(dir, `src-${name}`);
  mkdirSync(src, { recursive: true });
  for (const [p, c] of Object.entries(files)) {
    mkdirSync(join(src, p, '..'), { recursive: true });
    writeFileSync(join(src, p), c);
  }
  extra(src);
  const zip = join(dir, `${name}.zip`);
  execFileSync('zip', ['-qry', zip, '.'], { cwd: src });
  return zip;
}

test('unzip script: plain zip, single top folder, missing index, symlink, garbage', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rh-'));
  const d1 = join(dir, 'out1');
  assert.equal(sh(makeZip(dir, 'plain', { 'index.html': 'hi', 'js/a.js': '1' }), d1), 'OK');
  assert.ok(existsSync(join(d1, 'index.html')) && existsSync(join(d1, 'js/a.js')));

  const d2 = join(dir, 'out2');
  assert.equal(sh(makeZip(dir, 'folder', { 'mygame/index.html': 'hi', 'mygame/x.png': '1' }), d2), 'OK');
  assert.ok(existsSync(join(d2, 'index.html')) && existsSync(join(d2, 'x.png')) && !existsSync(join(d2, 'mygame')));

  const d3 = join(dir, 'out3');
  assert.match(sh(makeZip(dir, 'noindex', { 'a.txt': 'x' }), d3), /^ERR:.*index\.html/);
  assert.ok(!existsSync(d3), 'failed unpack leaves nothing behind');

  const d4 = join(dir, 'out4');
  const withLink = makeZip(dir, 'link', { 'index.html': 'hi' }, (src) => symlinkSync('/etc/passwd', join(src, 'leak.txt')));
  assert.equal(sh(withLink, d4), 'OK');
  assert.ok(!existsSync(join(d4, 'leak.txt')) || !lstatSync(join(d4, 'leak.txt')).isSymbolicLink(), 'no symlink left');

  const bad = join(dir, 'bad.zip');
  writeFileSync(bad, 'not a zip');
  assert.match(sh(bad, join(dir, 'out5')), /^ERR:That file is not a valid zip/);
});
