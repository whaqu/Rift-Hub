/**
 * Dev tools guard bootstrap. Load it first in <head> of every page.
 *
 *   <script type="module" src="shared/guard-boot.js"></script>
 *
 * It is off on localhost / 127.0.0.1 so you can debug. Add ?guard=1 to the address to force it on.
 * This only discourages casual use and can be bypassed, so never trust the client for anything that matters.
 */
import { enableDevtoolsGuard } from './guard.js';

const host = location.hostname;
const isLocal = host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '';
const forced = new URLSearchParams(location.search).get('guard') === '1';

enableDevtoolsGuard({ enabled: !isLocal || forced });
