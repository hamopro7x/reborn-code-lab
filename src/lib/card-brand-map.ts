/**
 * Brand reference for card transactions, built from the cards saved on the site.
 * A saved card answers for its stored last-4 and for the last 4 digits of its saved
 * full number, because a replaced card keeps the old stored last-4.
 */
export function cardBrandMap(
  cards: Array<{ pan4?: unknown; fullNumber?: unknown; brand: string }>,
): Record<string, string> {
  const out: Record<string, string> = {};
  const usable = cards.filter((c) => c.brand);
  for (const c of usable) {
    const pan4 = String(c.pan4 ?? "").trim();
    if (pan4) out[pan4] = c.brand;
  }
  for (const c of usable) {
    const digits = String(c.fullNumber ?? "").replace(/\D/g, "");
    if (digits.length >= 4) out[digits.slice(-4)] = c.brand;
  }
  return out;
}

/** The last 4 digits a card's transactions carry: from the saved full number when there is one, else the stored value. */
export function cardLast4(fullNumber: unknown, stored: unknown): string {
  const digits = String(fullNumber ?? "").replace(/\D/g, "");
  return digits.length >= 12 ? digits.slice(-4) : String(stored ?? "").trim();
}
