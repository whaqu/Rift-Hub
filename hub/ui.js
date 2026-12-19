/** Small DOM helpers: toast and modal open/close. */
export const $ = (sel, root = document) => root.querySelector(sel);

let toastTimer = 0;
export function toast(text) {
  const el = $('#toast');
  el.textContent = text;
  el.hidden = false;
  el.classList.remove('show');
  void el.offsetWidth;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
}

const stack = [];
export function openModal(id) {
  const el = document.getElementById(id);
  if (!el.hidden) return el;
  el.hidden = false;
  stack.push(el);
  el.querySelector('input:not([type=hidden]), button.btn.solid')?.focus({ preventScroll: true });
  return el;
}
export function closeModal(el) {
  el.hidden = true;
  const i = stack.indexOf(el);
  if (i >= 0) stack.splice(i, 1);
  el.dispatchEvent(new Event('rift:closed'));
}

document.addEventListener('click', (e) => {
  if (e.target.closest('[data-close]')) {
    const modal = e.target.closest('.modal');
    if (modal) closeModal(modal);
  }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && stack.length) closeModal(stack[stack.length - 1]);
});

export function showError(form, text) {
  const box = form.querySelector('.form-error');
  box.textContent = text || '';
  box.hidden = !text;
}
