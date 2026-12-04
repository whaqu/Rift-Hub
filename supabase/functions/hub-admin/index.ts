// hub-admin: Rift Hub 링크 추가/삭제 + 추천 게임 지정(feature) (비밀번호는 서버에서 검증)
// 배포: verify_jwt = false (이 함수가 ADMIN_PASSWORD로 직접 인증)
// 필요한 secret: ADMIN_PASSWORD (Supabase 대시보드 → Edge Functions → Secrets)
// SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY 는 Supabase가 자동으로 주입합니다.

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, apikey, authorization",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });

// 길이와 내용을 모두 비교하는 상수 시간 비교 (타이밍 공격 완화)
function safeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  const n = Math.max(x.length, y.length);
  let diff = x.length ^ y.length;
  for (let i = 0; i < n; i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

const SB_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SB_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const ADMIN_PASSWORD = Deno.env.get("ADMIN_PASSWORD") ?? "";

function sb(path: string, init: RequestInit = {}) {
  return fetch(`${SB_URL}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: SB_KEY,
      Authorization: `Bearer ${SB_KEY}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
      ...((init.headers as Record<string, string>) ?? {}),
    },
  });
}

function isHttpUrl(s: string): boolean {
  try {
    const u = new URL(s);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);

  let body: any;
  try {
    body = await req.json();
  } catch {
    return json({ error: "bad json" }, 400);
  }

  const passOk =
    typeof body?.password === "string" && ADMIN_PASSWORD !== "" && safeEqual(body.password, ADMIN_PASSWORD);
  if (!passOk) {
    await new Promise((r) => setTimeout(r, 400)); // 무차별 대입 완화
    return json({ error: "unauthorized" }, 401);
  }

  if (body.action === "verify") return json({ ok: true });

  if (body.action === "add") {
    const g = body.game ?? {};
    const title = String(g.title ?? "").trim().slice(0, 40);
    const url = String(g.url ?? "").trim();
    const thumbnail = g.thumbnail ? String(g.thumbnail).trim() : null;
    if (!title) return json({ error: "title required" }, 400);
    if (!isHttpUrl(url)) return json({ error: "invalid url" }, 400);
    if (thumbnail && !isHttpUrl(thumbnail)) return json({ error: "invalid thumbnail" }, 400);
    const tags = Array.isArray(g.tags)
      ? g.tags.map((t: unknown) => String(t).trim()).filter(Boolean).slice(0, 5)
      : [];
    const row = {
      id: `user-${Date.now().toString(36)}`,
      title,
      url,
      thumbnail,
      description: String(g.description ?? "").trim().slice(0, 80),
      tags,
    };
    const res = await sb("hub_games", { method: "POST", body: JSON.stringify(row) });
    if (!res.ok) return json({ error: await res.text() }, 500);
    const [saved] = await res.json();
    return json({ ok: true, game: saved });
  }

  if (body.action === "delete") {
    const id = String(body.id ?? "");
    if (!/^[\w-]{1,64}$/.test(id)) return json({ error: "bad id" }, 400);
    const res = await sb(`hub_games?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
    if (!res.ok) return json({ error: await res.text() }, 500);
    return json({ ok: true });
  }

  // 추천 게임 1개 지정/해제. id가 null이면 해제.
  if (body.action === "feature") {
    if (body.id === null) {
      const res = await sb("hub_featured?id=eq.1", { method: "DELETE" });
      if (!res.ok) return json({ error: await res.text() }, 500);
      return json({ ok: true, id: null });
    }
    const id = String(body.id ?? "");
    if (!/^[\w-]{1,64}$/.test(id)) return json({ error: "bad id" }, 400);
    const res = await sb("hub_featured", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=representation" },
      body: JSON.stringify({ id: 1, game_id: id, updated_at: new Date().toISOString() }),
    });
    if (!res.ok) return json({ error: await res.text() }, 500);
    return json({ ok: true, id });
  }

  return json({ error: "unknown action" }, 400);
});
