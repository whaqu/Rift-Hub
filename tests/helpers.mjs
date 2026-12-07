// 브라우저 환경 흉내 (localStorage / window 이벤트 / fetch 기록). 모듈을 import 하기 전에 setup() 을 호출한다.
export function setup() {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); },
    clear: () => store.clear(),
  };
  globalThis.window = new EventTarget();
  globalThis.__riftBlocked = false;
  const calls = [];
  let handler = () => undefined;
  globalThis.fetch = async (url, init) => {
    const fn = String(url).split('/rpc/')[1];
    const body = JSON.parse(init.body);
    calls.push({ fn, body });
    const out = await handler(fn, body);
    if (out === undefined) return { ok: false, json: async () => null };
    return { ok: true, json: async () => out };
  };
  return {
    store, calls,
    onRpc: (h) => { handler = h; },
    login: (nick = 'tester') => { store.set('rift:session', 'a'.repeat(48)); store.set('rift:nick', nick); },
    events: (name) => { const list = []; window.addEventListener(name, (e) => list.push(e)); return list; },
  };
}
