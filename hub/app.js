/**
 * Rift Hub main script (black and white remake)
 *  - Merges games.json (hub games) with the shared link list from the server.
 *  - Hub games (local) open through launchGame() in gate.js, external games in a new tab.
 *  - Cards react to the pointer: the whole grid leans toward the cursor and each card gets a spotlight.
 */
import { launchGame } from '../shared/gate.js';
import { fetchHubGames, HUB_ADMIN_URL, rpc } from '../shared/supabase.js';
import { initInputMode } from '../shared/input.js';

initInputMode();

const USER_KEY = 'rift:user-games';
const $ = (sel) => document.querySelector(sel);

const state = { games: [], query: '', tag: 'All', featured: null };

/* ───────── Low-power detection ───────── */
if ((navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4) {
  document.documentElement.dataset.lite = '';
}

/* ───────── Data ───────── */
function loadUserGames() {
  try {
    const list = JSON.parse(localStorage.getItem(USER_KEY) || '[]');
    return Array.isArray(list) ? list.filter(isValidUserGame) : [];
  } catch {
    return [];
  }
}

function saveUserGames(list) {
  try {
    localStorage.setItem(USER_KEY, JSON.stringify(list));
  } catch {
    /* ignore storage failures (private mode etc.) */
  }
}

function safeHttpUrl(value) {
  try {
    const u = new URL(String(value).trim());
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch {
    return null;
  }
}

function isValidUserGame(g) {
  return g && typeof g.id === 'string' && typeof g.title === 'string' && safeHttpUrl(g.url);
}

async function loadHubGames() {
  try {
    const res = await fetch('games.json', { cache: 'no-cache' });
    if (!res.ok) return [];
    const data = await res.json();
    // games.json entries are local hub games by default. type "external" opens a url.
    return (data.games || []).map((g) => ({ ...g, type: g.type === 'external' ? 'external' : 'local' }));
  } catch {
    return [];
  }
}

async function init() {
  // Show the loader until every list is in, so the page never flashes "0 games".
  const [hub, shared, featured] = await Promise.all([loadHubGames(), fetchHubGames(), rpc('hub_get_featured')]);
  state.featured = typeof featured === 'string' ? featured : null;
  // Prefer the shared server list; fall back to this browser's own list if it cannot be loaded.
  const external = shared
    ? shared.map((g) => ({ ...g, type: 'external', tags: g.tags || [] }))
    : loadUserGames().map((g) => ({ ...g, type: 'external', tags: g.tags || [] }));
  state.games = [...hub, ...external];
  $('#loading').hidden = true;
  $('#count-label').hidden = false;
  renderTags();
  render();
}

/* ───────── Rendering ───────── */
function hueFrom(text) {
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.codePointAt(0)) % 360;
  return h;
}

function visibleGames() {
  const q = state.query.trim().toLowerCase();
  const list = state.games.filter((g) => {
    const tagOk = state.tag === 'All' || (g.tags || []).includes(state.tag);
    const text = `${g.title} ${g.description || ''} ${(g.tags || []).join(' ')}`.toLowerCase();
    return tagOk && (!q || text.includes(q));
  });
  // The featured game goes first, the rest keep their order
  return [...list.filter((g) => g.id === state.featured), ...list.filter((g) => g.id !== state.featured)];
}

function renderTags() {
  const counts = new Map();
  state.games.forEach((g) => (g.tags || []).forEach((t) => counts.set(t, (counts.get(t) || 0) + 1)));
  const names = ['All', ...[...counts.keys()].sort((x, y) => counts.get(y) - counts.get(x) || x.localeCompare(y))];
  if (!names.includes(state.tag)) state.tag = 'All';
  const box = $('#tags');
  const bg = box.querySelector('.pill-bg');
  const buttons = names.map((name) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pill';
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-selected', String(name === state.tag));
    b.textContent = name;
    b.addEventListener('click', () => {
      state.tag = name;
      buttons.forEach((x) => x.setAttribute('aria-selected', String(x === b)));
      movePill(b);
      render();
    });
    return b;
  });
  box.replaceChildren(bg, ...buttons);
  const active = buttons[names.indexOf(state.tag)];
  // place the sliding pill without animating the first time, then let it spring
  bg.style.transition = 'none';
  movePill(active);
  requestAnimationFrame(() => requestAnimationFrame(() => { bg.style.transition = ''; }));
}

function movePill(btn) {
  const bg = $('#tags .pill-bg');
  if (!btn || !bg) return;
  bg.style.width = `${btn.offsetWidth}px`;
  bg.style.transform = `translateX(${btn.offsetLeft}px)`;
  btn.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
}

function createCard(game, index) {
  const card = document.createElement('div');
  const isFeatured = game.id === state.featured;
  card.className = isFeatured ? 'card featured' : 'card';
  card.tabIndex = 0;
  card.setAttribute('role', 'link');
  card.style.setProperty('--i', Math.min(index, 12));

  const thumb = document.createElement('div');
  thumb.className = 'thumb';
  thumb.style.setProperty('--h', hueFrom(game.title));
  if (game.thumbnail && safeHttpUrl(new URL(game.thumbnail, location.href).href)) {
    const img = document.createElement('img');
    img.src = game.thumbnail;
    img.alt = '';
    img.loading = 'lazy';
    img.referrerPolicy = 'no-referrer';
    img.addEventListener('error', () => {
      // if the image fails, show the first letter instead
      const letter = document.createElement('span');
      letter.className = 'letter';
      letter.textContent = [...game.title][0]?.toUpperCase() || '?';
      img.replaceWith(letter);
    });
    thumb.appendChild(img);
  } else {
    const letter = document.createElement('span');
    letter.className = 'letter';
    letter.textContent = [...game.title][0]?.toUpperCase() || '?';
    thumb.appendChild(letter);
  }
  const badge = document.createElement('span');
  badge.className = 'badge';
  badge.textContent = game.type === 'local' ? 'Rift' : 'Link';
  thumb.appendChild(badge);
  if (isFeatured) {
    const star = document.createElement('span');
    star.className = 'badge badge-featured';
    star.textContent = 'Featured';
    thumb.appendChild(star);
  }

  const title = document.createElement('h3');
  title.textContent = game.title;
  const desc = document.createElement('p');
  desc.textContent = game.description || 'No description yet.';

  card.append(thumb, title, desc);

  if (game.tags?.length) {
    const tags = document.createElement('div');
    tags.className = 'card-tags';
    game.tags.forEach((t) => {
      const s = document.createElement('span');
      s.textContent = t;
      tags.appendChild(s);
    });
    card.appendChild(tags);
  }

  const open = () => openGame(game);
  card.addEventListener('click', open);
  card.addEventListener('keydown', (e) => {
    if (e.target === card && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      open();
    }
  });
  attachTilt(card);
  return card;
}

function render() {
  const list = visibleGames();
  $('#count').textContent = list.length;
  const grid = $('#grid');
  grid.replaceChildren(...list.map(createCard));

  const empty = $('#empty');
  empty.hidden = list.length > 0;
  if (!empty.hidden) {
    const noGames = state.games.length === 0;
    $('#empty-title').textContent = noGames ? 'No games yet' : 'Nothing found';
    $('#empty-desc').textContent = noGames
      ? 'New games are on the way.'
      : 'Try another search or category.';
  }
}

function openGame(game) {
  if (game.type === 'local') {
    // leaves a launch record in gate.js and opens a new tab
    launchGame(game.id, game.path);
  } else {
    window.open(safeHttpUrl(game.url), '_blank', 'noopener,noreferrer');
  }
}

/* ───────── Interaction: spotlight + tilt on the hovered card ───────── */
function attachTilt(card) {
  card.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    const r = card.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    card.style.setProperty('--mx', `${x}px`);
    card.style.setProperty('--my', `${y}px`);
    card.style.setProperty('--ry', `${((x / r.width) - 0.5) * 10}deg`);
    card.style.setProperty('--rx', `${(0.5 - y / r.height) * 10}deg`);
  });
  card.addEventListener('pointerleave', () => {
    card.style.setProperty('--rx', '0deg');
    card.style.setProperty('--ry', '0deg');
  });
}

/* ───────── Interaction: magnet. Nearby cards lean toward the cursor ───────── */
(() => {
  const grid = $('#grid');
  const REACH = 560;      // px: how far the pull reaches
  const PULL = 14;        // px: strongest shift toward the cursor
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let raf = 0, px = 0, py = 0, active = false;
  const frame = () => {
    raf = 0;
    for (const card of grid.children) {
      if (!active || card.matches(':hover')) { card.style.setProperty('--tx', '0px'); card.style.setProperty('--ty', '0px'); continue; }
      const r = card.getBoundingClientRect();
      const dx = px - (r.left + r.width / 2);
      const dy = py - (r.top + r.height / 2);
      const d = Math.hypot(dx, dy) || 1;
      const k = Math.max(0, 1 - d / REACH) ** 2 * PULL;
      card.style.setProperty('--tx', `${(dx / d) * k}px`);
      card.style.setProperty('--ty', `${(dy / d) * k}px`);
    }
  };
  const schedule = () => { if (!raf) raf = requestAnimationFrame(frame); };
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' || reduced.matches) return;
    px = e.clientX; py = e.clientY; active = true; schedule();
  }, { passive: true });
  document.addEventListener('pointerleave', () => { active = false; schedule(); });
  window.addEventListener('blur', () => { active = false; schedule(); });
})();

/* ───────── Interaction: cursor position for the dot grid ───────── */
(() => {
  const root = document.documentElement;
  let raf = 0;
  window.addEventListener('pointermove', (e) => {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      root.style.setProperty('--cx', `${e.clientX}px`);
      root.style.setProperty('--cy', `${e.clientY}px`);
      raf = 0;
    });
  });
})();

/* ───────── Search ───────── */
$('#search').addEventListener('input', (e) => {
  state.query = e.target.value;
  render();
});

/* ───────── Add-link modal ───────── */
const modal = $('#modal');
const form = $('#add-form');
const errorBox = $('#form-error');
let lastFocus = null;

/* "Added links" list inside the admin window (the only place to delete) */
function renderManageList() {
  const box = $('#manage-list');
  const mine = state.games.filter((g) => g.type === 'external');
  if (!mine.length) {
    const p = document.createElement('p');
    p.className = 'manage-empty';
    p.textContent = 'No links added yet.';
    box.replaceChildren(p);
    return;
  }
  box.replaceChildren(
    ...mine.map((g) => {
      const row = document.createElement('div');
      row.className = 'manage-row';
      const name = document.createElement('span');
      name.textContent = g.title;
      name.title = g.url;
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'btn btn-danger';
      del.textContent = 'Delete';
      del.addEventListener('click', async () => {
        if (!isAdmin()) return;
        if (!confirm(`Remove "${g.title}" from the list?`)) return;
        try {
          await adminCall({ action: 'delete', id: g.id });
        } catch {
          alert('Could not delete. Check the password or try again.');
          return;
        }
        state.games = state.games.filter((x) => x.id !== g.id);
        renderTags();
        render();
        renderManageList();
      });
      row.append(name, del);
      return row;
    }),
  );
}

/* "Featured game" picker (only one; shown as the white card and placed first) */
function renderFeaturedControl() {
  const sel = $('#featured-select');
  const none = document.createElement('option');
  none.value = '';
  none.textContent = 'None';
  sel.replaceChildren(none, ...state.games.map((g) => {
    const o = document.createElement('option');
    o.value = g.id;
    o.textContent = g.title;
    return o;
  }));
  sel.value = state.featured && state.games.some((g) => g.id === state.featured) ? state.featured : '';
  $('#featured-status').textContent = state.featured ? '' : 'No featured game right now.';
}

$('#featured-save').addEventListener('click', async () => {
  if (!isAdmin()) return;
  const id = $('#featured-select').value || null;
  const status = $('#featured-status');
  status.textContent = 'Saving...';
  try {
    await adminCall({ action: 'feature', id });
  } catch {
    status.textContent = 'Could not save. Try again.';
    return;
  }
  state.featured = id;
  render();
  status.textContent = id ? 'Featured game set.' : 'Featured game cleared.';
});

function openModal() {
  lastFocus = document.activeElement;
  errorBox.hidden = true;
  form.reset();
  renderFeaturedControl();
  renderManageList();
  modal.hidden = false;
  form.elements.title.focus();
}

function closeModal() {
  modal.hidden = true;
  lastFocus?.focus?.();
}

/* ───────── Admin sign-in ───────── */
// The server verifies the password. The browser keeps it in tab memory only (reload asks again).
let adminPassword = null;

const isAdmin = () => adminPassword !== null;

/** Calls the admin endpoint. Throws on failure. */
async function adminCall(payload) {
  const res = await fetch(HUB_ADMIN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: adminPassword, ...payload }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(res.status === 401 ? 'unauthorized' : data.error || `server ${res.status}`);
  return data;
}

function syncAdminUi() {
  document.documentElement.toggleAttribute('data-admin', isAdmin());
}

const authModal = $('#auth-modal');
const authForm = $('#auth-form');
const authError = $('#auth-error');

function openAuth() {
  lastFocus = document.activeElement;
  authError.hidden = true;
  authForm.reset();
  authModal.hidden = false;
  authForm.elements.password.focus();
}

function closeAuth() {
  authModal.hidden = true;
  lastFocus?.focus?.();
}

authModal.querySelectorAll('[data-close-auth]').forEach((el) => el.addEventListener('click', closeAuth));

authForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const candidate = authForm.elements.password.value;
  authError.hidden = true;
  try {
    adminPassword = candidate;
    await adminCall({ action: 'verify' });
  } catch (err) {
    adminPassword = null;
    authError.textContent = err.message === 'unauthorized'
      ? 'Wrong password.'
      : 'Could not reach the server. Try again in a moment.';
    authError.hidden = false;
    authForm.elements.password.select();
    return;
  }
  authModal.hidden = true;
  document.documentElement.toggleAttribute('data-admin', true);
  openModal();
});

/* The admin entry is hidden. Open it with either:
 *  1) click the footer "Rift Hub" five times within 2 seconds
 *  2) press Ctrl + Alt + A
 */
const openAdmin = () => (isAdmin() ? openModal() : openAuth());

(() => {
  let clicks = 0;
  let timer = 0;
  $('#secret-trigger').addEventListener('click', () => {
    clicks += 1;
    clearTimeout(timer);
    timer = setTimeout(() => (clicks = 0), 2000);
    if (clicks >= 5) {
      clicks = 0;
      openAdmin();
    }
  });
})();

window.addEventListener('keydown', (e) => {
  if (e.ctrlKey && e.altKey && e.key.toLowerCase() === 'a') {
    e.preventDefault();
    openAdmin();
  }
});
modal.querySelectorAll('[data-close]').forEach((el) => el.addEventListener('click', closeModal));
window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (!modal.hidden) closeModal();
  else if (!authModal.hidden) closeAuth();
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const title = form.elements.title.value.trim();
  const url = safeHttpUrl(form.elements.url.value);
  const imageRaw = form.elements.image.value.trim();
  const thumbnail = imageRaw ? safeHttpUrl(imageRaw) : '';
  const description = form.elements.description.value.trim();
  const tags = form.elements.tags.value
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 5);

  const fail = (msg) => {
    errorBox.textContent = msg;
    errorBox.hidden = false;
  };
  if (!isAdmin()) return fail('Admin sign-in needed. Close this window and try again.');
  if (!title) return fail('Enter a title.');
  if (!url) return fail('Enter a valid address starting with http:// or https://.');
  if (imageRaw && !thumbnail) return fail('The image address must start with http:// or https://.');

  let saved;
  try {
    const data = await adminCall({
      action: 'add',
      game: { title, url, thumbnail: thumbnail || null, description, tags },
    });
    saved = data.game;
  } catch (err) {
    return fail(err.message === 'unauthorized'
      ? 'Wrong password. Close this window and sign in again.'
      : 'Could not save. Try again in a moment.');
  }

  state.games.push({ ...saved, type: 'external', tags: saved.tags || [] });
  renderTags();
  render();
  renderManageList();
  form.reset();
  closeModal();
});

init();
