/**
 * Rift Hub 공유 Supabase 클라이언트 (REST 직접 호출, 의존성 없음)
 *
 * - 프로젝트: Rift-Hub (lrrpkjpnbvvsstvtclfe)
 * - 프론트에는 publishable key만 둡니다. service_role 키는 절대 넣지 마세요.
 * - 쓰기 권한은 RLS로 막혀 있어서, 로그인한 어드민만 추가/수정/삭제할 수 있습니다.
 */
export const SUPABASE_URL = 'https://lrrpkjpnbvvsstvtclfe.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_B-I2zH75mQl1tDX-nQwXSA_q7FgmR6Q';

/** 어드민 쓰기 전용 Edge Function (비밀번호는 서버에서 검증) */
export const HUB_ADMIN_URL = `${SUPABASE_URL}/functions/v1/hub-admin`;

const headers = {
  apikey: SUPABASE_PUBLISHABLE_KEY,
  Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
};

/** 허브에 등록된 외부 게임 목록을 가져옵니다. 실패하면 null을 반환합니다. */
export async function fetchHubGames() {
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/hub_games?select=*&order=created_at.asc`,
      { headers },
    );
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}
