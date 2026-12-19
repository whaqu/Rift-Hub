/**
 * Hub Rift token UI: the token button opens the list of quests you can do now.
 * The server decides everything; this file only draws the list and opens games.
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
let lastBalance = null;   // last balance the server reported (shown if a refresh fails)

/** Only shows balances the server confirmed. Before that (n === null) it shows '...' so a 0 never flashes. */
function setBalance(n) {
  const has = getNickname() !== null;
  const text = n === null ? '...' : String(n);
  countEl.hidden = !has;
  countEl.textContent = text;
  $('#quest-balance').textContent = has ? `× ${text}` : '';
  btn.title = has ? (n === null ? 'Checking tokens...' : `${n} Rift tokens`) : 'Rift token quests';
}

function showLoading() {
  list.replaceChildren();
  const li = document.createElement('li');
  li.className = 'quest-loading';
  li.setAttribute('role', 'status');
  li.innerHTML = '<span class="spinner" aria-hidden="true"></span><span>Loading quests</span>';
  list.append(li);
}

function showError() {
  list.replaceChildren();
  const li = document.createElement('li');
  li.className = 'quest-loading';
  const msg = document.createElement('span');
  msg.textContent = isQuotaBlocked() ? QUOTA_MESSAGE : 'Could not reach the server.';
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.className = 'btn';
  retry.textContent = 'Try again';
  retry.addEventListener('click', refresh);
  li.append(msg, retry);
  list.append(li);
}

/** Merges the client display info (game name, text, path) into the server list. */
function merge(serverQuests) {
  return serverQuests.map((s) => {
    const c = questById(s.id) ?? {};
    return { ...s, ...c, gameName: c.en?.game ?? c.gameName, text: c.en?.text ?? c.text, title: c.en?.title ?? s.title, goal: s.goal, done: !!s.done };
  });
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
    sub.textContent = q.done ? `${q.gameName ?? ''} · Done. You earned ${q.reward} token${q.reward === 1 ? '' : 's'}` : `${q.gameName ?? ''}`;
    info.append(name, sub);
    if (!q.done && q.kind === 'feed_level' && loggedIn && q.progress != null) {
      const bar = document.createElement('div');
      bar.className = 'quest-bar';
      const fill = document.createElement('i');
      fill.style.width = `${Math.min(100, (q.progress / q.goal) * 100)}%`;
      bar.append(fill);
      const t = document.createElement('small');
      t.textContent = `Level ${q.progress.toLocaleString()} / ${q.goal.toLocaleString()}`;
      info.append(bar, t);
    }
    const act = document.createElement('button');
    act.type = 'button';
    if (q.done) { act.className = 'quest-check'; act.textContent = '✓'; act.disabled = true; act.setAttribute('aria-label', 'Done'); }
    else {
      act.className = 'btn solid quest-go';
      act.textContent = 'Play';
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
    ? 'Tokens are granted automatically when you hit the goal. The server checks it.'
    : 'Tokens only go to logged-in accounts. Log in, then give them a try.';
  showLoading();                       // no list or balance until the server answers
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
// refresh the balance when the tab is visible again (coming back from a game)
document.addEventListener('visibilitychange', () => { if (!document.hidden && getNickname() && modal.hidden) quietBalance(); });

async function quietBalance() {
  const r = await fetchQuests();
  if (r && r.logged_in) { lastBalance = r.balance; setBalance(r.balance); }
  else if (lastBalance === null && getNickname()) setBalance(null);
}

setBalance(getNickname() ? null : 0);   // logged in: '...' until the server answers
if (getNickname()) quietBalance();
