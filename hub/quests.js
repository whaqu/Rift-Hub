/**
 * 허브 리프트 토큰 UI: 상단 토큰 버튼 → 지금 할 수 있는 퀘스트 목록
 * 판정은 전부 서버(hub_quests). 이 파일은 목록을 그리고 게임을 열어 주기만 합니다.
 */
import { launchGame } from '../shared/gate.js';
import { fetchQuests } from '../shared/rift-token.js';
import { isQuotaBlocked, QUOTA_MESSAGE } from '../shared/supabase.js';
import { QUESTS, questById } from '../shared/quests.js';
import { getNickname, onAuthChange } from '../shared/auth.js';

const $ = (sel, root = document) => root.querySelector(sel);
const btn = $('#token-btn');
const countEl = $('#token-count');
const modal = $('#quest-modal');
const list = $('#quest-list');
let lastFocus = null;
let loading = false;
let lastBalance = null;   // 마지막으로 서버가 알려 준 잔액 (실패 시 표시용)

/** 서버에서 확인한 잔액만 보여 줍니다. 확인 전(n === null)에는 숫자 대신 '…' (0이 잠깐 보였다 바뀌는 깜빡임 방지) */
function setBalance(n) {
  const has = getNickname() !== null;
  const text = n === null ? '…' : String(n);
  countEl.hidden = !has;
  countEl.textContent = text;
  $('#quest-balance').textContent = has ? `× ${text}` : '';
  btn.title = has ? (n === null ? '리프트 토큰 확인 중…' : `리프트 토큰 ${n}개`) : '리프트 토큰 퀘스트';
}

function showLoading() {
  list.replaceChildren();
  const li = document.createElement('li');
  li.className = 'quest-loading';
  li.setAttribute('role', 'status');
  li.innerHTML = '<span class="spinner" aria-hidden="true"></span><span>퀘스트를 불러오는 중…</span>';
  list.append(li);
}

function showError() {
  list.replaceChildren();
  const li = document.createElement('li');
  li.className = 'quest-loading';
  const msg = document.createElement('span');
  msg.textContent = isQuotaBlocked() ? QUOTA_MESSAGE : '서버에 연결하지 못했어요.';
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.className = 'btn';
  retry.textContent = '다시 시도';
  retry.addEventListener('click', refresh);
  li.append(msg, retry);
  list.append(li);
}

/** 서버 목록에 클라이언트 표시 정보(게임 이름·설명·경로)를 합칩니다. 서버가 모르는 항목은 무시. */
function merge(serverQuests) {
  return serverQuests.map((s) => ({ ...s, ...(questById(s.id) ?? {}), title: s.title, goal: s.goal, done: !!s.done }));
}

function render(rows, loggedIn) {
  list.replaceChildren();
  const sorted = [...rows.filter((q) => !q.done), ...rows.filter((q) => q.done)];
  for (const q of sorted) {
    const li = document.createElement('li');
    li.className = `quest${q.done ? ' done' : ''}`;
    const info = document.createElement('div');
    info.className = 'quest-info';
    const name = document.createElement('b');
    name.textContent = q.title;
    const sub = document.createElement('span');
    sub.textContent = q.done ? `${q.gameName ?? ''} · 완료! 토큰 ${q.reward}개를 받았어요` : `${q.gameName ?? ''} · ${q.text ?? ''}`;
    info.append(name, sub);
    if (!q.done && q.kind === 'feed_level' && loggedIn && q.progress != null) {
      const bar = document.createElement('div');
      bar.className = 'quest-bar';
      const fill = document.createElement('i');
      fill.style.width = `${Math.min(100, (q.progress / q.goal) * 100)}%`;
      bar.append(fill);
      const t = document.createElement('small');
      t.textContent = `현재 Lv ${q.progress.toLocaleString()} / ${q.goal.toLocaleString()}`;
      info.append(bar, t);
    }
    const act = document.createElement('button');
    act.type = 'button';
    if (q.done) { act.className = 'quest-check'; act.textContent = '✓'; act.disabled = true; act.setAttribute('aria-label', '완료'); }
    else {
      act.className = 'btn btn-accent quest-go';
      act.textContent = '하러 가기';
      act.addEventListener('click', () => { if (q.path) launchGame(q.game, q.path); });
    }
    li.append(info, act);
    list.append(li);
  }
}

async function refresh() {
  if (loading) return;
  loading = true;
  const loggedIn = getNickname() !== null;
  $('#quest-hint').textContent = loggedIn
    ? '조건을 달성하면 토큰이 자동으로 지급돼요. (서버가 확인해요)'
    : '토큰은 로그인한 계정에만 쌓여요. 로그인하고 도전해 보세요!';
  showLoading();                       // 서버 확인이 끝나기 전에는 목록·잔액을 보여 주지 않음
  if (loggedIn) setBalance(null);
  const r = await fetchQuests();
  loading = false;
  if (r && Array.isArray(r.quests)) {
    render(merge(r.quests), r.logged_in);
    lastBalance = r.logged_in ? r.balance : null;
    setBalance(r.logged_in ? r.balance : 0);
  } else {
    showError();
    if (loggedIn) setBalance(lastBalance);
  }
}

function open() {
  lastFocus = document.activeElement;
  modal.hidden = false;
  refresh();
  $('[data-close-quest].btn', modal)?.focus();
}
function close() {
  modal.hidden = true;
  lastFocus?.focus?.();
}

btn.addEventListener('click', open);
modal.addEventListener('click', (e) => { if (e.target.closest('[data-close-quest]')) close(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !modal.hidden) close(); });
window.addEventListener('rift:token-earned', () => { if (!modal.hidden) refresh(); });
onAuthChange(() => { lastBalance = null; setBalance(getNickname() ? null : 0); if (!modal.hidden) refresh(); else if (getNickname()) quietBalance(); });
// 탭이 다시 보일 때(게임에서 받고 돌아왔을 때) 잔액 갱신
document.addEventListener('visibilitychange', () => { if (!document.hidden && getNickname() && modal.hidden) quietBalance(); });

async function quietBalance() {
  const r = await fetchQuests();
  if (r && r.logged_in) { lastBalance = r.balance; setBalance(r.balance); }
  else if (lastBalance === null && getNickname()) setBalance(null);
}

setBalance(getNickname() ? null : 0);   // 로그인 상태면 서버 확인 전까지 '…'
if (getNickname()) quietBalance();
