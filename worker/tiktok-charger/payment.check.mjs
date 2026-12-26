import { test } from 'node:test';
import assert from 'node:assert/strict';
import { amountMinor, assertQuote, executePayment } from './payment.mjs';
const approval = { status: 'approved', coins: 30, max_minor: 250, currency: 'USD' };
const quote = { username: 'test_user', coins: 30, minor: 200, currency: 'USD' };
function fixture(overrides = {}) {
  const calls = [];
  const adapter = { prepare: async () => { calls.push('prepare'); return quote; }, fillCard: async () => { calls.push('card'); }, quote: async () => quote, submit: async () => { calls.push('click'); }, receipt: async () => 'TIKTOK_123', ...overrides };
  const report = async (event) => { calls.push(event); return { status: 'charging' }; };
  return { calls, adapter, report, approval, expectedUsername: 'test_user', enabled: true };
}
test('payment disabled by default never fills card or clicks', async () => { const f = fixture(); await assert.rejects(executePayment({ ...f, enabled: false })); assert.deepEqual(f.calls, []); });
test('requires exact account, package, currency and max amount', () => {
  for (const bad of [{ ...quote, username: 'someone_else' }, { ...quote, coins: 31 }, { ...quote, currency: 'EGP' }, { ...quote, minor: 251 }]) assert.throws(() => assertQuote(approval, bad, 'test_user'));
});
test('fences once BEFORE the only final click and requires receipt', async () => { const f = fixture(); await executePayment(f); assert.deepEqual(f.calls, ['prepare','card','charge','click','done']); });
test('re-reads final price after card entry and refuses newly added fees', async () => { const f = fixture({ quote: async () => ({ ...quote, minor: 251 }) }); await assert.rejects(executePayment(f)); assert.deepEqual(f.calls, ['prepare','card']); });
test('a rejected or lost payment fence never clicks', async () => { const f = fixture(); f.report = async () => { throw new Error('offline'); }; await assert.rejects(executePayment(f)); assert.ok(!f.calls.includes('click')); });
test('an HTTP success with an expired session is not permission to pay', async () => { const f = fixture(); f.report = async () => ({ status: 'expired' }); await assert.rejects(executePayment(f)); assert.ok(!f.calls.includes('click')); });
test('unknown receipt result never retries the final click or claims success', async () => { const f = fixture({ receipt: async () => { throw new Error('timeout'); } }); await assert.rejects(executePayment(f)); assert.equal(f.calls.filter((c) => c === 'click').length, 1); assert.ok(!f.calls.includes('done')); });
test('wrong account is rejected before entering card details', async () => { const f = fixture({ prepare: async () => ({ ...quote, username: 'other' }) }); await assert.rejects(executePayment(f)); assert.deepEqual(f.calls, []); });
test('ambiguous regional prices fail closed, decimal conversion is exact', () => { assert.equal(amountMinor('2.50'), 250); assert.equal(amountMinor('2.5'), 250); for (const text of ['2,50','$2.50','1,000.00','-2','0','NaN']) assert.throws(() => amountMinor(text)); });
