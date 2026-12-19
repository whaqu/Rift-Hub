/** Developer panel: upload a game (zip or link) and manage your own games. */
import { pb, me, isDeveloper } from './api.js';
import { explain } from './models.js';
import { $, openModal, showError, toast } from './ui.js';

let kind = 'zip';
let afterChange = () => {};

function setKind(next) {
  kind = next;
  $('#dev-kind').querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.kind === kind));
  document.querySelectorAll('#dev-form [data-kind-field]').forEach((el) => { el.hidden = el.dataset.kindField !== kind; });
}

async function renderList() {
  const box = $('#dev-list');
  const user = me();
  if (!user) return;
  let items = [];
  try {
    items = await pb.collection('games').getFullList({ filter: pb.filter('owner = {:id}', { id: user.id }), sort: '-created' });
  } catch (err) {
    box.textContent = explain(err);
    return;
  }
  box.replaceChildren();
  if (!items.length) {
    const p = document.createElement('p');
    p.className = 'manage-empty';
    p.textContent = 'Nothing uploaded yet.';
    box.append(p);
    return;
  }
  for (const rec of items) {
    const row = document.createElement('div');
    row.className = 'manage-row';
    const name = document.createElement('span');
    name.textContent = `${rec.title}  ·  ${rec.kind === 'zip' ? 'hosted' : 'link'}  ·  ${rec.status}`;
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'btn danger';
    del.textContent = 'Delete';
    del.addEventListener('click', async () => {
      if (del.dataset.armed !== '1') {
        del.dataset.armed = '1';
        del.textContent = 'Sure?';
        setTimeout(() => { del.dataset.armed = ''; del.textContent = 'Delete'; }, 3000);
        return;
      }
      del.disabled = true;
      try {
        await pb.collection('games').delete(rec.id);
        toast('Deleted');
        await renderList();
        afterChange();
      } catch (err) {
        del.disabled = false;
        toast(explain(err));
      }
    });
    row.append(name, del);
    box.append(row);
  }
}

async function publish(form) {
  showError(form, '');
  const go = form.querySelector('button[type=submit]');
  const data = new FormData();
  data.set('title', form.title.value.trim());
  data.set('description', form.description.value.trim());
  data.set('tags', form.tags.value);
  data.set('kind', kind);
  if (kind === 'zip') {
    const file = form.bundle.files[0];
    if (!file) return showError(form, 'Choose a .zip file.');
    if (!/\.zip$/i.test(file.name)) return showError(form, 'The game must be a .zip file.');
    if (file.size > 30 * 1024 * 1024) return showError(form, 'The zip is over 30 MB.');
    data.set('bundle', file);
  } else {
    data.set('url', form.url.value.trim());
  }
  const thumb = form.thumbnail.files[0];
  if (thumb) data.set('thumbnail', thumb);

  go.disabled = true;
  go.textContent = 'Uploading...';
  let created = null;
  try {
    created = await pb.collection('games').create(data);
    await pb.send(`/api/hub/games/${created.id}/publish`, { method: 'POST' });
    form.reset();
    toast('Published');
    await renderList();
    afterChange();
  } catch (err) {
    // an upload that could not be published should not stay behind as a pending draft
    if (created) { try { await pb.collection('games').delete(created.id); } catch { /* ignore */ } }
    showError(form, explain(err));
  } finally {
    go.disabled = false;
    go.textContent = 'Publish';
  }
}

export function initDeveloper(onChange) {
  afterChange = onChange;
  $('#dev-kind').querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => setKind(t.dataset.kind)));
  $('#dev-form').addEventListener('submit', (e) => { e.preventDefault(); publish(e.target); });
  setKind('zip');
}

export function openDeveloper() {
  if (!isDeveloper()) return toast('Developer access is granted by the site owner.');
  openModal('dev-modal');
  renderList();
}
