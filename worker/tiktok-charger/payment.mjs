export function username(text) {
  const value = text.trim().replace(/^@/, '');
  if (!/^[A-Za-z0-9_.]{1,32}$/.test(value)) throw new Error('unrecognized_account');
  return value;
}
export function integer(text) {
  const value = text.trim();
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value))) throw new Error('unrecognized_number');
  return Number(value);
}
export function amountMinor(text) {
  if (!/^\d+(\.\d{1,2})?$/.test(text.trim())) throw new Error('ambiguous_price');
  const [whole, fraction = ''] = text.trim().split('.');
  const value = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error('invalid_price');
  return value;
}
export function assertQuote(approval, quote, expectedUsername) {
  if (!approval || approval.status !== 'approved' || quote.username !== expectedUsername || quote.coins !== approval.coins || quote.currency !== approval.currency || !Number.isSafeInteger(quote.minor) || quote.minor <= 0 || quote.minor > approval.max_minor) throw new Error('quote_mismatch');
}
// There is deliberately no retry around the final click or receipt lookup.
export async function executePayment({ approval, expectedUsername, adapter, report, enabled }) {
  if (!enabled) throw new Error('payment_disabled');
  const quote = await adapter.prepare(approval);
  assertQuote(approval, quote, expectedUsername);
  await adapter.fillCard();
  // Re-read checkout AFTER entering payment details: fees/account/package may change.
  const finalQuote = await adapter.quote();
  assertQuote(approval, finalQuote, expectedUsername);
  const fence = await report('charge', finalQuote);
  if (fence?.status !== 'charging') throw new Error('payment_fence_rejected');
  await adapter.submit();
  const receipt = await adapter.receipt();
  if (!/^[A-Za-z0-9_-]{1,160}$/.test(receipt)) throw new Error('missing_receipt');
  await report('done', { receipt });
}
