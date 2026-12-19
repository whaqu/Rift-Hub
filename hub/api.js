/** PocketBase client for the hub. The API lives on the same origin as the page. */
import PocketBase from '../shared/pocketbase.es.mjs';
import { toCard } from './models.js';

export const pb = new PocketBase(location.origin);
pb.autoCancellation(false);

export const me = () => (pb.authStore.isValid ? pb.authStore.record : null);
export const isDeveloper = () => me()?.role === 'developer';

export const fileUrl = (rec, name) => pb.files.getURL(rec, name);
export const playUrl = (dbId) => `${location.origin}/api/play/${dbId}/`;

/** Games everyone can see. Returns [] when the server is not there (for example on a local static server). */
export async function loadLiveGames() {
  try {
    const list = await pb.collection('games').getFullList({ filter: 'status = "live"', sort: '-created' });
    return list.map((rec) => toCard(rec, fileUrl));
  } catch {
    return [];
  }
}

/** Keeps the saved sign-in fresh (picks up a role change); signs out when the account is gone. */
export async function refreshSession() {
  if (!pb.authStore.isValid) return;
  try {
    await pb.collection('players').authRefresh();
  } catch (err) {
    if (err?.status === 401 || err?.status === 403 || err?.status === 404) pb.authStore.clear();
  }
}
