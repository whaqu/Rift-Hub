/**
 * 허브 계정 UI: 로그인 / 회원가입 / 내 계정 창
 * 로직은 shared/auth.js 를 씁니다 (게임과 같은 로그인 상태를 공유).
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
  void toastEl.offsetWidth; // 애니메이션 재시작
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.hidden = true; }, 3800);
}

function setError(form, msg) {
  const box = $('.form-error', form);
  box.textContent = msg || '';
  box.hidden = !msg;
}

/* 보기 전환: login | register | profile */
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
  btn.textContent = nick ? `👤 ${nick}` : '로그인';
  btn.classList.toggle('logged-in', !!nick);
  btn.title = nick ? '내 계정' : '로그인 / 회원가입';
}

/* 요청 중에는 버튼을 잠가 중복 전송을 막는다 */
async function busy(form, fn) {
  const submit = $('button[type="submit"]', form);
  submit.disabled = true;
  const label = submit.textContent;
  submit.textContent = '잠시만요…';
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
  if (!nickname || !password) return setError(f, '닉네임과 비밀번호를 입력해 주세요.');
  setError(f, '');
  const r = await busy(f, () => login(nickname, password));
  if (!r.ok) return setError(f, r.message);
  f.reset();
  close();
  toast(`${r.nickname}님, 어서 오세요!`);
});

$('#register-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.currentTarget;
  const nickname = f.elements.nickname.value.trim();
  const { password, password2 } = f.elements;
  if (!/^[0-9A-Za-z가-힣_]{2,12}$/.test(nickname)) return setError(f, '닉네임은 한글·영문·숫자·_ 로 2~12자여야 해요.');
  if (password.value.length < 6) return setError(f, '비밀번호는 6자 이상이어야 해요.');
  if (password.value !== password2.value) return setError(f, '비밀번호 확인이 달라요.');
  setError(f, '');
  const r = await busy(f, () => register(nickname, password.value));
  if (!r.ok) return setError(f, r.message);
  f.reset();
  close();
  toast(r.resumed ? `${r.nickname}님, 기존 게임 진행을 이어받았어요!` : `${r.nickname}님, 가입을 환영해요!`);
});

$('#pw-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.currentTarget;
  const { old, next } = f.elements;
  if (!old.value) return setError(f, '현재 비밀번호를 입력해 주세요.');
  if (next.value.length < 6) return setError(f, '새 비밀번호는 6자 이상이어야 해요.');
  setError(f, '');
  const r = await busy(f, () => changePassword(old.value, next.value));
  if (!r.ok) return setError(f, r.message);
  f.reset();
  toast('비밀번호를 바꿨어요. 다른 기기는 로그아웃돼요.');
});

$('#logout-btn').addEventListener('click', async () => {
  await logout();
  close();
  toast('로그아웃했어요.');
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
refreshSession(); // 저장된 로그인이 아직 유효한지 서버에 확인 (만료면 자동 로그아웃)
