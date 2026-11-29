import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { refreshBybitViews } from "./bybit-refresh";

describe("three Bybit views share saved database refresh", () => {
  it("updates central, employee, account and totals from the same saved movement", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
    let database = { refId: "previous", amount: 0 };
    const keys = [["bybit-ledger"], ["my-shift-txns"], ["emp-shift-txns", "employee"], ["bybit-card", "account"], ["work-sheet-summary"], ["bybit-spend-totals"], ["bybit-overview", "account"]];
    const observers = keys.map((queryKey) => {
      client.setQueryData(queryKey, database);
      const observer = new QueryObserver(client, { queryKey, queryFn: async () => database, staleTime: Infinity });
      return observer.subscribe(() => undefined);
    });
    client.setQueryData(["unrelated"], "unchanged");
    database = { refId: "new-account-scoped-txn", amount: 12 };
    await refreshBybitViews(client);
    for (const key of keys) expect(client.getQueryData(key)).toEqual(database);
    expect(client.getQueryData(["unrelated"])).toBe("unchanged");
    observers.forEach((unsubscribe) => unsubscribe());
    client.clear();
  });
});