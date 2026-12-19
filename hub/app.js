/**
 * Rift Hub 2.0 main script
 *  - Merges games.json (curated links) with the games developers published on this server.
 *  - Hosted games open in a sandboxed player, links open in a new tab.
 *  - Cards react to the pointer: the whole grid leans toward the cursor and each card gets a spotlight.
 */
import { initInputMode } from '../shared/input.js';
import { loadLiveGames, refreshSession } from './api.js';
import { initAccount } from './account.js';
import { initDeveloper, openDeveloper } from './dev.js';
import { openPlayer } from './play.js';

initInputMode();

const $ = (sel) => document.querySelector(sel);

const state = { games: [], query: '', tag: 'All', featured: null };

/* ───────── Low-power detection ───────── */
if ((navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4) {
  document.documentElement.dataset.lite = '';
}

/* ───────── Data ───────── */
function safeHttpUrl(value) {
  try {
    const u = new URL(String(value).trim());
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch {
    return null;
  }
}

async function loadHubGames() {
  try {
    const res = await fetch('games.json', { cache: 'no-cache' });
    if (!res.ok) return [];
    const data = await res.json();
    return (data.games || []).map((g) => ({ ...g, type: 'external' }));
  } catch {
    return [];
  }
}

async function loadGames() {
  const [curated, published] = await Promise.all([loadHubGames(), loadLiveGames()]);
  state.games = [...curated, ...published];
  renderTags();
  render();
}

async function init() {
  initAccount({ openDeveloper });
  initDeveloper(loadGames);
  refreshSession();
  // Show the loader until every list is in, so the page never flashes "0 games".
  await loadGames();
  $('#loading').hidden = true;
  $('#count-label').hidden = false;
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
  badge.textContent = game.type === 'hosted' ? 'Hosted' : 'Link';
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
  if (game.author) {
    const by = document.createElement('small');
    by.className = 'by';
    by.textContent = `by ${game.author}`;
    card.appendChild(by);
  }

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
  $('#count-label').textContent = list.length === 1 ? 'game' : 'games';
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
  if (game.type === 'hosted') {
    openPlayer(game);
    return;
  }
  const url = safeHttpUrl(game.url);
  if (url) window.open(url, '_blank', 'noopener,noreferrer');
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

init();
