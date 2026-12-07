/**
 * 개발자 도구(콘솔) 차단 부트스트랩 — 허브와 모든 게임 페이지의 <head>에서 가장 먼저 불러옵니다.
 *
 *   <script type="module" src="(경로)/shared/guard-boot.js"></script>
 *
 * 로컬 개발 주소(localhost / 127.0.0.1)에서는 꺼져 있어 디버깅할 수 있습니다.
 * 로컬에서 켜서 시험하려면 주소 뒤에 ?guard=1 을 붙입니다.
 * 클라이언트 측 억제라 우회할 수 있으므로 점수·재화는 서버에서 검증합니다.
 */
import { enableDevtoolsGuard } from './guard.js';
import './session-watch.js'; // 같은 계정으로 다른 기기에서 접속하면 이 기기를 내보냄 (모든 페이지가 이 파일을 불러오므로 여기서 함께 켠다)

const host = location.hostname;
const isLocal = host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '';
const forced = new URLSearchParams(location.search).get('guard') === '1';

enableDevtoolsGuard({ enabled: !isLocal || forced });
