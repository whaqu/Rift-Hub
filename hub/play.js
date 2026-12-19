/** Plays a hosted game in a sandboxed frame. */
import { playUrl } from './api.js';
import { $, openModal, closeModal } from './ui.js';

export function openPlayer(game) {
  const url = playUrl(game.dbId);
  $('#play-title').textContent = game.title;
  $('#play-by').textContent = game.author ? `by ${game.author}` : '';
  $('#play-open').href = url;
  $('#play-frame').src = url;
  openModal('play-modal');
}

$('#play-modal').addEventListener('rift:closed', () => {
  $('#play-frame').src = 'about:blank';
});
