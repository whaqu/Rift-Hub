/** Sign in, create account, profile. Nickname and password only. */
import { pb, me, isDeveloper } from './api.js';
import { explain } from './models.js';
import { $, openModal, closeModal, showError, toast } from './ui.js';

const modal = () => $('#account-modal');
let onDeveloper = () => {};

function setView(view) {
  const m = modal();
  m.dataset.view = view;
  $('#acc-tabs').hidden = view === 'profile';
  m.querySelectorAll('#acc-tabs .tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === view));
}

export function renderAccountButton() {
  const btn = $('#account-btn');
  const user = me();
  btn.replaceChildren();
  if (user) {
    const dot = document.createElement('i');
    dot.className = 'who-dot';
    btn.append(dot, user.username);
    btn.classList.remove('solid');
  } else {
    btn.textContent = 'Sign in';
    btn.classList.add('solid');
  }
  if (user) {
    $('#profile-name').textContent = user.username;
    $('#profile-role').textContent = isDeveloper() ? 'Developer' : 'Player';
    $('#open-dev').hidden = !isDeveloper();
    $('#dev-note').hidden = isDeveloper();
  }
}

async function submit(form, kind) {
  showError(form, '');
  const username = form.username.value.trim();
  const password = form.password.value;
  const go = form.querySelector('button[type=submit]');
  go.disabled = true;
  try {
    if (kind === 'register') {
      await pb.collection('players').create({ username, password, passwordConfirm: password });
    }
    await pb.collection('players').authWithPassword(username, password);
    form.reset();
    closeModal(modal());
    toast(kind === 'register' ? `Welcome, ${username}` : `Signed in as ${username}`);
  } catch (err) {
    showError(form, explain(err));
  } finally {
    go.disabled = false;
  }
}

export function initAccount({ openDeveloper }) {
  onDeveloper = openDeveloper;
  $('#account-btn').addEventListener('click', () => {
    setView(me() ? 'profile' : 'login');
    openModal('account-modal');
  });
  modal().querySelectorAll('#acc-tabs .tab').forEach((t) => t.addEventListener('click', () => setView(t.dataset.tab)));
  $('#login-form').addEventListener('submit', (e) => { e.preventDefault(); submit(e.target, 'login'); });
  $('#register-form').addEventListener('submit', (e) => { e.preventDefault(); submit(e.target, 'register'); });
  $('#signout').addEventListener('click', () => {
    pb.authStore.clear();
    closeModal(modal());
    toast('Signed out');
  });
  $('#open-dev').addEventListener('click', () => { closeModal(modal()); onDeveloper(); });
  const plain = location.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  $('#http-note').hidden = !plain;
  pb.authStore.onChange(renderAccountButton, true);
}
