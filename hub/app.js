/**
 * Rift Hub 메인 스크립트
 *  - games.json(허브 게임) + 사용자가 추가한 외부 링크(localStorage)를 합쳐서 보여줍니다.
 *  - 허브 게임(local)은 gate.js의 launchGame()으로만 실행합니다.
 *  - 외부 게임(external)은 새 탭에서 엽니다.
 */
import { launchGame } from '../shared/gate.js';
import { fetchHubGames, HUB_ADMIN_URL, rpc } from '../shared/supabase.js';
import { initInputMode } from '../shared/input.js';

initInputMode();

const USER_KEY = 'rift:user-games';
const $ = (sel) => document.querySelector(sel);

const state = { games: [], query: '', tag: '전체', featured: null };

/* ───────── 저사양 감지 ───────── */
if ((navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4) {
  document.documentElement.dataset.lite = '';
}

/* ───────── 데이터 ───────── */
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
    /* 저장 실패는 무시 (시크릿 모드 등) */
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
    // games.json 항목은 기본 local(허브 안 게임). type: "external"이면 url로 여는 외부 링크.
    return (data.games || []).map((g) => ({ ...g, type: g.type === 'external' ? 'external' : 'local' }));
  } catch {
    return [];
  }
}

async function init() {
  // 목록을 다 불러올 때까지 로딩 표시. 0개로 먼저 보이지 않게 합니다.
  const [hub, shared, featured] = await Promise.all([loadHubGames(), fetchHubGames(), rpc('hub_get_featured')]);
  state.featured = typeof featured === 'string' ? featured : null;
  // 공유 목록(Supabase)을 우선 사용하고, 불러오지 못하면 이 브라우저의 임시 목록을 씁니다.
  const external = shared
    ? shared.map((g) => ({ ...g, type: 'external', tags: g.tags || [] }))
    : loadUserGames().map((g) => ({ ...g, type: 'external', tags: g.tags || [] }));
  state.games = [...hub, ...external];
  $('#loading').hidden = true;
  $('#count-label').hidden = false;
  renderTags();
  render();
}

/* ───────── 렌더링 ───────── */
function hueFrom(text) {
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.codePointAt(0)) % 360;
  return h;
}

function visibleGames() {
  const q = state.query.trim().toLowerCase();
  const list = state.games.filter((g) => {
    const tagOk = state.tag === '전체' || (g.tags || []).includes(state.tag);
    const text = `${g.title} ${g.description || ''} ${(g.tags || []).join(' ')}`.toLowerCase();
    return tagOk && (!q || text.includes(q));
  });
  // 추천 게임은 맨 앞에 (나머지 순서는 그대로)
  return [...list.filter((g) => g.id === state.featured), ...list.filter((g) => g.id !== state.featured)];
}

function renderTags() {
  const counts = new Map();
  state.games.forEach((g) => (g.tags || []).forEach((t) => counts.set(t, (counts.get(t) || 0) + 1)));
  const names = ['전체', ...[...counts.keys()].sort((x, y) => (x === '심플' ? -1 : y === '심플' ? 1 : counts.get(y) - counts.get(x) || x.localeCompare(y, 'ko')))];
  if (!names.includes(state.tag)) state.tag = '전체';
  const box = $('#tags'), btn = $('#cat-btn');
  $('#cat-label').textContent = `카테고리: ${state.tag}`;
  btn.classList.toggle('on', state.tag !== '전체');
  const close = () => { box.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
  if (!btn.dataset.bound) {
    btn.dataset.bound = '1';
    btn.addEventListener('click', (e) => { e.stopPropagation(); const open = box.hidden; box.hidden = !open; btn.setAttribute('aria-expanded', String(open)); });
    document.addEventListener('click', (e) => { if (!box.hidden && !e.target.closest('.cat')) close(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  }
  box.replaceChildren(
    ...names.map((name) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'menuitemradio');
      b.className = 'cat-item' + (name === state.tag ? ' active' : '');
      const n = name === '전체' ? state.games.length : counts.get(name);
      b.innerHTML = '<span></span><em></em>';
      b.firstChild.textContent = name; b.lastChild.textContent = n;
      b.addEventListener('click', () => {
        state.tag = name;
        close();
        renderTags();
        render();
      });
      return b;
    }),
  );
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
      // 이미지를 불러오지 못하면 첫 글자 표시로 대체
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
  badge.textContent = game.type === 'local' ? 'RIFT' : '링크';
  thumb.appendChild(badge);
  if (isFeatured) {
    const star = document.createElement('span');
    star.className = 'badge badge-featured';
    star.textContent = '★ 추천';
    thumb.appendChild(star);
  }

  const title = document.createElement('h3');
  title.textContent = game.title;
  const desc = document.createElement('p');
  desc.textContent = game.description || '설명이 없습니다.';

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
    $('#empty-title').textContent = noGames ? '아직 등록된 게임이 없어요' : '검색 결과가 없어요';
    $('#empty-desc').textContent = noGames
      ? '곧 새로운 게임이 추가될 예정입니다.'
      : '다른 검색어나 태그를 선택해 보세요.';
  }
}

function openGame(game) {
  if (game.type === 'local') {
    // 허브를 통해서만 실행되도록 gate.js에 실행 기록을 남기고 새 창(탭)에서 엽니다.
    launchGame(game.id, game.path);
  } else {
    window.open(safeHttpUrl(game.url), '_blank', 'noopener,noreferrer');
  }
}

/* ───────── 인터랙션: 카드 기울기 + 빛 ───────── */
function attachTilt(card) {
  card.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    const r = card.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    card.style.setProperty('--mx', `${x}px`);
    card.style.setProperty('--my', `${y}px`);
    card.style.setProperty('--ry', `${((x / r.width) - 0.5) * 12}deg`);
    card.style.setProperty('--rx', `${(0.5 - y / r.height) * 12}deg`);
  });
  card.addEventListener('pointerleave', () => {
    card.style.setProperty('--rx', '0deg');
    card.style.setProperty('--ry', '0deg');
  });
}

/* ───────── 인터랙션: 마우스 글로우 ───────── */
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

/* ───────── 검색 ───────── */
$('#search').addEventListener('input', (e) => {
  state.query = e.target.value;
  render();
});

/* ───────── 링크 추가 모달 ───────── */
const modal = $('#modal');
const form = $('#add-form');
const errorBox = $('#form-error');
let lastFocus = null;

/* 어드민 창 안의 "등록한 링크 관리" 목록 (삭제는 여기서만 가능) */
function renderManageList() {
  const box = $('#manage-list');
  const mine = state.games.filter((g) => g.type === 'external');
  if (!mine.length) {
    const p = document.createElement('p');
    p.className = 'manage-empty';
    p.textContent = '등록한 링크가 없습니다.';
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
      del.textContent = '삭제';
      del.addEventListener('click', async () => {
        if (!isAdmin()) return;
        if (!confirm(`"${g.title}"을(를) 목록에서 삭제할까요?`)) return;
        try {
          await adminCall({ action: 'delete', id: g.id });
        } catch {
          alert('삭제하지 못했습니다. 비밀번호를 확인하거나 다시 시도해 주세요.');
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

/* 어드민 창 안의 "추천 게임" 지정 (허브에 1개만, 금색으로 표시되고 맨 앞에 놓임) */
function renderFeaturedControl() {
  const sel = $('#featured-select');
  const none = document.createElement('option');
  none.value = '';
  none.textContent = '— 추천 없음 —';
  sel.replaceChildren(none, ...state.games.map((g) => {
    const o = document.createElement('option');
    o.value = g.id;
    o.textContent = g.title;
    return o;
  }));
  sel.value = state.featured && state.games.some((g) => g.id === state.featured) ? state.featured : '';
  $('#featured-status').textContent = state.featured ? '' : '현재 추천 게임이 없습니다.';
}

$('#featured-save').addEventListener('click', async () => {
  if (!isAdmin()) return;
  const id = $('#featured-select').value || null;
  const status = $('#featured-status');
  status.textContent = '저장 중…';
  try {
    await adminCall({ action: 'feature', id });
  } catch {
    status.textContent = '저장하지 못했습니다. 다시 시도해 주세요.';
    return;
  }
  state.featured = id;
  render();
  status.textContent = id ? '추천 게임을 지정했어요.' : '추천을 해제했어요.';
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

/* ───────── 어드민 인증 ─────────
 * 주의: 정적 사이트라 이 확인은 브라우저 안에서만 이뤄집니다. 소스를 보는 사람이
 * 우회할 수 있으므로 "실수로 추가하는 것을 막는 잠금" 정도로만 보세요.
 * 진짜 권한 제어가 필요하면 Supabase 인증 + RLS로 옮겨야 합니다.
 */
// 비밀번호는 Supabase Edge Function(hub-admin)에서 서버가 검증합니다.
// 브라우저에는 입력한 비밀번호를 탭 메모리에만 보관합니다 (새로고침하면 다시 입력).
let adminPassword = null;

const isAdmin = () => adminPassword !== null;

/** hub-admin 함수 호출. 실패 시 Error를 던집니다. */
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
      ? '비밀번호가 올바르지 않습니다.'
      : '서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.';
    authError.hidden = false;
    authForm.elements.password.select();
    return;
  }
  authModal.hidden = true;
  document.documentElement.toggleAttribute('data-admin', true);
  openModal();
});

/* 추가 버튼은 화면에 보이지 않습니다. 아래 둘 중 하나로 열 수 있습니다.
 *  1) 화면 맨 아래 "© Rift Hub"를 2초 안에 5번 클릭
 *  2) 키보드 Ctrl + Alt + A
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
  if (!isAdmin()) return fail('어드민 인증이 필요합니다. 창을 닫고 다시 시도해 주세요.');
  if (!title) return fail('게임 이름을 입력해 주세요.');
  if (!url) return fail('http:// 또는 https:// 로 시작하는 올바른 주소를 입력해 주세요.');
  if (imageRaw && !thumbnail) return fail('이미지 주소는 http:// 또는 https:// 로 시작해야 합니다.');

  let saved;
  try {
    const data = await adminCall({
      action: 'add',
      game: { title, url, thumbnail: thumbnail || null, description, tags },
    });
    saved = data.game;
  } catch (err) {
    return fail(err.message === 'unauthorized'
      ? '비밀번호가 맞지 않습니다. 창을 닫고 다시 인증해 주세요.'
      : '저장하지 못했습니다. 잠시 후 다시 시도해 주세요.');
  }

  state.games.push({ ...saved, type: 'external', tags: saved.tags || [] });
  renderTags();
  render();
  renderManageList();
  form.reset();
  closeModal();
});

init();
