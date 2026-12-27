import test from 'node:test';
import assert from 'node:assert/strict';
import { selectorsFromJson, paymentSelectorsReady } from './browser.mjs';

const validReadOnly = {
  qr: '#qr',
  username: '#user',
  balance: '#balance',
  challenge: '',
};

test('selectorsFromJson accepts confirmed read-only selectors with challenge unset', () => {
  const selectors = selectorsFromJson(JSON.stringify(validReadOnly));
  assert.equal(selectors.username, '#user');
  assert.equal(selectors.balance, '#balance');
  assert.equal(selectors.challenge, '');
});

test('selectorsFromJson fails closed when a required read-only selector is missing', () => {
  assert.throws(() => selectorsFromJson('{}'), /missing_selector_qr/);
});

test('payment readiness requires a reviewed challenge selector and every checkout selector', () => {
  const paymentSelectors = {
    challenge: '#challenge',
    coin_input: '#coin-input',
    checkout: '#checkout',
    summary_username: '#summary-user',
    summary_coins: '#summary-coins',
    amount: '#amount',
    currency: '#currency',
    submit: '#submit',
    receipt: '#receipt',
    card_number: '#card-number',
    card_expiry: '#card-expiry',
    card_cvv: '#card-cvv',
  };
  assert.equal(paymentSelectorsReady({ ...paymentSelectors, challenge: '' }), false);
  assert.equal(paymentSelectorsReady(paymentSelectors), true);
});
