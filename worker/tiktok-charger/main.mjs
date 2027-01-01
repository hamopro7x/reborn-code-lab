import { setTimeout as delay } from 'node:timers/promises';
import { TikTokBrowser, loadSelectors, selectorsFromJson, paymentSelectorsReady } from './browser.mjs';
import { executePayment } from './payment.mjs';

// Standalone Node worker, never imported by the website. No cookies, passwords,
// screenshots of login pages, traces, storageState or payment fields are persisted.
const env = process.env;
// Stay available for attended setup without claiming jobs or launching Chromium
// before the website and worker have both been explicitly enabled.
if (env['TIKTOK_BROWSER_ENABLED'] !== 'true') {
  console.info('worker_disabled_pending_configuration');
  await new Promise((resolve) => {
    const keepAlive = setInterval(() => {}, 60000);
    const stop = () => { clearInterval(keepAlive); resolve(); };
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
  });
  process.exit(0);
}
const site = new URL(env['MGPRO_SITE_URL'] ?? 'https://mag-pro1.com');
if (site.protocol !== 'https:' || site.origin !== site.href.replace(/\/$/, '')) throw new Error('https_origin_required');
const token = env['TIKTOK_WORKER_TOKEN'];
if (!token || token.length < 32) throw new Error('worker_token_required');
const selectors = env['TIKTOK_SELECTORS_JSON']
  ? selectorsFromJson(env['TIKTOK_SELECTORS_JSON'])
  : await loadSelectors(env['TIKTOK_SELECTORS_FILE'] ?? new URL('./selectors.example.json', import.meta.url));
const paymentsEnabled = env['TIKTOK_PAYMENT_ENABLED'] === 'true';
if (paymentsEnabled && (!paymentSelectorsReady(selectors) || !['TIKTOK_CARD_NUMBER','TIKTOK_CARD_EXPIRY','TIKTOK_CARD_CVV'].every((k) => env[k]))) throw new Error('payment_configuration_incomplete');
const capacity = Math.min(4, Math.max(1, Number(env['TIKTOK_BROWSER_CONCURRENCY'] ?? 2) || 2));
let stopping = false;
const { chromium } = await import('playwright');
const browser = await chromium.launch({ headless: true });
browser.on('disconnected', () => { stopping = true; });
async function api(body) {
  const response = await fetch(new URL('/api/public/tiktok-worker', site), {
    method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    body: JSON.stringify(body), signal: AbortSignal.timeout(10000), redirect: 'error',
  });
  if (!response.ok) throw new Error('worker_request_rejected');
  const result = await response.json();
  return result.job;
}
async function run(job) {
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1280, height: 900 }, acceptDownloads: false, permissions: [] });
  let expiresAt = job.expires_at;
  const report = async (event, data = {}) => {
    const state = await api({ action: 'report', id: job.id, generation: job.generation, claim_token: job.claim_token, event, data });
    if (state.expires_at) expiresAt = state.expires_at;
    return state;
  };
  let beat; let heartbeatFailed = false; let stage = 'context_created';
  const safeFailureCode = (error) => {
    const message = typeof error?.message === 'string' ? error.message : '';
    const known = new Set([
      'challenge_required', 'unexpected_page_origin', 'invalid_qr_crop', 'qr_too_large',
      'worker_request_rejected', 'session_ended', 'challenge_selector_required_or_challenge_present',
      'missing_payment_configuration', 'missing_card_frame', 'unapproved_card_frame',
      'payment_configuration_incomplete'
    ]);
    if (known.has(message)) return message;
    if (/timeout/i.test(message)) return 'browser_timeout';
    if (/net::ERR_|Navigation failed/i.test(message)) return 'navigation_network_error';
    if (/Target page, context or browser has been closed/i.test(message)) return 'browser_context_closed';
    return 'unexpected_browser_error';
  };
  try {
    // Heartbeats keep browser actions fenced; stale/expired generations fail closed.
    let beating = false;
    beat = setInterval(async () => {
      if (beating) return; beating = true;
      try { const state = await report('heartbeat'); if (['expired','uncertain','manual','done','balance_read'].includes(state.status)) heartbeatFailed = true; }
      catch { heartbeatFailed = true; }
      finally { beating = false; }
    }, 10000);
    stage = 'create_page';
    const page = await context.newPage();
    // Never open popups or grant microphone/camera/download access.
    context.on('page', (popup) => { if (popup !== page) void popup.close(); });
    const adapter = new TikTokBrowser(page, selectors, env);
    stage = 'open_tiktok_coin_page_and_login';
    await adapter.open();
    let account = null; let lastQr = '';
    while (!stopping && !heartbeatFailed && Date.now() < Date.parse(expiresAt)) {
      if (!account) {
        stage = 'inspect_tiktok_login_state';
        const snapshot = await adapter.snapshot();
        if (snapshot.challenge) throw new Error('challenge_required');
        if (snapshot.account) { account = snapshot.account; stage = 'report_authenticated_account'; await report('account', account); }
        else if (snapshot.qr && snapshot.qr !== lastQr) { stage = 'publish_login_qr'; await report('qr', { qr: snapshot.qr }); lastQr = snapshot.qr; }
      }
      stage = 'worker_heartbeat';
      const state = await report('heartbeat');
      if (state.status === 'approved' && account) {
        stage = 'execute_approved_charge';
        await executePayment({ approval: state, expectedUsername: account.username, adapter, report, enabled: paymentsEnabled });
        return;
      }
      if (['expired','uncertain','manual','done','balance_read'].includes(state.status)) return;
      stage = 'wait_for_owner_login';
      await delay(2000);
    }
    throw new Error('session_ended');
  } catch (error) {
    // Log only an allowlisted stage and coarse error code, never page text, QR,
    // credentials, cookies, tokens, card details or raw Playwright messages.
    const reason = safeFailureCode(error);
    try { await report('manual'); } catch { /* Lease timeout retains uncertain payments. */ }
    console.info(`session_closed_without_retry stage=${stage} reason=${reason}`);
  } finally { clearInterval(beat); await context.close(); }
}
async function slot() {
  while (!stopping) {
    try { const job = await api({ action: 'claim' }); if (job) { await run(job); continue; } }
    catch { console.info('worker_connection_unavailable'); }
    await delay(4000);
  }
}
for (const signal of ['SIGINT','SIGTERM']) process.on(signal, () => { stopping = true; void browser.close(); });
try { await Promise.all(Array.from({ length: capacity }, slot)); } finally { await browser.close(); }
