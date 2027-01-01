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
  let beat; let heartbeatFailed = false;
  try {
    // Heartbeats keep browser actions fenced; stale/expired generations fail closed.
    let beating = false;
    beat = setInterval(async () => {
      if (beating) return; beating = true;
      try { const state = await report('heartbeat'); if (['expired','uncertain','manual','done','balance_read'].includes(state.status)) heartbeatFailed = true; }
      catch { heartbeatFailed = true; }
      finally { beating = false; }
    }, 10000);
    const page = await context.newPage();
    // Never open popups or grant microphone/camera/download access.
    context.on('page', (popup) => { if (popup !== page) void popup.close(); });
    const adapter = new TikTokBrowser(page, selectors, env);
    await adapter.open();
    let account = null; let lastQr = '';
    while (!stopping && !heartbeatFailed && Date.now() < Date.parse(expiresAt)) {
      if (!account) {
        const snapshot = await adapter.snapshot();
        if (snapshot.challenge) throw new Error('challenge_required');
        if (snapshot.account) { account = snapshot.account; await report('account', account); }
        else if (snapshot.qr && snapshot.qr !== lastQr) { await report('qr', { qr: snapshot.qr }); lastQr = snapshot.qr; }
      }
      const state = await report('heartbeat');
      if (state.status === 'approved' && account) {
        await executePayment({ approval: state, expectedUsername: account.username, adapter, report, enabled: paymentsEnabled });
        return;
      }
      if (['expired','uncertain','manual','done','balance_read'].includes(state.status)) return;
      await delay(2000);
    }
    throw new Error('session_ended');
  } catch {
    // Never report raw errors: they can contain page text, payment data or cookies.
    try { await report('manual'); } catch { /* Lease timeout retains uncertain payments. */ }
    console.info('session_closed_without_retry');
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
