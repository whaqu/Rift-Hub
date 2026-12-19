import test from 'node:test';
import assert from 'node:assert/strict';
import { explain, toCard, splitTags } from '../hub/models.js';

test('tags split and trim', () => {
  assert.deepEqual(splitTags(' a, b ,,c'), ['a', 'b', 'c']);
  assert.deepEqual(splitTags(''), []);
});

test('records become cards', () => {
  const url = (rec, f) => `/files/${rec.id}/${f}`;
  const zip = toCard({ id: 'g1', title: 'T', kind: 'zip', tags: 'x, y', thumbnail: 't.png', author: 'Dev', url: '' }, url);
  assert.deepEqual([zip.type, zip.dbId, zip.thumbnail, zip.author, zip.url], ['hosted', 'g1', '/files/g1/t.png', 'Dev', '']);
  const link = toCard({ id: 'g2', title: 'L', kind: 'link', url: 'https://a.b' }, url);
  assert.deepEqual([link.type, link.url, link.thumbnail], ['external', 'https://a.b', '']);
});

test('errors become short, useful messages', () => {
  const e = (status, response) => ({ status, response });
  assert.equal(explain(e(0, {})), 'Could not reach the server. Try again in a moment.');
  assert.equal(explain(e(400, { data: { username: { code: 'validation_not_unique' } } })), 'That nickname is taken.');
  assert.match(explain(e(400, { data: { password: { message: 'x' } } })), /8 characters/);
  assert.equal(explain(e(400, { message: 'Failed to authenticate.', data: {} })), 'Wrong nickname or password.');
  assert.equal(explain(e(413, {})), 'That file is too big for the server.');
  assert.match(explain(e(400, { message: 'The zip needs an index.html at its top level.', data: {} })), /index\.html/);
});
