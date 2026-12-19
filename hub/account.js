/**
 * Hub account UI: log in / sign up / profile.
 * Logic lives in shared/auth.js (the login state is shared with every game).
 */
import {
  register, login, logout, changePassword, refreshSession, onAuthChange, getNickname,
} from '../shared/auth.js';

const $ = (sel, root = document) => root.querySelector(sel);

const btn = $('#account-btn');
const modal = $('#account-modal');
const toastEl = $('#toast');
let lastFocus = null;
let toastTimer = 0;

export function toast(msg) {
  toastEl.textContent = msg;
  toastEl.hidden = false;
  toastEl.classList.remove('show');
  void toastEl.offsetWidth; // restart the animation
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.hidden = true; }, 3800);
}

function setError(form, msg) {
  const box = $('.form-error', form);
  box.textContent = msg || '';
  box.hidden = !msg;
}

/* View switch: login | register | profile */
function show(view) {
  modal.dataset.view = view;
  modal.querySelectorAll('.tab').forEach((t) => {
    t.classList.toggle('active', t.dataset.tab === view);
    t.hidden = view === 'profile';
  });
  modal.querySelectorAll('form').forEach((f) => setError(f, ''));
}

function open() {
  lastFocus = document.activeElement;
  const nick = getNickname();
  if (nick) $('#profile-nick').textContent = nick;
  show(nick ? 'profile' : 'login');
  modal.hidden = false;
  const first = $('.acc-view[data-view="' + modal.dataset.view + '"] input');
  (first || modal.querySelector('.modal-card')).focus?.();
}

function close() {
  modal.hidden = true;
  lastFocus?.focus?.();
}

function renderButton() {
  const nick = getNickname();
  btn.textContent = nick || 'Log in';
  btn.classList.toggle('logged-in', !!nick);
  btn.title = nick ? 'My account' : 'Log in or sign up';
}

/* Lock the button while a request runs so it cannot be sent twice */
async function busy(form, fn) {
  const submit = $('button[type="submit"]', form);
  submit.disabled = true;
  const label = submit.textContent;
  submit.textContent = 'One moment...';
  try { return await fn(); } finally { submit.disabled = false; submit.textContent = label; }
}

btn.addEventListener('click', open);
modal.querySelectorAll('[data-close-account]').forEach((el) => el.addEventListener('click', close));
modal.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => {
  show(t.dataset.tab);
  $('.acc-view[data-view="' + t.dataset.tab + '"] input')?.focus();
}));
window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !modal.hidden) close(); });

$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.currentTarget;
  const nickname = f.elements.nickname.value.trim();
  const password = f.elements.password.value;
  if (!nickname || !password) return setError(f, 'Enter your nickname and password.');
  setError(f, '');
  const r = await busy(f, () => login(nickname, password));
  if (!r.ok) return setError(f, r.message);
  f.reset();
  close();
  toast(`Welcome back, ${r.nickname}.`);
});

$('#register-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.currentTarget;
  const nickname = f.elements.nickname.value.trim();
  const { password, password2 } = f.elements;
  if (!/^[0-9A-Za-z가-힣_]{2,12}$/.test(nickname)) return setError(f, 'Nickname: letters, numbers and _ only, 2 to 12 characters.');
  if (password.value.length < 6) return setError(f, 'Password needs at least 6 characters.');
  if (password.value !== password2.value) return setError(f, 'The two passwords do not match.');
  setError(f, '');
  const r = await busy(f, () => register(nickname, password.value));
  if (!r.ok) return setError(f, r.message);
  f.reset();
  close();
  toast(r.resumed ? `${r.nickname}, your earlier game progress was carried over.` : `Welcome, ${r.nickname}.`);
});

$('#pw-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.currentTarget;
  const { old, next } = f.elements;
  if (!old.value) return setError(f, 'Enter your current password.');
  if (next.value.length < 6) return setError(f, 'New password needs at least 6 characters.');
  setError(f, '');
  const r = await busy(f, () => changePassword(old.value, next.value));
  if (!r.ok) return setError(f, r.message);
  f.reset();
  toast('Password changed. Other devices are logged out.');
});

$('#logout-btn').addEventListener('click', async () => {
  await logout();
  close();
  toast('Logged out.');
});

onAuthChange(() => {
  renderButton();
  if (!modal.hidden) {
    const nick = getNickname();
    if (nick) $('#profile-nick').textContent = nick;
    show(nick ? 'profile' : 'login');
  }
});

renderButton();
refreshSession(); // check the saved login is still valid (logs out automatically if it expired)
