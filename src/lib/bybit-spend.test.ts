import { findLinkedReversals } from "./bybit-spend";
import { describe, expect, it } from "vitest";
import { auditSpend, canonicalAmounts, canonicalize, cardRecordOutcome, getCanonicalTransactionIdentity, getMonthlySpendPeriod, sumSpend, sumSpendByCard, type SpendRow } from "./bybit-spend";

const MONTH_START = Date.UTC(2026, 7, 1);
const DAY_START = Date.UTC(2026, 7, 17);

function row(over: Partial<SpendRow> & { detail?: Record<string, unknown> }): SpendRow {
  return {
    txnId: "t1",
    amount: 10,
    time: Date.UTC(2026, 7, 5),
    status: "success",
    type: "1",
    currency: "USD",
    detail: { tradeStatus: "0", side: "1", basicAmount: 10, basicCurrency: "USD" },
    ...over,
  };
}

describe("monthly spend engine", () => {
  it("counts a purchase archived as both authorisation and settlement only once", () => {
    const totals = sumSpend(
      [
        row({ txnId: "auth-1", amount: 4, detail: { tradeStatus: "0", side: "1", paymentId: "P1", basicAmount: 4, basicCurrency: "USD" } }),
        row({ txnId: "fin-1", amount: 4, detail: { tradeStatus: "COMPLETED", side: "1", paymentId: "P1", basicAmount: 4, basicCurrency: "USD" } }),
      ],
      DAY_START,
      MONTH_START,
    );
    expect(totals.monthSpend).toBe(4);
    expect(totals.countedTxns).toBe(1);
  });

  it("still counts an authorisation that has no settlement yet", () => {
    const totals = sumSpend(
      [row({ txnId: "auth-2", amount: 12, time: DAY_START + 1000, detail: { tradeStatus: "0", side: "1", paymentId: "P2", basicAmount: 12, basicCurrency: "USD" } })],
      DAY_START,
      MONTH_START,
    );
    expect(totals.daySpend).toBe(12);
    expect(totals.monthSpend).toBe(12);
  });

  it("excludes refunds, reversals and failed rows", () => {
    const totals = sumSpend(
      [
        row({ txnId: "r1", amount: 30, detail: { tradeStatus: "1", side: "5", paymentId: "R1", basicAmount: 30, basicCurrency: "USD" } }),
        row({ txnId: "r2", amount: 40, detail: { tradeStatus: "3", side: "1", paymentId: "R2", basicAmount: 40, basicCurrency: "USD" } }),
        row({ txnId: "r3", amount: 50, detail: { tradeStatus: "2", side: "1", paymentId: "R3", basicAmount: 50, basicCurrency: "USD" } }),
      ],
      DAY_START,
      MONTH_START,
    );
    expect(totals.monthSpend).toBe(0);
  });

  it("ignores duplicate page rows and rows outside the month window", () => {
    const dup = row({ txnId: "d1", amount: 100, detail: { tradeStatus: "0", side: "1", paymentId: "D1", basicAmount: 100, basicCurrency: "USD" } });
    const totals = sumSpend(
      [dup, dup, row({ txnId: "old", amount: 500, time: Date.UTC(2026, 6, 20), detail: { tradeStatus: "0", side: "1", paymentId: "OLD", basicAmount: 500, basicCurrency: "USD" } })],
      DAY_START,
      MONTH_START,
    );
    expect(totals.monthSpend).toBe(100);
  });

  it("never sums a non-USD amount as dollars", () => {
    const totals = sumSpend(
      [row({ txnId: "eur", amount: 90, currency: "EUR", detail: { tradeStatus: "0", side: "1", paymentId: "E1", basicAmount: 90, basicCurrency: "EUR" } })],
      DAY_START,
      MONTH_START,
    );
    expect(totals.monthSpend).toBe(0);
    expect(totals.skippedNonUsd).toBe(1);
  });

  it("uses the USD-denominated field when the local amount is foreign", () => {
    const totals = sumSpend(
      [row({ txnId: "mix", amount: 0, detail: { tradeStatus: "0", side: "1", paymentId: "M1", basicAmount: 25.37, basicCurrency: "USD", localAmount: 800, localCurrency: "EGP" } })],
      DAY_START,
      MONTH_START,
    );
    expect(totals.monthSpend).toBeCloseTo(25.37, 10);
  });

  it("reproduces the reported case: actual 1246 is not reported as 1250", () => {
    const rows: SpendRow[] = [];
    for (let i = 0; i < 623; i++) {
      rows.push(row({ txnId: `f${i}`, amount: 2, detail: { tradeStatus: "0", side: "1", paymentId: `PX${i}`, basicAmount: 2, basicCurrency: "USD" } }));
      // Bybit also archived the authorisation copy of the same purchase.
      rows.push(row({ txnId: `a${i}`, amount: 2, detail: { tradeStatus: "0", side: "1", paymentId: `PX${i}`, basicAmount: 2, basicCurrency: "USD" } }));
    }
    // Two extra authorisation-only rows worth $2 each that were double counted before.
    const totals = sumSpend(rows, DAY_START, MONTH_START);
    expect(totals.monthSpend).toBe(1246);
  });

  it("counts the charged total, fee included, when the fee sits inside it", () => {
    const totals = sumSpend(
      [row({ txnId: "fee1", amount: 16.54, detail: { tradeStatus: "0", side: "1", paymentId: "F1", basicAmount: 16.54, basicCurrency: "USD", foreignTxnFee: 0.32 } })],
      DAY_START,
      MONTH_START,
    );
    expect(totals.monthSpend).toBeCloseTo(16.54, 10);
    expect(totals.monthFees).toBeCloseTo(0.32, 10);
  });

  it("counts the charged total when the API reports the amount fee-free", () => {
    const totals = sumSpend(
      [
        row({
          txnId: "fee2",
          amount: 16.54,
          detail: { tradeStatus: "0", side: "1", paymentId: "F2", basicAmount: 16.22, basicCurrency: "USD", transactionAmount: 16.54, transactionCurrency: "USD", foreignTxnFee: 0.32 },
        }),
      ],
      DAY_START,
      MONTH_START,
    );
    expect(totals.monthSpend).toBeCloseTo(16.54, 10);
  });

  it("counts duplicated fee field names once", () => {
    const totals = sumSpend(
      [row({ txnId: "fee3", amount: 10.5, detail: { tradeStatus: "0", side: "1", paymentId: "F3", basicAmount: 10.5, basicCurrency: "USD", foreignTxnFee: 0.5, feeAmount: 0.5 } })],
      DAY_START,
      MONTH_START,
    );
    expect(totals.monthSpend).toBeCloseTo(10.5, 10);
    expect(totals.monthFees).toBeCloseTo(0.5, 10);
  });




  it("counts the full amount when the transaction has no fee", () => {
    const totals = sumSpend(
      [
        row({ txnId: "nf1", amount: 25, detail: { tradeStatus: "0", side: "1", paymentId: "N1", basicAmount: 25, basicCurrency: "USD" } }),
        row({ txnId: "nf2", amount: 12.4, detail: { tradeStatus: "0", side: "1", paymentId: "N2", basicAmount: 12.4, basicCurrency: "USD", foreignTxnFee: 0 } }),
      ],
      DAY_START,
      MONTH_START,
    );
    expect(totals.monthSpend).toBeCloseTo(37.4, 10);
  });

  it("ignores a fee reported in a non-USD currency", () => {
    const totals = sumSpend(
      [
        row({
          txnId: "nf3",
          amount: 20,
          detail: { tradeStatus: "0", side: "1", paymentId: "N3", basicAmount: 20, basicCurrency: "USD", foreignTxnFee: 5, feeCurrency: "EGP" },
        }),
      ],
      DAY_START,
      MONTH_START,
    );
    expect(totals.monthSpend).toBeCloseTo(20, 10);
  });

  it("per-card spend uses the same collapsing rules", () => {
    const perCard = sumSpendByCard(
      [
        { ...row({ txnId: "c-auth", amount: 7, detail: { tradeStatus: "0", side: "1", paymentId: "C1", basicAmount: 7, basicCurrency: "USD" } }), pan4: "4321" },
        { ...row({ txnId: "c-fin", amount: 7, detail: { tradeStatus: "0", side: "1", paymentId: "C1", basicAmount: 7, basicCurrency: "USD" } }), pan4: "4321" },
      ] as Array<SpendRow & { pan4: string }>,
      (r) => (r as SpendRow & { pan4: string }).pan4,
    );
    expect(perCard.get("4321")?.spend).toBe(7);
    expect(perCard.get("4321")?.countedTxns).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Canonical transaction identity / deduplication contract (cases 1..15).
// ---------------------------------------------------------------------------
describe("canonical transactions", () => {
  it("case 1+2: auth and settlement with different txnIds are ONE transaction", () => {
    const totals = sumSpend(
      [
        row({ txnId: "A123", amount: 20, detail: { tradeStatus: "0", side: "1", paymentId: "PAY-1", basicAmount: 20, basicCurrency: "USD" } }),
        row({ txnId: "B456", amount: 20, detail: { tradeStatus: "0", side: "1", paymentId: "PAY-1", basicAmount: 20, basicCurrency: "USD" } }),
      ],
      DAY_START,
      MONTH_START,
    );
    expect(totals.countedTxns).toBe(1);
    expect(totals.monthSpend).toBe(20);
  });

  it("case 3: shared paymentId collapses to one identity", () => {
    const a = row({ txnId: "x1", detail: { tradeStatus: "0", side: "1", paymentId: "SAME", basicAmount: 10, basicCurrency: "USD" } });
    const b = row({ txnId: "x2", detail: { tradeStatus: "0", side: "1", paymentId: "SAME", basicAmount: 10, basicCurrency: "USD" } });
    expect(getCanonicalTransactionIdentity(a)).toBe(getCanonicalTransactionIdentity(b));
    expect(sumSpend([a, b], DAY_START, MONTH_START).countedTxns).toBe(1);
  });

  it("case 4: shared orderNo with different txnIds collapses to one transaction", () => {
    const totals = sumSpend(
      [
        row({ txnId: "AUTH-9", amount: 33, detail: { tradeStatus: "0", side: "1", orderNo: "ORD-9", basicAmount: 33, basicCurrency: "USD" } }),
        row({ txnId: "FIN-9", amount: 33, detail: { tradeStatus: "0", side: "1", orderNo: "ORD-9", basicAmount: 33, basicCurrency: "USD" } }),
      ],
      DAY_START,
      MONTH_START,
    );
    expect(totals.countedTxns).toBe(1);
    expect(totals.monthSpend).toBe(33);
  });

  it("ignores placeholder identifiers instead of merging unrelated purchases", () => {
    const totals = sumSpend(
      [
        row({ txnId: "t-a", amount: 5, detail: { tradeStatus: "0", side: "1", paymentId: "0", basicAmount: 5, basicCurrency: "USD" } }),
        row({ txnId: "t-b", amount: 6, detail: { tradeStatus: "0", side: "1", paymentId: "null", basicAmount: 6, basicCurrency: "USD" } }),
      ],
      DAY_START,
      MONTH_START,
    );
    expect(totals.countedTxns).toBe(2);
    expect(totals.monthSpend).toBe(11);
  });

  it("case 5+6: authorisation alone counts once, settlement becomes the winner", () => {
    const auth = row({ txnId: "A", amount: 15, detail: { tradeStatus: "0", side: "1", orderId: "O-1", basicAmount: 15, basicCurrency: "USD" } });
    const authOnly = canonicalize([auth]);
    expect(authOnly.transactions.size).toBe(1);
    expect([...authOnly.transactions.values()][0]!.kind).toBe("authorised");

    const settled = row({ txnId: "F", amount: 15, detail: { tradeStatus: "COMPLETED", side: "1", orderId: "O-1", basicAmount: 15, basicCurrency: "USD" } });
    const resolved = canonicalize([auth, settled]);
    expect(resolved.transactions.size).toBe(1);
    const winner = [...resolved.transactions.values()][0]!;
    expect(winner.kind).toBe("settled");
    expect(winner.winner.txnId).toBe("F");
    expect(winner.rawTxnIds).toHaveLength(2);
  });

  it("cases 7-9: refund, failed and reversed rows never reach spend", () => {
    const totals = sumSpend(
      [
        row({ txnId: "rf", amount: 10, detail: { tradeStatus: "1", side: "5", paymentId: "RF", basicAmount: 10, basicCurrency: "USD" } }),
        row({ txnId: "fl", amount: 10, detail: { tradeStatus: "2", side: "1", paymentId: "FL", basicAmount: 10, basicCurrency: "USD" } }),
        row({ txnId: "rv", amount: 10, detail: { tradeStatus: "3", side: "1", paymentId: "RV", basicAmount: 10, basicCurrency: "USD" } }),
      ],
      DAY_START,
      MONTH_START,
    );
    expect(totals.monthSpend).toBe(0);
    expect(totals.countedTxns).toBe(0);
  });

  it("case 10: the same transaction returned by two pages counts once", () => {
    const page1 = row({ txnId: "P-1", amount: 42, detail: { tradeStatus: "0", side: "1", paymentId: "DUP", basicAmount: 42, basicCurrency: "USD" } });
    const page2 = row({ txnId: "P-1", amount: 42, detail: { tradeStatus: "0", side: "1", paymentId: "DUP", basicAmount: 42, basicCurrency: "USD" } });
    const totals = sumSpend([page1, page2], DAY_START, MONTH_START);
    expect(totals.countedTxns).toBe(1);
    expect(totals.monthSpend).toBe(42);
  });

  it("case 11: gross / fee / net — spend is the charged total, fee never deducted twice", () => {
    const feeInclusive = canonicalAmounts(
      row({ txnId: "g1", amount: 16.54, detail: { tradeStatus: "0", side: "1", paymentId: "G1", basicAmount: 16.54, basicCurrency: "USD", foreignTxnFee: 0.32 } }),
    );
    expect(feeInclusive.spendUsd).toBeCloseTo(16.54, 10);
    expect(feeInclusive.grossAmount).toBeCloseTo(16.54, 10);
    expect(feeInclusive.netAmount).toBeCloseTo(16.22, 10);
    expect(feeInclusive.fee).toBeCloseTo(0.32, 10);

    const alreadyNet = canonicalAmounts(
      row({
        txnId: "g2",
        amount: 16.54,
        detail: { tradeStatus: "0", side: "1", paymentId: "G2", basicAmount: 16.22, basicCurrency: "USD", transactionAmount: 16.54, transactionCurrency: "USD", foreignTxnFee: 0.32 },
      }),
    );
    expect(alreadyNet.spendUsd).toBeCloseTo(16.54, 10);
    expect(alreadyNet.grossAmount).toBeCloseTo(16.54, 10);
  });


  it("case 12: foreign currency is never assumed to be USD", () => {
    const amounts = canonicalAmounts(
      row({ txnId: "fx", amount: 900, currency: "EGP", detail: { tradeStatus: "0", side: "1", paymentId: "FX", basicAmount: 900, basicCurrency: "EGP" } }),
    );
    expect(amounts.spendUsd).toBeNull();
    expect(amounts.currency).toBe("EGP");
    const totals = sumSpend(
      [row({ txnId: "fx", amount: 900, currency: "EGP", detail: { tradeStatus: "0", side: "1", paymentId: "FX", basicAmount: 900, basicCurrency: "EGP" } })],
      DAY_START,
      MONTH_START,
    );
    expect(totals.monthSpend).toBe(0);
    expect(totals.skippedNonUsd).toBe(1);
  });

  it("cases 13+14: window membership follows the transaction's own timestamp", () => {
    const lastSecond = Date.UTC(2026, 7, 31, 23, 59, 59, 999);
    const firstSecond = Date.UTC(2026, 8, 1, 0, 0, 0, 0);
    const august = sumSpend(
      [
        row({ txnId: "aug", amount: 10, time: lastSecond, detail: { tradeStatus: "0", side: "1", paymentId: "AUG", basicAmount: 10, basicCurrency: "USD" } }),
        row({ txnId: "sep", amount: 70, time: firstSecond, detail: { tradeStatus: "0", side: "1", paymentId: "SEP", basicAmount: 70, basicCurrency: "USD" } }),
      ],
      lastSecond,
      MONTH_START,
    );
    // August window: both rows are >= monthStart of August only for the August row.
    const septemberStart = Date.UTC(2026, 8, 1);
    const september = sumSpend(
      [
        row({ txnId: "aug", amount: 10, time: lastSecond, detail: { tradeStatus: "0", side: "1", paymentId: "AUG", basicAmount: 10, basicCurrency: "USD" } }),
        row({ txnId: "sep", amount: 70, time: firstSecond, detail: { tradeStatus: "0", side: "1", paymentId: "SEP", basicAmount: 70, basicCurrency: "USD" } }),
      ],
      septemberStart,
      septemberStart,
    );
    expect(august.monthSpend).toBe(80); // both belong to the August-onwards window
    expect(september.monthSpend).toBe(70); // only the 1st-of-September purchase
    expect(september.daySpend).toBe(70);
  });

  it("case 15: auth + financial + refund of one purchase never double counts", () => {
    const rows = [
      row({ txnId: "A", amount: 50, detail: { tradeStatus: "0", side: "1", paymentId: "MIX", basicAmount: 50, basicCurrency: "USD" } }),
      row({ txnId: "F", amount: 50, detail: { tradeStatus: "COMPLETED", side: "1", paymentId: "MIX", basicAmount: 50, basicCurrency: "USD" } }),
      row({ txnId: "R", amount: 50, detail: { tradeStatus: "1", side: "5", paymentId: "MIX", basicAmount: 50, basicCurrency: "USD" } }),
    ];
    const totals = sumSpend(rows, DAY_START, MONTH_START);
    expect(totals.countedTxns).toBe(1);
    expect(totals.monthSpend).toBe(50);
  });

  it("audit explains why each raw row entered or missed monthly spend", () => {
    const audit = auditSpend(
      [
        row({ txnId: "A", amount: 9, detail: { tradeStatus: "0", side: "1", paymentId: "AU", basicAmount: 9, basicCurrency: "USD" } }),
        row({ txnId: "F", amount: 9, detail: { tradeStatus: "COMPLETED", side: "1", paymentId: "AU", basicAmount: 9, basicCurrency: "USD" } }),
        row({ txnId: "R", amount: 9, detail: { tradeStatus: "1", side: "5", paymentId: "RB", basicAmount: 9, basicCurrency: "USD" } }),
      ],
      DAY_START,
      MONTH_START,
    );
    expect(audit.canonicalCount).toBe(1);
    expect(audit.entries.filter((e) => e.counted)).toHaveLength(1);
    expect(audit.entries.find((e) => e.rawTxnId === "F")?.counted).toBe(true);
    expect(audit.entries.find((e) => e.rawTxnId === "A")?.reason).toContain("duplicate");
    expect(audit.entries.find((e) => e.rawTxnId === "R")?.reason).toContain("excluded");
    expect(audit.totals.monthSpend).toBe(9);
  });

  it("account monthly spend equals the sum of the per-card spends", () => {
    const rows = [
      { ...row({ txnId: "c1a", amount: 11, detail: { tradeStatus: "0", side: "1", paymentId: "K1", basicAmount: 11, basicCurrency: "USD" } }), pan4: "1111" },
      { ...row({ txnId: "c1f", amount: 11, detail: { tradeStatus: "0", side: "1", paymentId: "K1", basicAmount: 11, basicCurrency: "USD" } }), pan4: "1111" },
      { ...row({ txnId: "c2f", amount: 4.5, detail: { tradeStatus: "0", side: "1", paymentId: "K2", basicAmount: 4.5, basicCurrency: "USD" } }), pan4: "2222" },
    ] as Array<SpendRow & { pan4: string }>;
    const account = sumSpend(rows, 0, 0);
    const perCard = sumSpendByCard(rows, (r) => (r as SpendRow & { pan4: string }).pan4);
    const cardTotal = [...perCard.values()].reduce((s, c) => s + c.spend, 0);
    expect(cardTotal).toBeCloseTo(account.monthSpend, 10);
    expect(cardTotal).toBeCloseTo(15.5, 10);
  });
});

describe("Bybit monthly spend cycle (getMonthlySpendPeriod)", () => {
  const iso = (ms: number) => new Date(ms).toISOString();

  it("31-day month: the cycle opens on the 31st", () => {
    const p = getMonthlySpendPeriod(Date.UTC(2026, 7, 31, 0, 0, 0));
    expect(iso(p.periodStart)).toBe("2026-08-31T00:00:00.000Z");
    expect(iso(p.periodEnd)).toBe("2026-09-30T00:00:00.000Z");
  });

  it("30-day month: the cycle opens on the 30th", () => {
    const p = getMonthlySpendPeriod(Date.UTC(2026, 8, 30, 12, 0, 0));
    expect(iso(p.periodStart)).toBe("2026-09-30T00:00:00.000Z");
    expect(iso(p.periodEnd)).toBe("2026-10-31T00:00:00.000Z");
  });

  it("February 28: the cycle opens on the 28th", () => {
    const p = getMonthlySpendPeriod(Date.UTC(2026, 1, 28, 5, 0, 0));
    expect(iso(p.periodStart)).toBe("2026-02-28T00:00:00.000Z");
    expect(iso(p.periodEnd)).toBe("2026-03-31T00:00:00.000Z");
  });

  it("February 29 in a leap year: the cycle opens on the 29th", () => {
    const p = getMonthlySpendPeriod(Date.UTC(2028, 1, 29, 0, 0, 1));
    expect(iso(p.periodStart)).toBe("2028-02-29T00:00:00.000Z");
    expect(iso(p.periodEnd)).toBe("2028-03-31T00:00:00.000Z");
    const before = getMonthlySpendPeriod(Date.UTC(2028, 1, 28, 23, 59, 59));
    expect(iso(before.periodStart)).toBe("2028-01-31T00:00:00.000Z");
    expect(iso(before.periodEnd)).toBe("2028-02-29T00:00:00.000Z");
  });

  it("before the anchor day the previous cycle is still open", () => {
    const p = getMonthlySpendPeriod(Date.UTC(2026, 8, 15));
    expect(iso(p.periodStart)).toBe("2026-08-31T00:00:00.000Z");
    expect(iso(p.periodEnd)).toBe("2026-09-30T00:00:00.000Z");
  });

  it("boundaries are half-open, so every transaction lands in exactly one cycle", () => {
    const { periodStart, periodEnd } = getMonthlySpendPeriod(Date.UTC(2026, 8, 15));
    const stamps = [
      periodStart - 60_000, // one minute before the cycle
      periodStart, // exactly at the start
      periodStart + 15.5 * 3600_000, // during the first day
      periodEnd - 1, // last millisecond of the cycle
      periodEnd, // exactly at the next cycle start
    ];
    const rows = stamps.map((time, i) =>
      row({
        txnId: `b${i}`,
        amount: 10,
        time,
        pan4: `c${i}`, detail: { tradeStatus: "0", side: "1", paymentId: `B${i}`, basicAmount: 10, basicCurrency: "USD" },
      }),
    );

    const current = sumSpend(rows, 0, periodStart, periodEnd);
    expect(current.monthSpend).toBe(30); // start, first day, last ms

    const previous = getMonthlySpendPeriod(periodStart - 1);
    const prior = sumSpend(rows, 0, previous.periodStart, previous.periodEnd);
    expect(prior.monthSpend).toBe(10); // only the minute-before row

    const next = getMonthlySpendPeriod(periodEnd);
    const upcoming = sumSpend(rows, 0, next.periodStart, next.periodEnd);
    expect(upcoming.monthSpend).toBe(10); // only the row exactly at the next start

    expect(prior.monthSpend + current.monthSpend + upcoming.monthSpend).toBe(50);
  });

  it("per-card monthly spend uses the same cycle as the account", () => {
    const { periodStart, periodEnd } = getMonthlySpendPeriod(Date.UTC(2026, 8, 15));
    const rows = [
      { ...row({ txnId: "p1", amount: 20, time: periodStart, detail: { tradeStatus: "0", side: "1", paymentId: "P1", basicAmount: 20, basicCurrency: "USD" } }), pan4: "1111" },
      { ...row({ txnId: "p2", amount: 5, time: periodStart - 1, detail: { tradeStatus: "0", side: "1", paymentId: "P2", basicAmount: 5, basicCurrency: "USD" } }), pan4: "2222" },
    ] as Array<SpendRow & { pan4: string }>;
    const account = sumSpend(rows, 0, periodStart, periodEnd);
    const perCard = sumSpendByCard(rows, (r) => (r as SpendRow & { pan4: string }).pan4, { periodStart, periodEnd });
    const cardTotal = [...perCard.values()].reduce((s, c) => s + c.monthSpend, 0);
    expect(cardTotal).toBeCloseTo(account.monthSpend, 10);
    expect(cardTotal).toBe(20);
  });
});

describe("reversed («معكوسة») card records", () => {
  it("never counts a reversed authorisation (tradeStatus 4)", () => {
    const t = sumSpend(
      [row({ txnId: "rv1", amount: 3.61, time: DAY_START + 1000, detail: { tradeStatus: "4", side: "1", paymentId: "RV1", basicAmount: 3.61, basicCurrency: "USD" } })],
      DAY_START,
      MONTH_START,
    );
    expect(t.daySpend).toBe(0);
  });

  it("a reversal sharing the purchase id voids the unsettled authorisation, the retry still counts", () => {
    const t = sumSpend(
      [
        row({ txnId: "a1", amount: 3.61, time: DAY_START + 1000, detail: { tradeStatus: "0", side: "1", paymentId: "PAY-A", basicAmount: 3.61, basicCurrency: "USD" } }),
        row({ txnId: "a1-rev", amount: 3.61, time: DAY_START + 1500, detail: { tradeStatus: "1", side: "2", paymentId: "PAY-A", basicAmount: 3.61, basicCurrency: "USD" } }),
        row({ txnId: "a2", amount: 3.61, time: DAY_START + 4000, detail: { tradeStatus: "0", side: "1", paymentId: "PAY-B", basicAmount: 3.61, basicCurrency: "USD" } }),
      ],
      DAY_START,
      MONTH_START,
    );
    expect(t.daySpend).toBeCloseTo(3.61, 2);
    expect(t.countedTxns).toBe(1);
  });

  it("classifies tradeStatus 4 as reversed, not a purchase", () => {
    expect(cardRecordOutcome("4", "1")).toBe("reversed");
    expect(cardRecordOutcome("1", "1")).toBe("ok");
    expect(cardRecordOutcome("0", "1")).toBe("ok");
  });
});

describe("hung checkout retry («معكوسة»)", () => {
  const T = Date.UTC(2026, 9, 26, 14, 46, 31);
  const pend = (txnId: string, time: number, amount = 3.61, pan4 = "6938") =>
    row({
      txnId,
      amount,
      time,
      pan4,
      merchant: "PAYPAL *TIKTOK INC",
      detail: { tradeStatus: "0", side: "1", basicAmount: amount, basicCurrency: "USD" },
    });

  it("does not invent a reversal from two identical purchases 3 seconds apart", () => {
    const totals = sumSpend([pend("a", T), pend("b", T + 3_000)], 0, 0);
    expect(totals.monthSpend).toBeCloseTo(7.22, 5);
  });

  it("keeps both purchases when they are more than 20 seconds apart", () => {
    const totals = sumSpend([pend("a", T), pend("b", T + 21_000)], 0, 0);
    expect(totals.monthSpend).toBeCloseTo(7.22, 5);
  });

  it("keeps both when the amounts differ or the cards differ", () => {
    expect(sumSpend([pend("a", T), pend("b", T + 2_000, 5.15)], 0, 0).monthSpend).toBeCloseTo(8.76, 5);
    expect(sumSpend([pend("a", T, 3.61, "6938"), pend("b", T + 2_000, 3.61, "7130")], 0, 0).monthSpend).toBeCloseTo(7.22, 5);
  });
});

describe("findHangReversals (central ledger)", () => {
  it("does not mark a retry reversed without an actual Bybit reversal event", async () => {
    const { findHangReversals } = await import("./bybit-spend");
    const t = Date.UTC(2026, 9, 26, 2, 46, 31);
    const voided = findHangReversals([
      { id: "first", pan4: "7130", merchant: "TIKTOK", amount: 3.61, time: t, tradeStatus: "0", side: "1" },
      { id: "retry", pan4: "7130", merchant: "TIKTOK", amount: 3.61, time: t + 3_000, tradeStatus: "0", side: "1" },
    ]);
    expect([...voided]).toEqual([]);
  });
});

describe("Bybit completed purchases (tradeStatus 1)", () => {
  it("a completed purchase counts as spend alongside a pending one", () => {
    const totals = sumSpend(
      [
        row({ txnId: "rev", amount: 1.55, time: DAY_START + 1000, detail: { tradeStatus: "1", side: "1", paymentId: "RV", basicAmount: 1.55, basicCurrency: "USD" } }),
        row({ txnId: "pend", amount: 7.94, time: DAY_START + 9_000_000, detail: { tradeStatus: "0", side: "1", paymentId: "PD", basicAmount: 7.94, basicCurrency: "USD" } }),
      ],
      DAY_START,
      MONTH_START,
    );
    expect(totals.daySpend).toBeCloseTo(9.49, 5);
  });
});

import { cardRecordOutcome as outcomeRule, cryptoSoldOf as soldOf } from "./bybit-spend";
describe("reversed = completed with nothing charged", () => {
  it("cryptoSold false alone never proves a reversal", () => {
    expect(outcomeRule("1", "1", false)).toBe("ok");
  });
  it("completed with cryptoSold true stays a purchase", () => {
    expect(outcomeRule("1", "1", true)).toBe("ok");
  });
  it("pending with cryptoSold false stays pending purchase", () => {
    expect(outcomeRule("0", "1", false)).toBe("ok");
  });
  it("reads cryptoSold from stored raw json", () => {
    expect(soldOf({ raw: JSON.stringify({ cryptoSold: false }) })).toBe(false);
    expect(soldOf({ cryptoSold: "true" })).toBe(true);
  });
});

describe("authorisation + settlement double count", () => {
  const H = 3600_000;
  const auth = (id: string, t: number, amt = 26.78) =>
    row({ txnId: id, amount: amt, time: t, pan4: "0540", detail: { tradeStatus: "1", side: "1", orderNo: `a${id}`, basicAmount: amt, basicCurrency: "USD" } });
  const settle = (id: string, t: number, amt = 26.78) =>
    row({ txnId: id, amount: amt, time: t, pan4: "0540", type: "3", detail: { tradeStatus: "1", side: "3", orderNo: `s${id}`, basicAmount: amt, basicCurrency: "USD" } });
  const T = Date.UTC(2026, 7, 10);

  it("does not merge unrelated IDs from equal amount and time alone", () => {
    expect(sumSpend([auth("1", T), settle("2", T + 3 * H)], 0, MONTH_START).monthSpend).toBeCloseTo(53.56);
  });
  it("still counts an authorisation that has not settled yet", () => {
    expect(sumSpend([auth("1", T), auth("3", T + H), settle("2", T + 3 * H)], 0, MONTH_START).monthSpend).toBeCloseTo(80.34);
  });
  it("does not pair different amounts or cards", () => {
    expect(sumSpend([auth("1", T, 10), settle("2", T + H, 11)], 0, MONTH_START).monthSpend).toBeCloseTo(21);
  });
  it("does not pair a settlement with an authorisation older than the window", () => {
    expect(sumSpend([auth("1", T - 11 * 24 * H), settle("2", T)], 0, 0).monthSpend).toBeCloseTo(53.56);
  });
});

describe("side-2 reversal without a shared id", () => {
  const T = Date.UTC(2026, 7, 10);
  const mk = (id: string, side: string, t: number, amt = 352.2, pan4 = "7987") =>
    row({ txnId: id, amount: amt, time: t, pan4, type: side, detail: { tradeStatus: "1", side, orderNo: `o${id}`, basicAmount: amt, basicCurrency: "USD" } });
  it("voids the authorisation it follows seconds later", () => {
    expect(sumSpend([mk("a", "1", T), mk("r", "2", T + 6000)], 0, 0).monthSpend).toBe(0);
  });
  it("ambiguous pair is held outside finalized spend without choosing a purchase", () => {
    expect(sumSpend([mk("a", "1", T), mk("b", "1", T + 1000), mk("r", "2", T + 6000)], 0, 0).monthSpend).toBe(0);
  });
  it("ignores other cards, amounts and old authorisations", () => {
    const l = [mk("a", "1", T, 352.2, "0540"), mk("b", "1", T, 10), mk("c", "1", T - 61 * 60_000), mk("r", "2", T + 6000)];
    expect(sumSpend(l, 0, 0).monthSpend).toBeCloseTo(352.2 * 2 + 10);
  });
  it("never voids a fresh retry when two same-amount candidates exist 21 minutes later", () => {
    const done = mk("a", "1", T, 2.79, "0540");
    const pend = row({ txnId: "b", amount: 2.79, time: T + 3000, pan4: "0540", type: "1", detail: { tradeStatus: "0", side: "1", orderNo: "ob", basicAmount: 2.79, basicCurrency: "USD" } });
    const voided = findLinkedReversals([done, pend, mk("r", "2", T + 21 * 60_000, 2.79, "0540")].map((r: any) => ({
      id: r.txnId, scope: "", orderNo: r.detail.orderNo, txnId: r.txnId, tradeStatus: r.detail.tradeStatus, side: r.detail.side, pan4: r.pan4, amount: r.amount, time: r.time,
    })));
    expect([...voided]).toEqual([]);
  });
});


describe("Bybit monthly reset boundaries — UTC only", () => {
  const utc = (year: number, month: number, day: number) => Date.UTC(year, month - 1, day, 0, 0, 0, 0);

  it("starts the next cycle at 00:00 UTC on day 31 after a 31-day month", () => {
    expect(getMonthlySpendPeriod(utc(2026, 10, 30) + 23 * 60 * 60_000)).toEqual({
      periodStart: utc(2026, 9, 30),
      periodEnd: utc(2026, 10, 31),
    });
    expect(getMonthlySpendPeriod(utc(2026, 10, 31))).toEqual({
      periodStart: utc(2026, 10, 31),
      periodEnd: utc(2026, 11, 30),
    });
  });

  it("starts the next cycle at 00:00 UTC on day 30 after a 30-day month", () => {
    expect(getMonthlySpendPeriod(utc(2026, 11, 29) + 23 * 60 * 60_000)).toEqual({
      periodStart: utc(2026, 10, 31),
      periodEnd: utc(2026, 11, 30),
    });
    expect(getMonthlySpendPeriod(utc(2026, 11, 30))).toEqual({
      periodStart: utc(2026, 11, 30),
      periodEnd: utc(2026, 12, 31),
    });
  });

  it("uses the actual last day of February, including leap years", () => {
    expect(getMonthlySpendPeriod(utc(2027, 2, 28))).toEqual({
      periodStart: utc(2027, 2, 28),
      periodEnd: utc(2027, 3, 31),
    });
    expect(getMonthlySpendPeriod(utc(2028, 2, 28) + 23 * 60 * 60_000)).toEqual({
      periodStart: utc(2028, 1, 31),
      periodEnd: utc(2028, 2, 29),
    });
    expect(getMonthlySpendPeriod(utc(2028, 2, 29))).toEqual({
      periodStart: utc(2028, 2, 29),
      periodEnd: utc(2028, 3, 31),
    });
  });

  it("assigns the exact reset instant to the new cycle and the prior millisecond to the old one", () => {
    const reset = utc(2026, 11, 30);
    expect(getMonthlySpendPeriod(reset - 1).periodEnd).toBe(reset);
    expect(getMonthlySpendPeriod(reset).periodStart).toBe(reset);
  });

  it("keeps the same UTC boundary regardless of seasonal local-clock changes", () => {
    const reset = utc(2027, 3, 31);
    expect(getMonthlySpendPeriod(reset).periodStart).toBe(Date.parse("2027-03-31T00:00:00.000Z"));
  });
});
