import { readFile } from 'node:fs/promises';
import { username, integer, amountMinor } from './payment.mjs';

const COIN_URL = 'https://www.tiktok.com/coin';
const CHALLENGE_TEXT = /captcha|security check|verify to continue|verification required|unusual activity|suspicious activity|not a robot|drag the slider|complete the security check/i;
const CHALLENGE_PATH = /\/(?:captcha|challenge|verify|verification)(?:\/|$)/i;
const CHALLENGE_FRAME = /captcha|challenge|verify/i;

function isTikTok(url) {
  const u = new URL(url);
  return u.protocol === 'https:' && (u.hostname === 'tiktok.com' || u.hostname.endsWith('.tiktok.com'));
}

export function challengeTextDetected(text) {
  return CHALLENGE_TEXT.test(String(text ?? ''));
}

export function challengeUrlDetected(rawUrl) {
  try {
    return CHALLENGE_PATH.test(new URL(rawUrl).pathname);
  } catch {
    return true;
  }
}

export function challengeFrameDetected(sources) {
  return Array.isArray(sources) && sources.some((source) => CHALLENGE_FRAME.test(String(source ?? '')));
}

function validateSelectors(config) {
  for (const name of ['qr', 'username', 'balance', 'challenge']) {
    if (typeof config[name] !== 'string' || !config[name]) throw new Error('missing_selector_' + name);
  }
  return config;
}

export async function loadSelectors(path) {
  return validateSelectors(JSON.parse(await readFile(path, 'utf8')));
}

export function selectorsFromJson(raw) {
  return validateSelectors(JSON.parse(raw));
}

export function paymentSelectorsReady(s) {
  return ['coin_input','checkout','summary_username','summary_coins','amount','currency','submit','receipt','card_number','card_expiry','card_cvv'].every((name) => typeof s[name] === 'string' && s[name]);
}

export class TikTokBrowser {
  constructor(page, selectors, env) {
    this.page = page;
    this.s = selectors;
    this.env = env;
  }

  async checkOrigin() {
    if (!isTikTok(this.page.url())) throw new Error('unexpected_page_origin');
  }

  async hasSecurityChallenge() {
    // Any visible configured challenge element stops the flow. This does not solve or bypass challenges.
    const configured = this.page.locator(this.s.challenge);
    const count = await configured.count();
    for (let index = 0; index < count; index += 1) {
      if (await configured.nth(index).isVisible().catch(() => false)) return true;
    }

    if (challengeUrlDetected(this.page.url())) return true;

    const bodyText = await this.page.locator('body').innerText({ timeout: 3000 }).catch(() => '');
    if (challengeTextDetected(bodyText)) return true;

    const frameSources = await this.page.locator('iframe')
      .evaluateAll((frames) => frames.map((frame) => frame.getAttribute('src') ?? ''))
      .catch(() => []);
    return challengeFrameDetected(frameSources);
  }

  async open() {
    await this.page.goto(COIN_URL, { waitUntil: 'domcontentloaded', timeout: 25000 });
    await this.checkOrigin();
    if (await this.hasSecurityChallenge()) throw new Error('challenge_required');

    for (const selector of this.s.login_steps ?? []) {
      if (typeof selector !== 'string') throw new Error('invalid_login_step');
      await this.page.locator(selector).click({ timeout: 10000 });
      await this.checkOrigin();
      if (await this.hasSecurityChallenge()) throw new Error('challenge_required');
    }
  }

  async snapshot() {
    await this.checkOrigin();
    if (await this.hasSecurityChallenge()) return { challenge: true };

    const usernameLocator = this.page.locator(this.s.username);
    const balanceLocator = this.page.locator(this.s.balance);
    if (await usernameLocator.isVisible() && await balanceLocator.isVisible()) {
      return {
        account: {
          username: username(await usernameLocator.innerText()),
          balance: integer(await balanceLocator.innerText()),
        },
      };
    }

    const qr = this.page.locator(this.s.qr);
    if (await qr.isVisible()) {
      const box = await qr.boundingBox();
      // Reject selectors that accidentally capture the entire login page.
      if (!box || box.width < 80 || box.height < 80 || box.width > 500 || box.height > 500) throw new Error('invalid_qr_crop');
      const image = await qr.screenshot({ type: 'png', timeout: 5000 });
      const data = 'data:image/png;base64,' + image.toString('base64');
      if (data.length >= 180000) throw new Error('qr_too_large');
      return { qr: data };
    }
    return {};
  }

  async quote() {
    await this.checkOrigin();
    if (await this.hasSecurityChallenge()) throw new Error('challenge_required');
    return {
      username: username(await this.page.locator(this.s.summary_username).innerText()),
      coins: integer(await this.page.locator(this.s.summary_coins).innerText()),
      minor: amountMinor(await this.page.locator(this.s.amount).innerText()),
      currency: (await this.page.locator(this.s.currency).innerText()).trim(),
    };
  }

  async prepare(approval) {
    await this.checkOrigin();
    await this.page.locator(this.s.coin_input).fill(String(approval.coins));
    await this.page.locator(this.s.checkout).click();
    await this.page.locator(this.s.amount).waitFor({ state: 'visible', timeout: 10000 });
    return this.quote();
  }

  async fillCard() {
    await this.checkOrigin();
    let target = this.page;
    if (this.s.card_frame) {
      const element = await this.page.locator(this.s.card_frame).elementHandle();
      const frame = await element?.contentFrame();
      if (!frame) throw new Error('missing_card_frame');
      const url = new URL(frame.url());
      const allowed = (this.env['TIKTOK_PAYMENT_FRAME_HOSTS'] ?? '').split(',').map((v) => v.trim()).filter(Boolean);
      if (url.protocol !== 'https:' || !allowed.includes(url.hostname)) throw new Error('unapproved_card_frame');
      target = frame;
    }
    const fields = [['card_number','TIKTOK_CARD_NUMBER'],['card_expiry','TIKTOK_CARD_EXPIRY'],['card_cvv','TIKTOK_CARD_CVV']];
    for (const [selector, name] of fields) {
      if (!this.env[name]) throw new Error('missing_payment_configuration');
      await target.locator(this.s[selector]).fill(this.env[name]);
    }
  }

  async submit() {
    await this.checkOrigin();
    if (await this.hasSecurityChallenge()) throw new Error('challenge_required');
    await this.page.locator(this.s.submit).click({ timeout: 10000, noWaitAfter: true });
  }

  async receipt() {
    await this.checkOrigin();
    if (await this.hasSecurityChallenge()) throw new Error('challenge_required');
    await this.page.locator(this.s.receipt).waitFor({ state: 'visible', timeout: 25000 });
    return (await this.page.locator(this.s.receipt).innerText()).trim();
  }
}
