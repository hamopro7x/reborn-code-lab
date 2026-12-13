// Guest "my orders" list: the browser proves ownership with the unguessable
// order codes it received at checkout (kept in an HttpOnly cookie), never with
// a device fingerprint that anyone can copy or guess.
export const ORDER_COOKIE = "mgpro_orders";
export const ORDER_COOKIE_MAX_AGE = 30 * 86400;
const MAX_CODES = 20;
const CODE = /^ORD-[0-9A-F]{8,64}$/;

export function parseOrderCookie(raw: string | undefined | null): string[] {
  if (!raw || raw.length > 2000) return [];
  const out: string[] = [];
  for (const part of raw.split(".")) {
    if (CODE.test(part) && !out.includes(part)) out.push(part);
    if (out.length >= MAX_CODES) break;
  }
  return out;
}

export function appendOrderCookie(raw: string | undefined | null, code: string): string {
  const prior = parseOrderCookie(raw).filter((c) => c !== code);
  if (!CODE.test(code)) return prior.join(".");
  return [code, ...prior].slice(0, MAX_CODES).join(".");
}
