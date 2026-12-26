import test from 'node:test';
import assert from 'node:assert/strict';
import { selectorsFromJson } from './browser.mjs';

const valid = { qr: '#qr', username: '#user', balance: '#balance', challenge: '#challenge' };

test('selectorsFromJson accepts reviewed complete selectors', () => {
  assert.equal(selectorsFromJson(JSON.stringify(valid)).qr, '#qr');
});

test('selectorsFromJson fails closed on missing required selectors', () => {
  assert.throws(() => selectorsFromJson('{}'), /missing_selector_qr/);
});

test('template keeps unverified account selectors empty so the worker fails closed', async () => {
  const { readFile } = await import('node:fs/promises');
  const raw = await readFile(new URL('./selectors.example.json', import.meta.url), 'utf8');
  assert.equal(JSON.parse(raw).qr, '[data-e2e="qr-code"] canvas');
  assert.throws(() => selectorsFromJson(raw), /missing_selector_username/);
});
