/**
 * Rift Hub 메인 스크립트
 *  - games.json(허브 게임) + 사용자가 추가한 외부 링크(localStorage)를 합쳐서 보여줍니다.
 *  - 허브 게임(local)은 gate.js의 launchGame()으로만 실행합니다.
 *  - 외부 게임(external)은 새 탭에서 엽니다.
 */
import { launchGame } from '../shared/gate.js';

const USER_KEY = 'rift:user-games';
const $ = (sel) => document.querySelector(sel);

const state = { games: [], query: '', tag: '전체' };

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
    return (data.games || []).map((g) => ({ ...g, type: 'local' }));
  } catch {
    return [];
  }
}

async function init() {
  const [hub, user] = [await loadHubGames(), loadUserGames()];
  state.games = [
    ...hub,
    ...user.map((g) => ({ ...g, type: 'external', tags: g.tags || [] })),
  ];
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
  return state.games.filter((g) => {
    const tagOk = state.tag === '전체' || (g.tags || []).includes(state.tag);
    const text = `${g.title} ${g.description || ''} ${(g.tags || []).join(' ')}`.toLowerCase();
    return tagOk && (!q || text.includes(q));
  });
}

function renderTags() {
  const all = new Set();
  state.games.forEach((g) => (g.tags || []).forEach((t) => all.add(t)));
  const names = ['전체', ...all];
  if (!names.includes(state.tag)) state.tag = '전체';
  const box = $('#tags');
  box.replaceChildren(
    ...names.map((name) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'tag' + (name === state.tag ? ' active' : '');
      b.textContent = name;
      b.addEventListener('click', () => {
        state.tag = name;
        renderTags();
        render();
      });
      return b;
    }),
  );
}

function createCard(game, index) {
  const card = document.createElement('div');
  card.className = 'card';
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

  if (game.type === 'external') {
    const rm = document.createElement('button');
    rm.type = 'button';
    rm.className = 'remove';
    rm.title = '목록에서 삭제';
    rm.setAttribute('aria-label', `${game.title} 삭제`);
    rm.textContent = '×';
    rm.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!confirm(`"${game.title}"을(를) 목록에서 삭제할까요?`)) return;
      saveUserGames(loadUserGames().filter((g) => g.id !== game.id));
      state.games = state.games.filter((g) => g.id !== game.id);
      renderTags();
      render();
    });
    card.appendChild(rm);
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
      ? '오른쪽 위의 "게임 링크 추가"로 내가 만든 웹게임 링크를 등록해 보세요.'
      : '다른 검색어나 태그를 선택해 보세요.';
  }
}

function openGame(game) {
  if (game.type === 'local') {
    // 허브를 통해서만 실행되도록 gate.js에 실행 기록을 남기고 이동합니다.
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

function openModal() {
  lastFocus = document.activeElement;
  errorBox.hidden = true;
  form.reset();
  modal.hidden = false;
  form.elements.title.focus();
}

function closeModal() {
  modal.hidden = true;
  lastFocus?.focus?.();
}

$('#open-add').addEventListener('click', openModal);
modal.querySelectorAll('[data-close]').forEach((el) => el.addEventListener('click', closeModal));
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !modal.hidden) closeModal();
});

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const title = form.elements.title.value.trim();
  const url = safeHttpUrl(form.elements.url.value);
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
  if (!title) return fail('게임 이름을 입력해 주세요.');
  if (!url) return fail('http:// 또는 https:// 로 시작하는 올바른 주소를 입력해 주세요.');

  const game = { id: `user-${Date.now().toString(36)}`, title, url, description, tags };
  saveUserGames([...loadUserGames(), game]);
  state.games.push({ ...game, type: 'external' });
  renderTags();
  render();
  closeModal();
});

init();
