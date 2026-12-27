import test from 'node:test';
import assert from 'node:assert/strict';
import {
  selectorsFromJson,
  challengeTextDetected,
  challengeUrlDetected,
  challengeFrameDetected,
} from './browser.mjs';

const valid = { qr: '#qr', username: '#user', balance: '#balance', challenge: '#challenge' };

test('selectorsFromJson accepts reviewed complete selectors', () => {
  assert.equal(selectorsFromJson(JSON.stringify(valid)).qr, '#qr');
});

test('selectorsFromJson fails closed on missing required selectors', () => {
  assert.throws(() => selectorsFromJson('{}'), /missing_selector_qr/);
});

test('template includes the inspected TikTok username and balance selectors', async () => {
  const { readFile } = await import('node:fs/promises');
  const raw = await readFile(new URL('./selectors.example.json', import.meta.url), 'utf8');
  const config = selectorsFromJson(raw);
  assert.equal(config.qr, '[data-e2e="qr-code"] canvas');
  assert.equal(config.username, '[data-e2e="wallet-user-name"]');
  assert.equal(config.balance, '[data-e2e="wallet-coins-balance"]');
  assert.ok(config.challenge.length > 0);
  assert.equal(config.coin_input, '');
  assert.equal(config.submit, '');
});

test('challenge text detection is fail-closed for common security challenge copy', () => {
  assert.equal(challengeTextDetected('Complete the security check to continue'), true);
  assert.equal(challengeTextDetected('Please drag the slider'), true);
  assert.equal(challengeTextDetected('Get TikTok Coins'), false);
});

test('challenge URL detection stops on verification routes and invalid URLs', () => {
  assert.equal(challengeUrlDetected('https://www.tiktok.com/verify'), true);
  assert.equal(challengeUrlDetected('https://www.tiktok.com/coin'), false);
  assert.equal(challengeUrlDetected('not-a-url'), true);
});

test('challenge frame detection stops on challenge-related iframe sources', () => {
  assert.equal(challengeFrameDetected(['https://verify.example.test/frame']), true);
  assert.equal(challengeFrameDetected(['https://payments.example.test/frame']), false);
});
