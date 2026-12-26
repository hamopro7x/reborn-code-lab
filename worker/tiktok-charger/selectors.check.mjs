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
