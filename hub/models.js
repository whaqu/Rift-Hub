/** Pure helpers (no network, no DOM) shared by the hub modules. */

export function splitTags(text) {
  return String(text || '').split(',').map((t) => t.trim()).filter(Boolean).slice(0, 5);
}

/** Turns a games record from the API into the card model the grid draws. */
export function toCard(rec, fileUrl) {
  return {
    id: `db-${rec.id}`,
    dbId: rec.id,
    title: rec.title,
    description: rec.description || '',
    tags: splitTags(rec.tags),
    thumbnail: rec.thumbnail ? fileUrl(rec, rec.thumbnail) : '',
    type: rec.kind === 'zip' ? 'hosted' : 'external',
    url: rec.kind === 'link' ? rec.url : '',
    author: rec.author || '',
  };
}

/** A short message a person can act on, from a PocketBase error. */
export function explain(err) {
  if (!err) return 'Something went wrong.';
  const status = err.status;
  const body = err.response || {};
  if (status === 0) return 'Could not reach the server. Try again in a moment.';
  const data = body.data || {};
  const field = Object.keys(data)[0];
  if (field) {
    const f = data[field] || {};
    if (field === 'username' && f.code === 'validation_not_unique') return 'That nickname is taken.';
    if (field === 'username') return 'Use 2 to 16 letters, numbers or underscores for your nickname.';
    if (field === 'password') return 'Use a password with at least 8 characters.';
    if (f.message) return `${field}: ${f.message}`;
  }
  if (status === 400 && /authenticate/i.test(body.message || '')) return 'Wrong nickname or password.';
  if (status === 403) return body.message && body.message.length < 120 ? body.message : 'You are not allowed to do that.';
  if (status === 413) return 'That file is too big for the server.';
  return body.message || 'Something went wrong.';
}
