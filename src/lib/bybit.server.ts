import { SETTLEMENT_COPY_SIDES, SETTLEMENT_COPY_FILTER } from "./bybit-settlement";
import { createHmac } from "crypto";
import { normalizeBybitError, type BybitError } from "./bybit-errors";
import {
  sumSpend,
  sumSpendByCard,
  auditSpend,
  getCanonicalTransactionIdentity,
  cardRecordOutcome,
  isCardReversalEvent,
  type SpendRow,
  cryptoSoldOf,
  isExplicitReversal,
  cardLinkIds,
  findLinkedReversals,
  REVERSAL_LINK_WINDOW_MS,
  type LinkCandidate,
  cardPurchaseGroup,
  cardFilterMatches,
  LEDGER_CARD_FILTERS,
  legacyReversalUnproven,
  durableCardReversal,
} from "./bybit-spend";
import { currentBybitCycle, currentBybitRows } from "./monthly-cycle.server";
import { isPastLastPage } from "./pagination";
import { cardConfirmed, archivedCardReadable, legacyCardReadable, CARD_READ_FILTER } from "./bybit-confirmation";
import { withBybitLease, type LeaseGuard } from "./bybit-sync-lease.server";
import { BybitRateGuard } from "./bybit-rate-limit";


const BASE = "https://api.bybit.com";
const RECV = "5000";
const providerRate = new BybitRateGuard();

type Creds = { key: string; secret: string };

export type BybitAccount = {
  id: string;
  name: string;
  uid: string | null;
  email: string | null;
  createdAt: string;
  sortOrder: number;
  monthlyCashback: number;
  frozen: boolean;
  frozenUntil: string | null;
};

let adminPromise: Promise<any> | undefined;
async function admin() {
  // Resolve once, including concurrent callers; reuse the generated lazy client.
  adminPromise ??= import("@/integrations/supabase/client.server").then((mod) => mod.supabaseAdmin)
    .catch((error) => { adminPromise = undefined; throw error; });
  return adminPromise;
}

/* ---------- overload protection ----------
 * Heavy provider work (live card reads, full syncs) used to run once per request.
 * With several admin/employee screens polling at the same time this piled up
 * dozens of long Bybit page walks inside one worker and made the whole site
 * unresponsive. Every heavy entry point now shares one in-flight run per key and
 * a short cooldown, so extra callers reuse a result instead of adding load.
 */
const heavyInflight = new Map<string, Promise<any>>();
const heavyLast = new Map<string, { at: number; value: any }>();

async function heavyOnce<T>(key: string, cooldownMs: number, run: () => Promise<T>): Promise<T> {
  const running = heavyInflight.get(key);
  if (running) return running as Promise<T>;
  const last = heavyLast.get(key);
  const age = last ? Date.now() - last.at : -1;
  if (cooldownMs > 0 && last && age >= 0 && age < cooldownMs) return last.value as T;
  const p = run()
    .then((value) => {
      heavyLast.set(key, { at: Date.now(), value });
      return value;
    })
    .finally(() => {
      heavyInflight.delete(key);
    });
  heavyInflight.set(key, p);
  return p;
}


export async function listAccounts(): Promise<BybitAccount[]> {
  const db = await admin();
  const cols = "id, name, uid, email, created_at, sort_order, monthly_cashback";
  // Include explicitly-Bybit accounts and legacy rows with no provider tag.
  // Exclude every account explicitly owned by another provider.
  const { data, error: listError } = await db
    .from("bybit_accounts")
    .select(cols)
    .or("provider.is.null,provider.eq.bybit")
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });
  if (listError) throw new Error("bybit_accounts_read_failed");
  // `frozen` is read separately so the list still works before the column exists.
  const frozenIds = new Map<string, string | null>();
  try {
    const bybitIds = (data ?? []).map((r: any) => r.id);
    const { data: fz, error } = bybitIds.length
      ? await db.from("bybit_accounts").select("id, frozen, frozen_until")
          .in("id", bybitIds).eq("frozen", true)
      : { data: [], error: null };
    if (!error) {
      const expired: string[] = [];
      for (const r of (fz ?? []) as any[]) {
        if (r.frozen_until && new Date(r.frozen_until).getTime() <= Date.now()) expired.push(r.id);
        else frozenIds.set(r.id, r.frozen_until ?? null);
      }
      if (expired.length) await db.from("bybit_accounts").update({ frozen: false, frozen_until: null } as any).in("id", expired);
    }
  } catch {
    /* column not applied yet */
  }
  return (data ?? []).map((r: any) => ({
    frozen: frozenIds.has(r.id),
    frozenUntil: frozenIds.get(r.id) ?? null,
    id: r.id,
    name: r.name ?? "Bybit",
    uid: r.uid ?? null,
    email: r.email ?? null,
    createdAt: r.created_at,
    sortOrder: Number(r.sort_order ?? 0),
    monthlyCashback: Number(r.monthly_cashback ?? 0),
  }));
}

/** Renames an account / updates its monthly cashback percentage / visa number. */
export async function updateAccount(input: { id: string; name?: string; monthlyCashback?: number; sortOrder?: number; frozen?: boolean; frozenUntil?: string | null }) {
  const db = await admin();
  const patch: Record<string, unknown> = {};
  if (input.name !== undefined) patch.name = input.name;
  if (input.monthlyCashback !== undefined) patch.monthly_cashback = input.monthlyCashback;
  if (input.sortOrder !== undefined) patch.sort_order = input.sortOrder;
  if (input.frozen !== undefined) {
    patch.frozen = input.frozen;
    patch.frozen_until = input.frozen ? input.frozenUntil ?? null : null;
  }
  if (!Object.keys(patch).length) return;
  const { error } = await db.from("bybit_accounts").update(patch).eq("id", input.id);
  if (error) throw new Error(error.message);
}

/** Persists a new display order: ids[0] becomes Visa #1. */
export async function reorderAccounts(ids: string[]) {
  const db = await admin();
  for (let i = 0; i < ids.length; i++) {
    const { error } = await db.from("bybit_accounts").update({ sort_order: i + 1 }).eq("id", ids[i]);
    if (error) throw new Error(error.message);
  }
}


async function accountCreds(accountId: string, strict = false): Promise<Creds | null> {
  try {
    const db = await admin();
    const { data, error } = await db.rpc("bybit_account_get_keys", { p_account_id: accountId });
    if (error && strict) throw new Error("bybit_account_keys_read_failed");
    const row = Array.isArray(data) ? data[0] : data;
    if (row?.api_key && row?.api_secret) return { key: row.api_key, secret: row.api_secret };
  } catch (error) {
    if (strict) throw error;
    /* ignore */
  }
  return null;
}

/** Public egress IP of this server (for Bybit IP allow-lists). */
export async function serverIp(): Promise<string | null> {
  try {
    const res = await fetch("https://api.ipify.org?format=json");
    const j: any = await res.json();
    return j?.ip ? String(j.ip) : null;
  } catch {
    return null;
  }
}

/** Creates a Bybit account entry; name/uid come from Bybit itself. */
export async function createAccount(key: string, secret: string, userId: string, customName?: string, force = false) {
  if (force) {
    try {
      await testCreds({ key, secret });
    } catch {
      /* admin chose to save anyway */
    }
  } else {
    await testCreds({ key, secret });
  }
  let uid: string | null = null;
  try {
    const info = await call("GET", "/v5/user/query-api", {}, { key, secret });
    uid = info?.userID ? String(info.userID) : null;
  } catch {
    /* optional */
  }
  const db = await admin();
  const name =
    (customName ?? "").trim() ||
    (uid ? `Bybit · UID ${uid}` : `Bybit · ${key.slice(0, 4)}${key.slice(-4)}`);
  // Visa numbers count Bybit accounts only.
  const nextOrder = Math.max(0, ...(await listAccounts()).map((a) => a.sortOrder)) + 1;
  const { data, error } = await db
    .from("bybit_accounts")
    .insert({ name, uid, created_by: userId, sort_order: nextOrder })
    .select("id")
    .single();

  if (error) throw new Error(error.message);
  const { error: kErr } = await db.rpc("bybit_account_set_keys", {
    p_account_id: data.id,
    p_key: key,
    p_secret: secret,
    p_by: userId,
  });
  if (kErr) throw new Error(kErr.message);
  return { id: data.id as string, name, uid };
}

export async function deleteAccount(accountId: string) {
  const db = await admin();
  const { data, error } = await db.rpc("delete_bybit_account", {
    p_account_id: accountId,
  });
  if (error) throw new Error(error.message || "تعذر حذف حساب Bybit");
  if (data !== true) throw new Error("الحساب غير موجود أو تم حذفه بالفعل");
}

async function dbCreds(): Promise<Creds | null> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await (supabaseAdmin as any).rpc("integration_get_bybit");
    const row = Array.isArray(data) ? data[0] : data;
    if (row?.api_key && row?.api_secret) return { key: row.api_key, secret: row.api_secret };
  } catch {
    /* fall back to env */
  }
  return null;
}

/**
 * Credential resolution is STRICTLY scoped:
 * - with an accountId → only that account's own keys (never another account's,
 *   never the legacy global key). This is what stops one broken/new account from
 *   silently reading a different account's data.
 * - without an accountId → the legacy single-key integration (DB, then env).
 */
export async function getCreds(accountId?: string): Promise<Creds> {
  if (accountId) {
    const perAccount = await accountCreds(accountId);
    if (perAccount) return perAccount;
    throw new Error("BYBIT_ACCOUNT_KEYS_MISSING");
  }
  const fromDb = await dbCreds();
  if (fromDb) return fromDb;
  const key = process.env["BYBIT_API_KEY"];
  const secret = process.env["BYBIT_API_SECRET"];
  if (!key || !secret) throw new Error("BYBIT_NOT_CONFIGURED");
  return { key, secret };
}

export async function bybitConfigured(accountId?: string) {
  if (accountId) return Boolean(await accountCreds(accountId));
  if (process.env["BYBIT_API_KEY"] && process.env["BYBIT_API_SECRET"]) return true;
  return Boolean(await dbCreds());
}

/**
 * The one and only wrapper every read endpoint of "معاملات الفيزا" goes through:
 * same configured-check, same credential scoping, same normalized error shape.
 * New endpoints/accounts need no bespoke error handling.
 */
export async function readOp<T extends Record<string, unknown>>(
  accountId: string | undefined,
  run: () => Promise<T>,
  fallback: T,
): Promise<T & { configured: boolean; failed?: string; errorCode?: string }> {
  if (!(await bybitConfigured(accountId))) {
    const { code, message } = normalizeBybitError(
      new Error(accountId ? "BYBIT_ACCOUNT_KEYS_MISSING" : "BYBIT_NOT_CONFIGURED"),
    );
    return { ...fallback, configured: false, failed: message, errorCode: code };
  }
  try {
    return { ...(await run()), configured: true };
  } catch (e) {
    const { code, message } = normalizeBybitError(e);
    return { ...fallback, configured: true, failed: message, errorCode: code };
  }
}

export async function saveCreds(key: string, secret: string, userId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { error } = await (supabaseAdmin as any).rpc("integration_set_bybit", {
    p_key: key,
    p_secret: secret,
    p_by: userId,
  });
  if (error) throw new Error(error.message);
}

export async function clearCreds() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  await (supabaseAdmin as any).rpc("integration_clear_bybit");
}

/** Validates a key/secret pair on its own — never touches stored accounts. */
export async function testCreds(c: Creds) {
  // Different keys have different scopes; accept the key if ANY read endpoint works.
  const attempts: Array<() => Promise<unknown>> = [
    () => call("GET", "/v5/account/wallet-balance", { accountType: "UNIFIED" }, c),
    () => call("GET", "/v5/asset/transfer/query-account-coins-balance", { accountType: "FUND" }, c),
    () => call("GET", "/v5/asset/deposit/query-record", { limit: 1 }, c),
    () => call("GET", "/v5/user/query-api", {}, c),
  ];
  const errors: unknown[] = [];
  for (const run of attempts) {
    try {
      await run();
      return true;
    } catch (e) {
      errors.push(e);
    }
  }
  // Report the most actionable failure using the shared error rules.
  const normalized: BybitError[] = errors.map((e) => normalizeBybitError(e));
  const priority: Array<BybitError["code"]> = ["NO_PERMISSION", "IP_RESTRICTED", "BAD_KEY", "RATE_LIMITED", "NETWORK"];
  const pick = priority.map((c2) => normalized.find((n) => n.code === c2)).find(Boolean) ?? normalized[0];
  throw new Error(pick?.message ?? "تعذّر التحقق من المفتاح");
}


async function call(method: "GET" | "POST", path: string, params: Record<string, unknown> = {}, override?: Creds) {
  const { key, secret } = override ?? (await getCreds());
  let url = `${BASE}${path}`;
  let payload = "";
  let body: string | undefined;

  if (method === "GET") {
    const qs = new URLSearchParams(
      Object.entries(params)
        .filter(([, v]) => v !== undefined && v !== null && v !== "")
        .map(([k, v]) => [k, String(v)]),
    ).toString();
    payload = qs;
    if (qs) url += `?${qs}`;
  } else {
    body = JSON.stringify(params);
    payload = body;
  }

  // Bybit occasionally rate-limits or drops a connection. A single 6s attempt
  // made whole accounts render as "failed"; retry transient failures instead.
  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    providerRate.checkIp();
    const ts = Date.now().toString();
    const sign = createHmac("sha256", secret).update(ts + key + RECV + payload).digest("hex");
    try {
      const res = await fetch(url, {
        method,
        signal: AbortSignal.timeout(15_000),
        headers: {
          "X-BAPI-API-KEY": key,
          "X-BAPI-TIMESTAMP": ts,
          "X-BAPI-RECV-WINDOW": RECV,
          "X-BAPI-SIGN": sign,
          "X-BAPI-SIGN-TYPE": "2",
          ...(method === "POST" ? { "Content-Type": "application/json" } : {}),
        },
        ...(body ? { body } : {}),
      });

      const text = await res.text();
      providerRate.ipResponse(res.status, text);
      if (res.status === 429 || res.status >= 500) {
        lastErr = new Error(`Bybit HTTP ${res.status}`);
        await sleep(700 * (attempt + 1));
        continue;
      }
      if (!res.ok) throw new Error(`Bybit HTTP ${res.status}`);
      const json = JSON.parse(text) as {
        retCode?: number;
        retMsg?: string;
        ret_code?: number;
        ret_msg?: string;
        result: any;
      };
      const retCode = json.retCode ?? json.ret_code;
      const retMsg = json.retMsg ?? json.ret_msg ?? "Unknown error";
      if (retCode === 10006 || retCode === 10016) {
        lastErr = new Error(`Bybit ${retCode}: ${retMsg}`);
        await sleep(900 * (attempt + 1));
        continue;
      }
      if (retCode !== 0) throw new Error(`Bybit ${retCode ?? "UNKNOWN"}: ${retMsg}`);
      return json.result ?? {};
    } catch (e: any) {
      const msg = String(e?.name ?? "") + String(e?.message ?? e);
      const transient = /Abort|timeout|timed out|fetch failed|ECONNRESET|network/i.test(msg);
      if (!transient) throw e;
      lastErr = e;
      await sleep(700 * (attempt + 1));
    }
  }
  throw new Error(String((lastErr as any)?.message ?? lastErr ?? "Bybit request failed"));
}

const num = (v: unknown) => Number(v ?? 0) || 0;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const CARD_PATH = "/v5/card/transaction/query-asset-records";
const cardCache = new Map<string, { at: number; rows: any[] }>();
const cardInflight = new Map<string, Promise<any[]>>();

/**
 * Query types, in ascending priority. The *_ALL / *_REVERSAL / *_REFUND types
 * are the ones Bybit documents as available to every user; SIDE_QUERY_FINANCIAL
 * and SIDE_QUERY_REFUND require txnId+orderNo, so they are no longer walked.
 * SIDE_QUERY_AUTH is kept for keys that do not support the newer types (a type
 * that errors is skipped by every walker).
 */
const CARD_QUERY_TYPES = [
  "SIDE_QUERY_AUTH",
  "SIDE_QUERY_AUTH_ALL",
  "SIDE_QUERY_FINANCIAL_ALL",
  "SIDE_QUERY_FINANCIAL_REFUND",
  "SIDE_QUERY_AUTH_REVERSAL",
];

/** How final a raw record's state is: a later sync never downgrades a reversal to pending/success. */
export function cardRecordRank(t: any): number {
  if (isExplicitReversal(t?.tradeStatus ?? t?.status, t?.side)) return 3;
  const ts = String(t?.tradeStatus ?? t?.status ?? "");
  if (ts === "2") return 2;
  if (ts === "1") return 1;
  return 0;
}

/**
 * True when Bybit rejected the request itself (e.g. a query type this key or
 * API version does not support) — not a network, auth or rate-limit problem.
 * Only SIDE_QUERY_AUTH/FINANCIAL/REFUND are publicly documented; the other
 * types are best-effort and are skipped when rejected.
 */
const TRANSIENT_OR_AUTH_CODES = new Set(["10002", "10003", "10004", "10005", "10006", "10016", "10018"]);
export function isUnsupportedCardTypeError(err: unknown): boolean {
  const m = /^Bybit (\d+):/.exec(String((err as Error)?.message ?? err ?? ""));
  return Boolean(m && !TRANSIENT_OR_AUTH_CODES.has(m[1]));
}

/**
 * Merge per-type results of one fetch. A rejected type never hides the rows of
 * the types that worked; it is reported (not silently dropped). Throws only
 * when every type failed.
 */
export function mergeCardTypeResults(
  results: PromiseSettledResult<any>[],
  types: readonly string[] = CARD_QUERY_TYPES,
  warn: (msg: string) => void = (m) => console.warn(m),
): any[] {
  const merged = new Map<string, { row: any; sourcePriority: number; updatedAt: number }>();
  let ok = 0;
  let lastError: unknown;
  results.forEach((res, typeIndex) => {
    if (res.status !== "fulfilled") {
      lastError = res.reason;
      warn(`bybit card type ${types[typeIndex] ?? typeIndex} ${isUnsupportedCardTypeError(res.reason) ? "unsupported" : "failed"}`);
      return;
    }
    ok++;
    const rows = Array.isArray(res.value?.data) ? res.value.data : [];
    for (const r of rows) {
      const k = cardRowKey(r);
      const updatedAt = Number(r?.txnUpdate ?? r?.updateTime ?? r?.updatedTime ?? r?.settleTime ?? r?.txnCreate ?? 0);
      const current = merged.get(k);
      if (preferRecord(current, r, typeIndex, updatedAt)) merged.set(k, { row: r, sourcePriority: typeIndex, updatedAt });
    }
  });
  if (!ok && lastError) throw lastError;
  return [...merged.values()].map(({ row }) => row).filter((row) => !isLateSettlementRecord(row));
}

/**
 * Bybit's daily clearing re-sends every earlier purchase as a settlement
 * record (side 3) with new ids and a new time. It is the same purchase that
 * was already recorded at authorisation, so it is never ingested or shown.
 */
export function isLateSettlementRecord(row: any): boolean {
  return SETTLEMENT_COPY_SIDES.has(String(row?.side ?? ""));
}

/**
 * Storage key of ONE raw Bybit record (not of a purchase).
 * Raw authorisation and settlement records are kept side by side for auditing;
 * deciding that two records are the SAME purchase is the job of
 * `getCanonicalTransactionIdentity` in ./bybit-spend, which every total uses.
 */
function cardRowKey(t: any) {
  return String(
    t?.txnId
      ?? t?.orderNo
      ?? [t?.txnCreate, t?.merchName, t?.pan4, t?.side, t?.basicAmount ?? t?.transactionAmount].join("-"),
  );
}

/** Canonical purchase identity of a raw provider row (shared engine, stored for audit). */
function canonicalIdOfRaw(t: any) {
  return getCanonicalTransactionIdentity({
    txnId: String(t?.txnId ?? t?.transactionId ?? t?.id ?? ""),
    amount: num(t?.basicAmount ?? t?.transactionAmount),
    time: Number(t?.txnCreate ?? 0),
    detail: {
      paymentId: t?.paymentId,
      orderNo: t?.orderNo,
      orderId: t?.orderId,
      referenceId: t?.referenceId,
      refId: t?.refId,
      merchName: t?.merchName,
    },
  });
}


/** Bybit Card expects POST filters and pagination in the signed JSON body. */
async function callCardPage(params: Record<string, unknown>, creds: Creds, attempts = 4, timeoutMs = 12_000) {
  providerRate.checkCard(creds.key);
  const clean = Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ""),
  );
  const body = JSON.stringify(clean);
  let lastErr = "";
  for (let attempt = 0; attempt < attempts; attempt++) {
    providerRate.checkIp();
    const ts = Date.now().toString();
    const sign = createHmac("sha256", creds.secret)
      .update(ts + creds.key + RECV + body)
      .digest("hex");
    const res = await fetch(`${BASE}${CARD_PATH}`, {
      method: "POST",
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        "X-BAPI-API-KEY": creds.key,
        "X-BAPI-TIMESTAMP": ts,
        "X-BAPI-RECV-WINDOW": RECV,
        "X-BAPI-SIGN": sign,
        "X-BAPI-SIGN-TYPE": "2",
        "Content-Type": "application/json",
      },
      body,
    });
    const text = await res.text();
    providerRate.ipResponse(res.status, text);
    if (res.status === 429) providerRate.cardLimited(creds.key, res.headers.get("X-Bapi-Limit-Reset-Timestamp"));
    if (!res.ok) throw new Error(`Bybit HTTP ${res.status}`);
    const json = JSON.parse(text) as { retCode?: number; retMsg?: string; result?: any };
    if (json.retCode === 0) return { ...(json.result ?? {}), data: (json.result?.data ?? []).map((row: any) => ({ ...row, __observedAt: new Date(Number(ts)).toISOString() })) };
    // 10006 = rate limited: back off and retry
    if (json.retCode === 10006) {
      lastErr = json.retMsg ?? "rate limited";
      if (attempt + 1 >= attempts) {
        providerRate.cardLimited(creds.key, res.headers.get("X-Bapi-Limit-Reset-Timestamp"));
        break;
      }
      await sleep(1200 * (attempt + 1));
      continue;
    }
    throw new Error(`Bybit ${json.retCode ?? "UNKNOWN"}: ${json.retMsg ?? "Unknown error"}`);
  }
  throw new Error(`Bybit rate limited: ${lastErr}`);
}

/** Same record from two query types: keep the more final state, then the higher type, then the newer. */
function preferRecord(
  current: { row: any; sourcePriority: number; updatedAt: number } | undefined,
  r: any,
  typeIndex: number,
  updatedAt: number,
) {
  if (!current) return true;
  const a = cardRecordRank(r);
  const b = cardRecordRank(current.row);
  if (a !== b) return a > b;
  return typeIndex > current.sourcePriority || (typeIndex === current.sourcePriority && updatedAt > current.updatedAt);
}

/** Fetch every card record ever recorded on the account, for every Bybit query type. */
async function fetchCardPages(maxRows: number, creds: Creds, sinceMs?: number, budgetMs = 20_000): Promise<any[]> {
  const merged = new Map<string, { row: any; sourcePriority: number; updatedAt: number }>();
  const pageSize = 100; // Bybit caps this endpoint at 100 per page (larger values silently return 10)
  const maxPages = Math.max(1, Math.ceil(maxRows / pageSize));
  // Wall-clock budget: an unbounded page walk could keep one request busy for
  // minutes and starve every other visitor of the same worker.
  const deadline = Date.now() + budgetMs;
  let successfulTypes = 0;
  let lastError: unknown;

  // Walk REFUND first, then FINANCIAL, then AUTH. The time budget used to run
  // out inside the long AUTH walk, so reversals («معكوسة») were never read and
  // the stale authorisation snapshot stayed "success". Priority stays by type.
  const order = [...CARD_QUERY_TYPES.entries()].reverse();
  for (const [typeIndex, type] of order) {
    if (Date.now() > deadline) break;
    try {
      successfulTypes++;
      for (let page = 1; page <= maxPages && Date.now() < deadline; page++) {

        const result = await callCardPage({
          limit: pageSize,
          page,
          type,
        }, creds);
        const rows = Array.isArray(result?.data) ? result.data : [];
        for (const r of rows) {
          const k = cardRowKey(r);
          const updatedAt = Number(r?.txnUpdate ?? r?.updateTime ?? r?.updatedTime ?? r?.settleTime ?? r?.txnCreate ?? 0);
          const current = merged.get(k);
          // The same transaction can be returned by AUTH first and FINANCIAL
          // later. Keep the provider's later/more final record instead of
          // freezing the initial authorisation (usually pending).
          if (preferRecord(current, r, typeIndex, updatedAt)) {
            merged.set(k, { row: r, sourcePriority: typeIndex, updatedAt });
          }
        }
        const totalCount = Number(result?.totalCount ?? 0);
        const pageNo = Number(result?.pageNo ?? page);
        const returnedPageSize = Number(result?.pageSize ?? pageSize);
        const reachedCycleStart =
          sinceMs !== undefined && rows.some((row: any) => Number(row?.txnCreate ?? 0) < sinceMs);
        if (reachedCycleStart) break;
        if (!rows.length || (totalCount > 0 && pageNo * returnedPageSize >= totalCount)) break;
        await sleep(250);
      }
    } catch (error) {
      successfulTypes--;
      lastError = error;
      // A type may be unsupported for this key; keep the successful types, but say so.
      console.warn(`bybit card type ${type} skipped:`, (error as Error)?.message ?? error);
    }
    await sleep(400);
  }

  // Returning [] when every provider request failed made a linked account look
  // as if it genuinely had no transactions and prevented the caller from
  // reporting/retrying the real problem.
  if (!successfulTypes && lastError) throw lastError;

  return [...merged.values()]
    .map(({ row }) => row)
    .filter((row) => !isLateSettlementRecord(row))
    .sort((a, b) => Number(b?.txnCreate ?? 0) - Number(a?.txnCreate ?? 0));
}

async function callCard(limit: number, accountId?: string, creds?: Creds, sinceMs?: number): Promise<any[]> {
  const key = accountId ?? "default";
  const filterRows = (rows: any[]) => {
    const { periodStart, periodEnd } = currentBybitCycle();
    const start = Math.max(periodStart, sinceMs ?? periodStart);
    return rows.filter((row) => Number(row?.txnCreate) >= start && Number(row?.txnCreate) < periodEnd);
  };
  const cached = cardCache.get(key);
  // Short TTL: a settlement can land seconds after its authorisation, and a
  // cached authorisation must never be treated as the final record.
  if (cached && Date.now() - cached.at < 10_000) return filterRows(cached.rows);

  const running = cardInflight.get(key);
  if (running) return running.then(filterRows);
  const p = fetchCardPages(Math.max(limit, 100), creds ?? (await getCreds(accountId)), sinceMs)
    .then((rows) => {
      cardCache.set(key, { at: Date.now(), rows });
      return rows;
    })
    .finally(() => {
      cardInflight.delete(key);
    });
  cardInflight.set(key, p);
  return p.then(filterRows);
}

const STABLES = new Set(["USDT", "USDC", "USD", "DAI", "FDUSD", "TUSD", "BUSD"]);

// "Is this row real spending?" now lives in ./bybit-spend (spendKind/spendUsd)
// so daily spend, monthly spend and per-card spend cannot drift apart, and a
// purchase archived as both an authorisation and a settlement is counted once.


/* The card-limit "reset window" probe used to define a SECOND month start that
 * no caller used. There is now exactly one definition of dayStart/monthStart —
 * `spendWindows()` below (UTC) — shared by dashboard, reports, monthly spend,
 * per-card spend and transaction filters. */



/** Bybit server clock (falls back to local time). */
async function bybitNow(): Promise<number> {
  try {
    const res = await fetch(`${BASE}/v5/market/time`);
    const j: any = await res.json();
    const ms = Number(j?.result?.timeNano ?? 0) / 1e6 || Number(j?.time ?? 0);
    if (ms > 1e12) return ms;
  } catch {
    /* ignore */
  }
  return Date.now();
}


/**
 * Fixed spend cycles, computed independently of each other. UTC only — never a
 * local, device or Cairo timezone, so summer/winter time cannot shift a window:
 *  - daily  : today 00:00 UTC
 *  - monthly: the Bybit cycle from getMonthlySpendPeriod() — it opens on the LAST
 *    calendar day of the month at 00:00 UTC and is half-open
 *    (monthStart <= time < monthEnd). There is no other definition anywhere,
 *    and the monthly transaction cycle uses exactly this window.
 */
export function spendWindows(nowMs: number) {
  const n = new Date(nowMs);
  const DAY = 24 * 3600_000;
  let dayStart = Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate(), 0);
  if (nowMs < dayStart) dayStart -= DAY;


  const { periodStart, periodEnd } = currentBybitCycle(nowMs);

  return { dayStart: Math.max(dayStart, periodStart), monthStart: periodStart, monthEnd: periodEnd };
}


/**
 * Sums the account's own archived transactions for each window separately.
 *
 * Rows are paged (the API caps a response at 1000 rows) and handed to the single
 * shared spend engine in ./bybit-spend, which collapses the authorisation and
 * settlement copies of the same purchase into one entry and reads a
 * USD-denominated amount. That engine — not this loop — decides what counts, so
 * every account and every caller produces the same total.
 */
const SPEND_CACHE_MS = 3_000;
const spendCache = new Map<string, { at: number; value: Promise<Awaited<ReturnType<typeof computeSpendUncached>>> }>();

/**
 * Cached front of {@link computeSpendUncached}: reading a full month of card
 * records per account on every screen refresh made the whole site slow, so
 * identical requests share one result (and one in-flight read) for 30 seconds.
 */
export function computeSpend(
  accountId: string | undefined,
  dayStart: number,
  monthStart: number,
  monthEnd: number = Number.POSITIVE_INFINITY,
) {
  const { periodStart, periodEnd } = currentBybitCycle();
  dayStart = Math.max(dayStart, periodStart);
  monthStart = Math.max(monthStart, periodStart);
  monthEnd = Math.min(monthEnd, periodEnd);
  const key = `${accountId ?? "*"}|${dayStart}|${monthStart}|${monthEnd}`;
  const now = Date.now();
  const hit = spendCache.get(key);
  if (hit && now - hit.at < SPEND_CACHE_MS) return hit.value;
  const value = computeSpendUncached(accountId, dayStart, monthStart, monthEnd);
  spendCache.set(key, { at: now, value });
  value.catch(() => spendCache.delete(key));
  if (spendCache.size > 200) {
    for (const [k, v] of spendCache) if (now - v.at >= SPEND_CACHE_MS) spendCache.delete(k);
  }
  return value;
}

async function computeSpendUncached(
  accountId: string | undefined,
  dayStart: number,
  monthStart: number,
  monthEnd: number = Number.POSITIVE_INFINITY,
) {
  const collected: SpendRow[] = [];

  const seenRows = new Set<string>();
  try {
    const db = await admin();
    const from = Math.min(dayStart, monthStart);
    const CHUNK = 1000;
    for (let offset = 0; offset < 200_000; offset += CHUNK) {
      let query = (db as any)
        .from("bybit_card_txns")
        .select("txn_id, account_id, created_at, confirmed_at, amount, currency, txn_time, status, txn_type, pan4, merchant, detail")
        .gte("txn_time", from)
        .or(SETTLEMENT_COPY_FILTER)
        .order("txn_time", { ascending: false })
        .order("txn_id", { ascending: true })
        .range(offset, offset + CHUNK - 1);
      if (accountId) query = query.eq("account_id", accountId);
      const { data } = await query;
      const rows: any[] = data ?? [];
      for (const row of rows) {
        // Guards against a row appearing in two pages when the archive grows
        // between requests; the spend engine de-duplicates purchases separately.
        const rowKey = `${row.account_id ?? ""}|${row.txn_id ?? ""}|${row.txn_time ?? ""}`;
        if (seenRows.has(rowKey)) continue;
        seenRows.add(rowKey);
        if (isCardReversalEvent(row.detail?.side || row.txn_type) || archivedCardReadable(row)) collected.push(row);
      }
      if (rows.length < CHUNK) break;
    }
  } catch {
    /* balances should still render if the archive is temporarily unavailable */
  }

  const engineRows: SpendRow[] = collected.map((row: any) => ({
    scope: row.account_id ?? "",
    txnId: String(row.txn_id ?? ""),
    amount: num(row.amount),
    time: Number(row.txn_time ?? 0),
    status: row.detail?.projectedStatus ?? row.status,
    type: row.txn_type,
    currency: row.currency,
    pan4: row.pan4,
    merchant: row.merchant,
    detail: (row.detail ?? {}) as Record<string, unknown>,
  }));

  const totals = sumSpend(engineRows, dayStart, monthStart, monthEnd);

  // Opt-in audit trail (BYBIT_SPEND_AUDIT=1): raw rows → canonical transactions
  // → counted spend. Ids/amounts/statuses only, never credentials.
  if (process.env["BYBIT_SPEND_AUDIT"] === "1") {
    const audit = auditSpend(engineRows, dayStart, monthStart, monthEnd);
    console.log(
      "[bybit-spend audit]",
      JSON.stringify({
        account: accountId ?? "all",
        rawRows: engineRows.length,
        canonical: audit.canonicalCount,
        excluded: audit.excludedCount,
        counted: totals.countedTxns,
        skippedNonUsd: totals.skippedNonUsd,
        monthSpend: totals.monthSpend,
        daySpend: totals.daySpend,
        sample: audit.entries.slice(0, 25),
      }),
    );
  }

  return {
    daySpend: totals.daySpend,
    monthSpend: totals.monthSpend,
    dayFees: totals.dayFees,
    monthFees: totals.monthFees,
    txnCount: totals.countedTxns,
    lastTxnTime: totals.lastTxnTime,
    skippedNonUsd: totals.skippedNonUsd,
  };
}



async function spotPrices(): Promise<Record<string, number>> {
  try {
    const res = await fetch(`${BASE}/v5/market/tickers?category=spot`);
    const json: any = await res.json();
    const out: Record<string, number> = {};
    for (const t of json?.result?.list ?? []) {
      const sym = String(t?.symbol ?? "");
      if (!sym.endsWith("USDT")) continue;
      out[sym.slice(0, -4)] = Number(t?.lastPrice ?? 0) || 0;
    }
    return out;
  } catch {
    return {};
  }
}

export async function fetchOverview(accountId?: string) {
  // Keep the overview lightweight: card history is served from the database
  // in its own tab and must never hold up the account summary.
  const [unified, funding, prices] = await heavyOnce(`overview-assets:${accountId ?? "default"}`, 60_000, async () => {
    const creds = await getCreds(accountId);
    return Promise.allSettled([
    call("GET", "/v5/account/wallet-balance", { accountType: "UNIFIED" }, creds),
    call("GET", "/v5/asset/transfer/query-account-coins-balance", { accountType: "FUND" }, creds),
    spotPrices(),
    ]);
  });

  const coins: Array<{ coin: string; balance: number; usd: number }> = [];
  const priceMap: Record<string, number> = prices.status === "fulfilled" ? prices.value : {};
  const usdOf = (coin: string, bal: number, given: number) => {
    if (given) return given;
    const c = String(coin ?? "").toUpperCase();
    if (STABLES.has(c)) return bal;
    return bal * (priceMap[c] ?? 0);
  };

  let total = 0;
  if (unified.status === "fulfilled") {
    const acct = unified.value?.list?.[0];
    total += num(acct?.totalEquity);
    for (const c of acct?.coin ?? []) {
      const bal = num(c.walletBalance);
      if (!bal) continue;
      coins.push({ coin: c.coin, balance: bal, usd: usdOf(c.coin, bal, num(c.usdValue)) });
    }
  }
  if (funding.status === "fulfilled") {
    for (const c of funding.value?.balance ?? []) {
      const bal = num(c.walletBalance);
      if (!bal) continue;
      const usd = usdOf(c.coin, bal, 0);
      total += usd;
      coins.push({ coin: c.coin, balance: bal, usd });
    }
  }

  // Spending is always computed from the archived transactions of THIS account,
  // independently for the daily and the monthly window. Limits returned by
  // Bybit are never used as a source for spending.
  const { dayStart, monthStart, monthEnd } = spendWindows(await bybitNow().catch(() => Date.now()));
  const archivedSpend = await computeSpend(accountId, dayStart, monthStart, monthEnd);
  const daySpend = archivedSpend.daySpend;

  return {
    totalUsd: total,
    monthSpend: archivedSpend.monthSpend,
    daySpend,
    monthFees: archivedSpend.monthFees,
    dayFees: archivedSpend.dayFees,
    dayStart,
    monthStart,
    monthEnd,

    txnCount: archivedSpend.txnCount,
    lastTxnTime: archivedSpend.lastTxnTime,
    // Purchases whose amount Bybit reported in a non-USD currency: reported, so
    // they are never silently summed as dollars.
    skippedNonUsd: archivedSpend.skippedNonUsd,

    coins: coins.sort((a, b) => b.usd - a.usd).slice(0, 12),
    errors: [unified, funding]
      .filter((r): r is PromiseRejectedResult => r.status === "rejected")
      .map((r) => String(r.reason?.message ?? r.reason)),
  };
}

export type CardTxn = {
  id: string;
  merchant: string;
  amount: number;
  currency: string;
  status: "success" | "failed" | "refund" | "pending" | "review";
  time: number;
  pan4: string;
  type: string;
  detail: Record<string, string | number | null>;
  /** Bybit «معكوسة» (voided authorisation / hung retry): shown as failed, hidden from employees. */
  reversed?: boolean;
};

function sanitize(o: Record<string, unknown>): Record<string, string | number | null> {
  const out: Record<string, string | number | null> = {};
  for (const [k, v] of Object.entries(o)) {
    if (v === null || v === undefined) out[k] = null;
    else if (typeof v === "number" || typeof v === "string") out[k] = v;
    else out[k] = String(v);
  }
  return out;
}

/** First non-empty value among the given raw keys, otherwise null. */
function pick(t: any, keys: string[]): string | number | null {
  for (const k of keys) {
    const v = t?.[k];
    if (v === null || v === undefined || v === "") continue;
    if (typeof v === "number" || typeof v === "string") return v;
    return JSON.stringify(v);
  }
  return null;
}

/**
 * Full transaction stage, derived ONLY from values the provider returned.
 * Never inferred when the provider gives nothing.
 */
function stageOf(t: any): string | null {
  const explicit = pick(t, ["eventCode", "transactionEventCode", "txnEventCode", "transactionType", "txnType"]);
  if (explicit !== null) return String(explicit);
  if (String(t?.side ?? "") === "2") return "AUTH_REVERSAL";
  const ts = String(t?.tradeStatus ?? t?.status ?? "");
  // Official tradeStatus: 0 In_Progress, 1 Completed, 2 Declined, 3 Reversal.
  // "4"/"5" only appear in rows archived by older code.
  const map: Record<string, string> = {
    "0": "PENDING",
    "1": "COMPLETED",
    "2": "DECLINED",
    "3": "REVERSED",
    "4": "REVERSED",
    "5": "REFUNDED",
  };
  return map[ts] ?? null;
}

function mapCardTxn(t: any): CardTxn {
    const side = String(t.side ?? "");
    // Shared rule (bybit-spend.cardRecordOutcome). A reversed («معكوسة»)
    // authorisation was never charged, so it is stored as "failed" and never
    // counts as a purchase — it used to fall through to "success".
    const outcome = cardRecordOutcome(t.tradeStatus ?? t.status, side, cryptoSoldOf(t));
    const status: CardTxn["status"] =
      outcome === "refund" ? "refund" : outcome === "ok" ? "success" : "failed";


    return {
      id: cardRowKey(t),
      merchant: String(t.merchName ?? "—"),
      amount: num(t.basicAmount ?? t.transactionAmount),
      currency: String(t.basicCurrency ?? t.transactionCurrency ?? "USD"),
      status,
      reversed: outcome === "reversed" || undefined,
      time: Number(t.txnCreate ?? 0),
      pan4: String(t.pan4 ?? ""),
      type: side,
      detail: sanitize({
        // ---- core identifiers ----
        observedAt: t.__observedAt ?? null,
        txnId: pick(t, ["txnId", "transactionId", "id"]),
        // Purchase identity shared by the authorisation and settlement copies;
        // stored so audits can see exactly how a purchase was collapsed.
        canonicalId: canonicalIdOfRaw(t),

        orderId: pick(t, ["orderNo", "orderId", "referenceId", "refId"]),
        orderNo: t.orderNo ?? null,
        paymentId: pick(t, ["paymentId"]),
        authCode: pick(t, ["authCode", "authorizationCode"]),
        // ---- status ----
        stage: stageOf(t),
        eventCode: pick(t, ["eventCode", "transactionEventCode", "txnEventCode"]),
        tradeStatus: t.tradeStatus ?? t.status ?? null,
        cryptoSold: t.cryptoSold ?? null,
        side: t.side ?? null,
        createdAt: pick(t, ["txnCreate", "createTime", "createdTime"]),
        updatedAt: pick(t, ["txnUpdate", "updateTime", "updatedTime", "settleTime"]),
        // ---- amounts & fees ----
        transactionAmount: t.transactionAmount ?? null,
        transactionCurrency: t.transactionCurrency ?? null,
        basicAmount: t.basicAmount ?? null,
        basicCurrency: t.basicCurrency ?? null,
        localAmount: t.localAmount ?? t.originalAmount ?? null,
        localCurrency: t.localCurrency ?? t.originalCurrency ?? null,
        grossAmount: pick(t, ["grossAmount", "totalAmount"]),
        netAmount: pick(t, ["netAmount", "settleAmount"]),
        // Bybit's own USD valuation of a foreign-currency purchase, kept verbatim
        // so spend never needs an exchange rate of our own.
        settleAmount: pick(t, ["settleAmount", "settlementAmount"]),
        settleCurrency: pick(t, ["settleCurrency", "settlementCurrency"]),
        usdAmount: pick(t, ["usdAmount", "amountUsd", "usdValue", "convertUsdAmount"]),
        // Fees exactly as the source account returns them (no math, no fallbacks).
        totalFees: pick(t, ["totalFees"]),
        foreignTransactionFee: pick(t, ["foreignTransactionFee", "foreignTxnFee"]),
        interchangeFee: pick(t, ["interchangeFee"]),
        withdrawalFee: pick(t, ["withdrawalFee"]),
        fxPad: pick(t, ["fxPad"]),
        feeAmount: pick(t, ["totalFees", "feeAmount", "fee", "handlingFee"]),
        feeCurrency: pick(t, ["feeCurrency", "foreignTxnFeeCurrency"]),
        tax: pick(t, ["tax", "taxAmount"]),
        shipping: pick(t, ["shipping", "shippingAmount"]),
        paidWithCrypto: t.cryptoAmount ?? null,
        paidWithFiat: t.fiatAmount ?? null,
        protectionEligibility: pick(t, ["protectionEligibility", "protectionEligibilityType"]),
        // ---- processor / decline data ----
        responseCode: pick(t, ["responseCode", "processorResponseCode", "respCode"]),
        avsCode: pick(t, ["avsCode", "avsResponseCode", "avsResult"]),
        cvvCode: pick(t, ["cvvCode", "cvv2Code", "cvvResult"]),
        paymentAdviceCode: pick(t, ["paymentAdviceCode", "adviceCode"]),
        declineCode: pick(t, ["declineCode", "failCode", "rejectCode", "errorCode"]),
        declineReason: pick(t, [
          "declineReason",
          "failReason",
          "rejectReason",
          "reason",
          "statusReason",
          "errorMsg",
          "errorMessage",
          "retMsg",
          "msg",
        ]),
        apiErrorCode: pick(t, ["retCode", "httpCode", "statusCode"]),
        // ---- merchant ----
        merchantName: t.merchName ?? null,
        merchantWebsite: pick(t, ["merchWebsite", "merchUrl", "merchantUrl", "website"]),
        merchantEmail: pick(t, ["merchEmail", "merchantEmail", "supportEmail"]),
        merchantDescription: pick(t, ["merchDesc", "merchantDescription", "description", "remark"]),
        mcc: t.mcc ?? t.merchCategory ?? null,
        merchantLocation: [t.merchCity, t.merchCountry].filter(Boolean).join(", ") || null,
        terminalId: pick(t, ["terminalId", "terminalNo"]),
        storeId: pick(t, ["storeId", "storeNo", "merchId", "merchantId"]),
        // ---- raw provider payload, stored verbatim ----
        raw: JSON.stringify(t),
      }),
    };
}


const MAX_TXNS = 10_000_000;
const PRUNE_TO_DELETE = 3_000_000;

function sameStoredValue(a: unknown, b: unknown): boolean {
  if (a == null && b == null) return true;
  if (a == null || b == null) return false;
  const sa = String(a), sb = String(b);
  if (sa === sb) return true;
  // Postgres returns "…+00:00" / numeric text; the client sends ISO "…Z" / numbers.
  const isTs = (s: string) => /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(s);
  if (isTs(sa) && isTs(sb)) {
    const ta = Date.parse(sa.replace(" ", "T")), tb = Date.parse(sb.replace(" ", "T"));
    if (Number.isFinite(ta) && ta === tb) return true;
  }
  const na = Number(sa), nb = Number(sb);
  if (sa.trim() !== "" && sb.trim() !== "" && Number.isFinite(na) && na === nb) return true;
  return false;
}
const detailText = (v: unknown) => v == null ? null : String(v);

/**
 * Persist fetched rows. Only transactions of the CURRENT monthly cycle are
 * archived: anything older than the cycle start (00:00 UTC of the last day of
 * the month) belongs to a closed cycle and is never stored again.
 */
async function persistCardTxns(rows: CardTxn[], accountId: string, assign = true, guard: LeaseGuard = () => undefined): Promise<string[]> {
  if (!accountId) throw new Error("bybit_account_required");
  if (!rows.length) return [];
  try {
    const supabaseAdmin = await admin();
    // Shared floor: cycle start, durable fresh-start fence and the moment this
    // account was linked, so Bybit's older history can never be recorded.
    const { loadIngestFloors } = await import("./bybit-ingest-floor.server");
    const ingestStart = (await loadIngestFloors(supabaseAdmin, [accountId])).get(accountId) ?? Number.POSITIVE_INFINITY;
    let payload: any[] = rows
      .filter((r) => Number(r.time ?? 0) >= ingestStart)
      .map((r) => ({
        txn_id: r.id,
        account_id: accountId,
        merchant: r.merchant,
        amount: r.amount,
        currency: r.currency,
        status: r.status,
        txn_time: r.time,
        pan4: r.pan4,
        txn_type: r.type,
        detail: r.detail,
    }));
    if (!payload.length) return [];

    // The database owns first_seen, ordering, confirmation and reconciliation.
    // No legacy upsert fallback: missing migration must fail closed.
    const observed = payload.map((r) => ({ ...r, observed_at: r.detail?.observedAt }));
    guard();
    const { error } = await (supabaseAdmin as any).rpc("bybit_ingest_confirmed", {
      p_account: accountId, p_rows: observed,
    });
    if (error) throw new Error(`confirmation ingest failed: ${error.message}`);
    guard();
    if (accountId) {
      await mirrorStoredCardRows(supabaseAdmin, accountId, payload.map((r) => r.txn_id),
        (ledger) => upsertLedger(ledger, assign, guard));
      // Ingest reconciles dirty IDs and older affected candidates atomically.
      // The ledger trigger projects newly mirrored rows; no second account scan.
    }
    spendCache.clear();
    return [];
  } catch (e) {
    console.error("bybit_card_txns persist failed");
    throw e;
  }

}


/**
 * Full archive read, server-side only (per-card spend aggregation).
 * Never returned to the browser: the whole archive is too large for one
 * response, which is why the visible table pages through it instead.
 */
async function storedCardTxns(limit: number, accountId?: string): Promise<CardTxn[]> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const CHUNK = 1000;
    const BATCH = 3; // fewer parallel database reads per request keeps the worker responsive
    const { periodStart, periodEnd } = currentBybitCycle();
    const data: any[] = [];
    for (let base = 0; base < limit; base += CHUNK * BATCH) {
      const requests: any[] = [];
      for (let i = 0; i < BATCH; i++) {
        const from = base + i * CHUNK;
        let query = (supabaseAdmin as any)
          .from("bybit_card_txns")
          .select("txn_id, account_id, created_at, confirmed_at, merchant, amount, currency, status, txn_time, pan4, txn_type, detail")
          .gte("txn_time", periodStart)
          .lt("txn_time", periodEnd)
          .or(SETTLEMENT_COPY_FILTER);
        if (accountId) query = query.eq("account_id", accountId);
        requests.push(query.order("txn_time", { ascending: false }).range(from, from + CHUNK - 1));
      }
      const chunks = await Promise.all(requests);
      const rows = chunks.flatMap(({ data: chunk }: any) => chunk ?? []);
      data.push(...rows);
      if (rows.length < CHUNK * BATCH) break;
    }
    const eligible = data.filter((r: any) => isCardReversalEvent(r.detail?.side || r.txn_type) || archivedCardReadable(r));
    return markHangVoided(eligible.map(mapStoredRow), eligible.map((r: any) => r.account_id ?? ""));
  } catch {
    return [];
  }
}

/** Maps one archived row to the shape the UI reads. */
export function mapStoredRow(r: any): CardTxn {
  const detail = (r.detail ?? {}) as Record<string, string | number | null>;
  const side = String(detail.side ?? r.txn_type ?? "");
  const linked = durableCardReversal(detail);
  const outcome = linked ? "reversed" : cardRecordOutcome(detail.tradeStatus, side, cryptoSoldOf(detail));
  // Bybit's own raw status wins whenever it says refund / reversed / failed:
  // older rows were stored as "success" while Bybit had reversed them.
  const stored: CardTxn["status"] | null =
    r.status === "success" || r.status === "failed" || r.status === "refund" ? r.status : null;
  const status: CardTxn["status"] =
    outcome === "refund"
      ? "refund"
      : outcome === "reversed" || outcome === "failed"
        ? "failed"
        : legacyReversalUnproven(detail) || detail.reconciliationState === "needs_review" ? "review" : (stored ?? "success");




  return {
    id: r.txn_id,
    merchant: r.merchant ?? "—",
    amount: num(r.amount),
    currency: r.currency ?? "USD",
    status,
    time: Number(r.txn_time ?? 0),
    pan4: r.pan4 ?? "",
    type: r.txn_type ?? "",
    detail,
    reversed: outcome === "reversed" || (!legacyReversalUnproven(detail) && r.status === "reversed"),
  };
}

export type CardTxnPage = {
  rows: CardTxn[];
  total: number;
  counts: Record<"all" | "success" | "failed" | "refund" | "review", number>;
};

/**
 * One page of the archive, filtered and counted in the database.
 * The whole archive is far too large to ship in a single response — that is why
 * the table reads it page by page instead of loading every stored row at once.
 */
export async function fetchCardTxnsPage(opts: {
  accountId?: string;
  status?: "all" | "success" | "failed" | "refund" | "review";
  page?: number;
  pageSize?: number;
  /** Employees never see reversed («معكوسة») attempts. */
  hideReversed?: boolean;
}): Promise<CardTxnPage> {
  const supabaseAdmin = await admin();
  const status = opts.status ?? "all";
  const pageSize = Math.min(Math.max(opts.pageSize ?? 150, 10), 500);
  const page = Math.max(opts.page ?? 1, 1);
  const from = (page - 1) * pageSize;
  const { periodStart, periodEnd } = currentCycleForRead();

  // The filter, the count and the page all come from ONE classification
  // (mapStoredRow + markHangVoided + cardPurchaseGroup), so a row shown as
  // «فاشلة» can never be counted under «المشتريات الناجحة» or vice versa.
  // A light projection of the cycle is classified first; only the page's
  // rows are then read in full.
  const light = await lightCycleRows(supabaseAdmin, opts.accountId, periodStart, periodEnd);
  let classified = light.filter((r) => r.readable && !isCardReversalEvent(r.t.detail?.side || r.t.type))
    .map((r) => ({ r, group: cardPurchaseGroup(r.t) }));
  if (opts.hideReversed) classified = classified.filter((x) => !x.r.t.reversed);
  const matching = classified.filter((x) => cardFilterMatches(status, x.group));
  const total = matching.length;
  const counts = { all: classified.length, success: 0, failed: 0, refund: 0, review: 0 };
  for (const x of classified) counts[x.group]++;
  const slice = matching.slice(from, from + pageSize);

  const full = new Map<string, any>();
  const ids = [...new Set(slice.map((x) => x.r.txn_id))];
  for (let i = 0; i < ids.length; i += 200) {
    let q = (supabaseAdmin as any)
      .from("bybit_card_txns")
      .select("txn_id, account_id, created_at, confirmed_at, merchant, amount, currency, status, txn_time, pan4, txn_type, detail")
      .in("txn_id", ids.slice(i, i + 200));
    if (opts.accountId) q = q.eq("account_id", opts.accountId);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    for (const r of data ?? []) full.set(`${r.account_id ?? ""}|${r.txn_id}`, r);
  }
  const rows: CardTxn[] = slice.map(({ r, group }) => {
    const f = full.get(`${r.account_id ?? ""}|${r.txn_id}`);
    const base = f ? mapStoredRow(f) : r.t;
    // Status/reversed come from the same classification used by the filter.
    void group;
    return { ...base, status: r.t.status, reversed: r.t.reversed };
  });
  return { rows, total, counts };
}

function currentCycleForRead() {
  return currentBybitCycle();
}

/** Light projection of one cycle (no raw blob), classified like the full rows. */
async function lightCycleRows(db: any, accountId: string | undefined, periodStart: number, periodEnd: number) {
  const CHUNK = 1000;
  const data: any[] = [];
  for (let from = 0; from < 200_000; from += CHUNK) {
    let q = db
      .from("bybit_card_txns")
      .select(
        "txn_id, account_id, created_at, confirmed_at, merchant, amount, currency, status, txn_time, pan4, txn_type, " +
          "tradeStatus:detail->>tradeStatus, side:detail->>side, cryptoSold:detail->>cryptoSold, " +
          "linkedBy:detail->>linkedBy, linkedReversal:detail->>linkedReversal, projectedStatus:detail->>projectedStatus, confirmationState:detail->>confirmationState, reconciliationState:detail->>reconciliationState, resolutionTarget:detail->>resolutionTarget, orderNo:detail->>orderNo, orderId:detail->>orderId, dTxnId:detail->>txnId",
      )
      .gte("txn_time", periodStart)
      .lt("txn_time", periodEnd)
      .or(SETTLEMENT_COPY_FILTER);
    if (accountId) q = q.eq("account_id", accountId);
    const { data: chunk, error } = await q
      .order("txn_time", { ascending: false })
      .order("txn_id", { ascending: true })
      .range(from, from + CHUNK - 1);
    if (error) throw new Error(error.message);
    data.push(...(chunk ?? []));
    if ((chunk ?? []).length < CHUNK) break;
  }
  const mapped = data.map((r: any) =>
    mapStoredRow({
      ...r,
      detail: {
        tradeStatus: r.tradeStatus ?? null,
        side: r.side ?? null,
        cryptoSold: r.cryptoSold ?? null,
        confirmationState: cardConfirmed(r) ? "confirmed" : legacyCardReadable({ ...r, detail: { confirmationState: r.confirmationState } }) ? null : "waiting",
        projectedStatus: r.projectedStatus ?? null,
        reconciliationState: r.reconciliationState ?? null,
        resolutionTarget: r.resolutionTarget ?? null,
        linkedReversal: r.linkedReversal ?? null,
        linkedBy: r.linkedBy ?? null,
        orderNo: r.orderNo ?? null,
        orderId: r.orderId ?? null,
        txnId: r.dTxnId ?? null,
      },
    }),
  );
  const marked = markHangVoided(mapped, data.map((r: any) => r.account_id ?? ""));
  return marked.map((t, i) => ({ txn_id: String(data[i].txn_id), account_id: data[i].account_id ?? null, t,
    readable: archivedCardReadable({ ...data[i], detail: { confirmationState: data[i].confirmationState } }),
  }));
}

export async function fetchCardTxnsLive(opts: {
  accountId?: string;
  status?: "all" | "success" | "failed" | "refund" | "review";
  page?: number;
  pageSize?: number;
  hideReversed?: boolean;
}): Promise<CardTxnPage> {
  const status = opts.status ?? "all";
  const pageSize = Math.min(Math.max(opts.pageSize ?? 150, 10), 500);
  const page = Math.max(opts.page ?? 1, 1);

  // Compatibility entry point: all ingestion shares the scheduler's DB lease.
  await syncAllRecent();
  // Never return the uncensored provider response, including archive/API failure.
  return fetchCardTxnsPage({ ...opts, status, pageSize, page });
}

/** Sync recent records and one resumable historical chunk outside the visible read. */
export async function syncCardTxns(accountId?: string): Promise<{ added: number; backfillDone: boolean }> {
  const recent = await syncAllRecent(accountId);
  runDeepSyncIfDue();
  return { added: recent.saved, backfillDone: false };
}

/** Runs the same sync for every linked Bybit account. */
export async function syncAllCardTxns(): Promise<{ added: number; accounts: number }> {
  // One full sync at a time, at most once every 30s: several admin screens used
  // to launch a full multi-account sync each, which overloaded the server.
  return heavyOnce("sync:all", 8_000, async () => {
    // Purge first, before any provider network calls. This guarantees that merely
    // opening the central ledger removes closed-cycle rows immediately even when
    // Bybit is slow or unavailable.
    // Keep historical evidence. All reads/ingestion already enforce cycle cutoff.
    const accounts = await listAccounts();
    // Sequential: parallel account syncs multiplied both provider rate limits
    // and worker load.
    let added = 0;
    for (const a of accounts) {
      try {
        if (!(await bybitConfigured(a.id))) continue;
        const res = await syncCardTxns(a.id);
        added += res.added;
      } catch {
        /* حساب واحد يفشل لا يوقف الباقي */
      }
    }
    return { added, accounts: accounts.length };
  });
}



/* ---------- resumable deep backfill (back to account creation) ---------- */

type BackfillCursor = { version: number; typeIndex: number; page: number; done: boolean };
// Version 5 restarts cursors that may have been marked complete while the UI
// only executed one historical chunk. The new client keeps requesting chunks
// until this cursor reaches the oldest page for every transaction type.
const BACKFILL_VERSION = 6; // 6: query types changed to the documented *_ALL / *_REVERSAL set
// No page cap: pagination continues until Bybit reports the last (oldest) page.
// A wall-clock budget only decides when to pause and resume from the cursor.
const BACKFILL_BUDGET_MS = 20_000;



async function readCursor(key: string): Promise<BackfillCursor> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await (supabaseAdmin as any)
      .from("site_settings")
      .select("value")
      .eq("key", `bybit_backfill:${key}`)
      .maybeSingle();
    const v = data?.value ?? {};
    // Version 1 used JSON-body filters that Bybit ignored, so its cursors
    // cannot prove that financial/refund history was actually archived.
    if (Number(v.version ?? 0) !== BACKFILL_VERSION) {
      // Older cursors may have stopped early, so restart from the first page to
      // guarantee everything back to account creation is archived.
      return { version: BACKFILL_VERSION, typeIndex: 0, page: 1, done: false };
    }
    return {
      version: BACKFILL_VERSION,
      typeIndex: Number(v.typeIndex ?? 0),
      page: Math.max(1, Number(v.page ?? 1)),
      done: Boolean(v.done),
    };
  } catch {
    return { version: BACKFILL_VERSION, typeIndex: 0, page: 1, done: false };
  }
}

async function writeCursor(key: string, cursor: BackfillCursor) {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await (supabaseAdmin as any)
      .from("site_settings")
      .upsert({ key: `bybit_backfill:${key}`, value: cursor as any }, { onConflict: "key" });
  } catch {
    /* best effort */
  }
}

/**
 * Walks a bounded slice of the historical card pages, persists it, and stores a
 * cursor so the next request resumes where this one stopped — until every page
 * back to account creation has been archived.
 */
async function backfillChunk(
  accountId: string | undefined,
  creds: Creds,
): Promise<{ rows: CardTxn[]; done: boolean }> {
  // Monthly cycles: history before the current cycle start is no longer kept,
  // so walking Bybit back to account creation would only re-fetch rows that
  // persistCardTxns drops again. The deep backfill is therefore disabled.
  void accountId;
  void creds;
  return { rows: [], done: true };
}

/** Kept for reference only; no longer part of any sync path. */
async function backfillChunkLegacy(
  accountId: string | undefined,
  creds: Creds,
): Promise<{ rows: CardTxn[]; done: boolean }> {
  const key = accountId ?? "default";
  const cursor = await readCursor(key);
  if (cursor.done) return { rows: [], done: true };



  const collected: any[] = [];
  let { typeIndex, page } = cursor;
  const deadline = Date.now() + BACKFILL_BUDGET_MS;

  try {
    while (typeIndex < CARD_QUERY_TYPES.length && Date.now() < deadline) {
      let result: any;
      try {
        result = await callCardPage({ limit: 100, page, type: CARD_QUERY_TYPES[typeIndex] }, creds);
      } catch (e) {
        if (!isUnsupportedCardTypeError(e)) throw e;
        // Rejected type: move on so the cursor never sticks on it forever.
        console.warn(`bybit backfill type ${CARD_QUERY_TYPES[typeIndex]} skipped:`, (e as Error)?.message);
        typeIndex++;
        page = 1;
        continue;
      }
      const rows = Array.isArray(result?.data) ? result.data : [];
      collected.push(...rows);


      const totalCount = Number(result?.totalCount ?? 0);
      const pageSize = Number(result?.pageSize ?? 100);
      const exhausted = !rows.length || (totalCount > 0 && page * pageSize >= totalCount);
      if (exhausted) {
        typeIndex++;
        page = 1;
      } else {
        page++;
      }
      await sleep(120);
    }
  } catch {
    /* keep whatever this chunk managed to read; retry from the cursor later */
  }

  const mapped = collected.map(mapCardTxn);
  // This legacy path must never ingest into an unowned/global account.
  if (!accountId) throw new Error("bybit_account_required");
  for (let i = 0; i < mapped.length; i += 500) {
    await persistCardTxns(mapped.slice(i, i + 500), accountId);
  }
  const done = typeIndex >= CARD_QUERY_TYPES.length;
  await writeCursor(key, { version: BACKFILL_VERSION, typeIndex, page, done });
  return { rows: mapped, done };
}

export type AssetRow = {
  id: string;
  coin: string;
  chain: string;
  amount: number;
  fee: number;
  status: string;
  time: number;
  address: string;
  direction: "in" | "out";
};

export type P2PRow = {
  id: string;
  side: "buy" | "sell";
  coin: string;
  fiat: string;
  amount: number;
  quantity: number;
  price: number;
  status: string;
  counterparty: string;
  time: number;
};

const p2pStatus = (s: unknown) => {
  const v = Number(s ?? 0);
  if (v === 50) return "اكتملت";
  if (v === 40 || v === 80) return "ملغاة";
  if (v === 70) return "فشل الدفع";
  if (v === 30 || v === 100) return "قيد الاعتراض";
  if (v === 10) return "بانتظار الدفع";
  if (v === 20) return "بانتظار التحرير";
  if (v === 60) return "جارٍ الدفع";
  return "قيد التنفيذ";
};

/** Live provider rows shown on screen obey the same floor as saved rows:
 * nothing from before this account was linked is ever displayed. */
async function sinceLinked<T extends { time: number }>(rows: T[], accountId?: string): Promise<T[]> {
  const inCycle = currentBybitRows(rows);
  if (!accountId || !inCycle.length) return inCycle;
  const { loadIngestFloors } = await import("./bybit-ingest-floor.server");
  const floor = (await loadIngestFloors(await admin(), [accountId])).get(accountId) ?? Number.POSITIVE_INFINITY;
  return inCycle.filter((row) => row.time >= floor);
}

export async function fetchP2P(accountId?: string): Promise<P2PRow[]> {
  const creds = await getCreds(accountId);
  const out: P2PRow[] = [];
  for (let page = 1; page <= 5; page++) {
    let result: any;
    try {
      result = await call("POST", "/v5/p2p/order/simplifyList", { page, size: 30 }, creds);
    } catch (e) {
      if (page === 1) throw e;
      break;
    }
    const items: any[] = result?.items ?? result?.result ?? [];
    if (!Array.isArray(items) || items.length === 0) break;
    for (const it of items) {
      out.push({
        id: String(it.id ?? it.orderId ?? ""),
        side: Number(it.side) === 1 ? "sell" : "buy",
        coin: String(it.tokenId ?? it.coin ?? ""),
        fiat: String(it.currencyId ?? it.fiat ?? ""),
        amount: num(it.amount),
        quantity: num(it.quantity ?? it.notifyTokenQuantity),
        price: num(it.price),
        status: p2pStatus(it.status),
        counterparty: String(it.targetNickName ?? it.targetUserId ?? ""),
        time: Number(it.createDate ?? it.createTime ?? 0),
      });
    }
    if (items.length < 30) break;
  }
  return (await sinceLinked(out, accountId)).sort((a, b) => b.time - a.time);
}

const wdStatus = (s: unknown) => {
  const v = String(s ?? "").trim().toLowerCase();
  if (v === "success" || v === "3" || v === "completed") return "ناجحة";
  return "فاشلة";
};

export async function fetchOnChain(accountId?: string): Promise<{ deposits: AssetRow[]; withdrawals: AssetRow[] }> {
  const creds = await getCreds(accountId);
  const [dep, wd] = await Promise.allSettled([
    call("GET", "/v5/asset/deposit/query-record", { limit: 50 }, creds),
    call("GET", "/v5/asset/withdraw/query-record", { limit: 50, withdrawType: 0 }, creds),
  ]);

  const deposits: AssetRow[] =
    dep.status === "fulfilled"
      ? (dep.value?.rows ?? []).map((d: any) => ({
          id: String(d.txID ?? d.txId ?? d.successAt),
          coin: String(d.coin ?? ""),
          chain: String(d.chain ?? ""),
          amount: num(d.amount),
          fee: num(d.depositFee),
          status: String(d.status) === "3" ? "ناجحة" : "فاشلة",
          time: Number(d.successAt ?? 0),
          address: String(d.toAddress ?? ""),
          direction: "in" as const,
        }))
      : [];

  const withdrawals: AssetRow[] =
    wd.status === "fulfilled"
      ? (wd.value?.rows ?? []).map((w: any) => ({
          id: String(w.withdrawId ?? w.txID),
          coin: String(w.coin ?? ""),
          chain: String(w.chain ?? ""),
          amount: -num(w.amount),
          fee: num(w.withdrawFee),
          status: wdStatus(w.status),
          time: Number(w.createTime ?? 0),
          address: String(w.toAddress ?? ""),
          direction: "out" as const,
        }))
      : [];

  return { deposits: await sinceLinked(deposits, accountId), withdrawals: await sinceLinked(withdrawals, accountId) };
}

export async function fetchInternal(accountId?: string): Promise<{ deposits: AssetRow[]; withdrawals: AssetRow[] }> {
  const creds = await getCreds(accountId);
  const [dep, wd] = await Promise.allSettled([
    call("GET", "/v5/asset/deposit/query-internal-record", { limit: 50 }, creds),
    call("GET", "/v5/asset/withdraw/query-record", { limit: 50, withdrawType: 1 }, creds),
  ]);

  const deposits: AssetRow[] =
    dep.status === "fulfilled"
      ? (dep.value?.rows ?? []).map((d: any) => ({
          id: String(d.id ?? d.txID),
          coin: String(d.coin ?? ""),
          chain: "التحويل الداخلي",
          amount: num(d.amount),
          fee: 0,
          status: String(d.status) === "2" ? "ناجحة" : "فاشلة",
          time: Number(d.createdTime ?? 0),
          address: String(d.address ?? d.fromAddress ?? ""),
          direction: "in" as const,
        }))
      : [];

  const withdrawals: AssetRow[] =
    wd.status === "fulfilled"
      ? (wd.value?.rows ?? []).map((w: any) => ({
          id: String(w.withdrawId ?? w.txID),
          coin: String(w.coin ?? ""),
          chain: "التحويل الداخلي",
          amount: -num(w.amount),
          fee: num(w.withdrawFee),
          status: wdStatus(w.status),
          time: Number(w.createTime ?? 0),
          address: String(w.toAddress ?? ""),
          direction: "out" as const,
        }))
      : [];

  return { deposits: await sinceLinked(deposits, accountId), withdrawals: await sinceLinked(withdrawals, accountId) };
}

export type BybitCard = {
  id?: string;
  pan4: string;
  brand: string;
  currency: string;
  status: string;
  name?: string;
  fullNumber?: string;
  cvv?: string;
  expiry?: string;
  txnCount: number;
  spend: number;
  lastUsed: number;
  virtual?: boolean;
};

/** يحدد نوع البطاقة من رقمها (IIN) */
function brandFromNumber(input: string): string | null {
  const n = String(input || "").replace(/\D/g, "");
  if (!n) return null;
  if (/^4/.test(n)) return "Visa";
  if (/^(5[1-5]|2(2[2-9]|[3-6]\d|7[01]|720))/.test(n)) return "MasterCard";
  if (/^3[47]/.test(n)) return "Amex";
  if (/^(62|81)/.test(n)) return "UnionPay";
  if (/^35/.test(n)) return "JCB";
  if (/^(6011|64[4-9]|65)/.test(n)) return "Discover";
  if (/^3(0[0-5]|[68])/.test(n)) return "Diners";
  if (/^(50|5[6-9]|6)/.test(n)) return "Maestro";
  return null;
}

/** Cards linked to the account. Stored cards are merged with spend derived from
 * the card transaction records. */
export async function fetchCards(accountId?: string): Promise<BybitCard[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  let cardQuery = (supabaseAdmin as any).from("bybit_cards").select("*");
  if (accountId) cardQuery = cardQuery.eq("account_id", accountId);
  const { data: storedRows } = await cardQuery;
  const stored = (storedRows ?? []) as any[];

  const rows = await storedCardTxns(10_000, accountId);
  // Same engine as the account totals: one entry per purchase, USD amounts only.
  const perCard = sumSpendByCard(
    rows.map((t) => ({
      txnId: String(t.id ?? ""),
      amount: num(t.amount),
      time: Number(t.time ?? 0),
      status: t.status,
      type: t.type,
      currency: t.currency,
      detail: (t.detail ?? {}) as Record<string, unknown>,
      pan4: String(t.pan4 ?? ""),
      merchant: t.merchant,
    })) as Array<SpendRow & { pan4: string }>,
    (row) => (row as SpendRow & { pan4: string }).pan4,
    currentBybitCycle(),
  );
  const currencyByPan = new Map<string, string>();
  for (const t of rows) {
    const pan4 = String(t.pan4 ?? "").trim();
    if (pan4 && !currencyByPan.has(pan4)) currencyByPan.set(pan4, String(t.currency ?? "USD"));
  }

  const result: BybitCard[] = stored.map((s) => {
    const pan4 = String(s.pan4 ?? "").trim();
    const derived = perCard.get(pan4);
    const fromNumber = brandFromNumber(String(s.full_number ?? ""));
    return {
      id: s.id,
      pan4,
      brand: fromNumber ?? String(s.brand ?? "Visa"),
      currency: String(s.currency ?? currencyByPan.get(pan4) ?? "USD"),
      status: String(s.status ?? "active"),
      name: s.name ?? undefined,
      fullNumber: s.full_number ?? undefined,
      cvv: s.cvv ?? undefined,
      expiry: s.expiry ?? undefined,
      txnCount: derived?.totalTxns ?? 0,
      spend: derived?.spend ?? 0,
      lastUsed: derived?.lastUsed ?? 0,
      virtual: true,
    };
  });


  // Only cards explicitly added by the admin are shown.
  return result.sort((a, b) => b.lastUsed - a.lastUsed);
}

export async function createCard(input: {
  pan4: string;
  brand: string;
  currency: string;
  status: string;
  name?: string;
  fullNumber?: string;
  cvv?: string;
  expiry?: string;
  userId: string;
  accountId?: string;
}) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { error } = await (supabaseAdmin as any).from("bybit_cards").insert({
    pan4: input.pan4,
    brand: input.brand,
    currency: input.currency,
    status: input.status,
    name: input.name,
    full_number: input.fullNumber,
    cvv: input.cvv,
    expiry: input.expiry,
    created_by: input.userId,
    account_id: input.accountId ?? null,
  });
  if (error) throw new Error(error.message);
}

export async function deleteCard(id: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { error } = await (supabaseAdmin as any).from("bybit_cards").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

export async function updateCard(input: {
  id: string;
  pan4: string;
  brand: string;
  currency: string;
  status: string;
  name?: string;
  fullNumber?: string;
  cvv?: string;
  expiry?: string;
}) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { error } = await (supabaseAdmin as any)
    .from("bybit_cards")
    .update({
      pan4: input.pan4,
      brand: input.brand,
      currency: input.currency,
      status: input.status,
      name: input.name,
      full_number: input.fullNumber,
      cvv: input.cvv,
      expiry: input.expiry,
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.id);
  if (error) throw new Error(error.message);
}

/* ============================ Convert (تحويل عملة) ============================ */

const CONVERT_ACCOUNTS = ["eb_convert_funding", "eb_convert_uta", "eb_convert_spot"] as const;

function convertError(e: unknown): Error {
  const msg = String((e as any)?.message ?? e);
  if (msg.includes("10005")) {
    return new Error(
      "مفتاح API ناقصه صلاحية التداول الفوري. من Bybit → API Management → عدّل المفتاح وفعّل «تداول موحّد – تداول» (Unified Trading → Trade / Spot) بالإضافة إلى «تبادل» (Exchange)، ثم احفظ وأعد المحاولة. صلاحية «سجل عمليات تبادل الأصول» وحدها لا تكفي للتحويل.",
    );
  }
  return e instanceof Error ? e : new Error(msg);
}

/** Bybit's convert account type differs per key/account; try the known ones. */
async function convertCall(
  method: "GET" | "POST",
  path: string,
  params: Record<string, unknown>,
  creds: Creds,
) {
  let last: unknown = null;
  for (const accountType of CONVERT_ACCOUNTS) {
    try {
      return await call(method, path, { ...params, accountType }, creds);
    } catch (e) {
      last = e;
      const msg = String((e as any)?.message ?? e);
      // permission / unsupported account type → try the next one
      if (!msg.includes("10005") && !msg.includes("181") && !msg.includes("params error")) throw convertError(e);
    }
  }
  throw convertError(last);
}

export type ConvertCoin = { coin: string; balance: number; toCoins: string[] };

export async function convertCoinList(accountId?: string, coin?: string): Promise<ConvertCoin[]> {
  const creds = await getCreds(accountId);
  const params: Record<string, unknown> = {};
  if (coin) { params["coin"] = coin; params["side"] = 1; }
  const res = await convertCall("GET", "/v5/asset/exchange/query-coin-list", params, creds);
  const rows = Array.isArray(res?.coins) ? res.coins : [];
  return rows.map((r: any) => ({
    coin: String(r?.coin ?? ""),
    balance: num(r?.balance),
    toCoins: Array.isArray(r?.toCoins) ? r.toCoins.map((c: any) => String(c)) : [],
  })).filter((r: ConvertCoin) => r.coin);
}

export type ConvertQuote = {
  quoteTxId: string;
  fromCoin: string;
  toCoin: string;
  fromAmount: number;
  toAmount: number;
  rate: number;
  expiredTime: number;
};

export async function convertQuote(input: {
  accountId?: string; fromCoin: string; toCoin: string; amount: string;
}): Promise<ConvertQuote> {
  const creds = await getCreds(input.accountId);
  const res = await convertCall("POST", "/v5/asset/exchange/quote-apply", {
    fromCoin: input.fromCoin,
    toCoin: input.toCoin,
    requestCoin: input.fromCoin,
    requestAmount: input.amount,
  }, creds);
  const r = (res as any)?.result ?? res;
  const fromAmount = num(r?.fromAmount) || Number(input.amount) || 0;
  const toAmount = num(r?.toAmount);
  const rate = num(r?.exchangeRate) || (fromAmount > 0 && toAmount > 0 ? toAmount / fromAmount : 0);
  return {
    quoteTxId: String(r?.quoteTxId ?? ""),
    fromCoin: String(r?.fromCoin ?? input.fromCoin),
    toCoin: String(r?.toCoin ?? input.toCoin),
    fromAmount,
    toAmount,
    rate,
    expiredTime: Number(r?.expiredTime ?? 0) || 0,
  };
}

export async function convertExecute(quoteTxId: string, accountId?: string) {
  const creds = await getCreds(accountId);
  let res: any;
  try {
    res = await call("POST", "/v5/asset/exchange/convert-execute", { quoteTxId }, creds);
  } catch (e) {
    throw convertError(e);
  }
  return { quoteTxId: String(res?.quoteTxId ?? quoteTxId), status: String(res?.exchangeStatus ?? "init") };
}

export async function convertStatus(quoteTxId: string, accountId?: string) {
  const creds = await getCreds(accountId);
  const res = await convertCall("GET", "/v5/asset/exchange/convert-result-query", { quoteTxId }, creds);
  const r = res?.result ?? res;
  return {
    status: String(r?.exchangeStatus ?? "init"),
    fromCoin: String(r?.fromCoin ?? ""),
    toCoin: String(r?.toCoin ?? ""),
    fromAmount: num(r?.fromAmount),
    toAmount: num(r?.toAmount),
  };
}

/* ============================ السجل المركزي للمعاملات ============================ */

export type LedgerRow = {
  id: string;
  accountId: string | null;
  accountName: string;
  kind: string;
  direction: "in" | "out";
  refId: string;
  title: string;
  amount: number;
  currency: string;
  fee: number;
  status: string;
  time: number;
  detail: Record<string, string | number | boolean | null>;
};

export type LedgerPage = {
  rows: LedgerRow[];
  total: number;
  page: number;
  pageSize: number;
  counts: Record<string, number>;
};

type LedgerInsert = {
  account_id: string | null;
  kind: string;
  direction: "in" | "out";
  ref_id: string;
  title: string;
  amount: number;
  currency: string;
  fee: number;
  status: string;
  occurred_at: string;
  detail: Record<string, string | number | boolean | null>;
};

const iso = (ms: number) => new Date(ms > 0 ? ms : Date.now()).toISOString();

/** الأعمدة التي تحدّد «هل تغيّر صف السجل فعلًا؟». */
const LEDGER_COMPARE = [
  "direction",
  "title",
  "amount",
  "currency",
  "fee",
  "status",
  "occurred_at",
] as const;

/** يرجّع صفوف السجل الجديدة أو المتغيّرة فقط (نفس منطق معاملات الكروت). */
async function changedLedgerRows(db: any, rows: LedgerInsert[]): Promise<LedgerInsert[]> {
  const out: LedgerInsert[] = [];
  const key = (r: { account_id: string | null; kind: string; ref_id: string }) =>
    `${r.account_id ?? ""}|${r.kind}|${r.ref_id}`;
  for (let i = 0; i < rows.length; i += 500) {
    const slice = rows.slice(i, i + 500);
    const { data, error } = await db
      .from("bybit_ledger")
      .select(
        "account_id, kind, ref_id, direction, title, amount, currency, fee, status, occurred_at, " +
          "tradeStatus:detail->>tradeStatus, side:detail->>side, linkedReversal:detail->>linkedReversal",
      )
      .in(
        "account_id",
        [...new Set(slice.map((r) => r.account_id).filter(Boolean))],
      )
      .in(
        "ref_id",
        slice.map((r) => r.ref_id),
      );
    if (error) {
      out.push(...slice);
      continue;
    }
    const existing = new Map((data ?? []).map((r: any) => [key(r), r]));
    for (const row of slice) {
      const prev = existing.get(key(row)) as any;
      const d = ((row as any).detail ?? {}) as Record<string, unknown>;
      // Archive projections already incorporate immutable admin/provider evidence.
      // Never reintroduce a legacy ledger-only sticky guess here.
      if (
        !prev ||
        LEDGER_COMPARE.some((k) => !sameStoredValue(prev[k], (row as any)[k])) ||
        (["tradeStatus", "side", "linkedReversal"] as const).some(
          (k) => !sameStoredValue(prev[k], detailText(((row as any).detail ?? {})[k])),
        )
      ) {
        out.push(row);
      }
    }
  }
  return out;
}

async function upsertLedger(rows: LedgerInsert[], assign = true, guard: LeaseGuard = () => undefined) {
  // Central + internal transactions follow the same monthly cycle as spend:
  // only movements inside the current cycle are mirrored/kept.
  const db = await admin();
  // Same per-account floor for every ledger source (cards, on-chain, transfers, P2P).
  // Fail closed if a boundary cannot be read; never repopulate older rows.
  const { loadIngestFloors } = await import("./bybit-ingest-floor.server");
  const floors = await loadIngestFloors(db, rows.map((r) => String(r.account_id ?? "")));
  // A ledger movement without an owning account cannot be safely isolated.
  // Fail closed rather than creating a globally visible/null-account row.
  if (rows.some((r) => !r.account_id)) throw new Error("bybit_ledger_account_required");
  const clean = rows.filter(
    (r) => r.account_id && r.ref_id &&
      new Date(String(r.occurred_at)).getTime() >= (floors.get(String(r.account_id)) ?? Number.POSITIVE_INFINITY),
  );
  if (!clean.length) return 0;

  let saved = 0;
  // نكتب الجديد والمتغيّر فقط: لا إعادة كتابة لكل السجل في كل دورة.
  const pending = await changedLedgerRows(db, clean);
  for (let i = 0; i < pending.length; i += 500) {
    guard();
    const { error } = await db
      .from("bybit_ledger")
      .upsert(pending.slice(i, i + 500), { onConflict: "account_id,kind,ref_id" });
    if (error) throw new Error(`bybit ledger save failed: ${error.message}`);
    else saved += Math.min(500, pending.length - i);
  }

  // (Removed) refund rows used to flip every kind="card" row with the same
  // ref_id to "reversed" across ALL accounts. A real refund is not an
  // authorisation reversal; confirmed reversals are linked per account in
  // linkReversalsBeforeSave and reach the ledger through cardLedgerRow.

  // Work-sheet layer: link the freshly mirrored movements to the open shift.
  // Retry assignment failures on the next recent cycle, even when ledger rows are unchanged.
  if (!assign) return saved;
  guard();
  const work = await import("./work-assign.server");
  // Only touched account-scoped provider records, not a 5000-row shift scan per account.
  await work.autoAssignLedger(db, clean, guard);
  return saved;
}


/** Archive rows → hung-retry voids («معكوسة») shown as failed, like Bybit. */
/** Classify only reversals evidenced by Bybit, never by a second similar charge. */
function markHangVoided(rows: CardTxn[], scopes?: unknown[]): CardTxn[] {
  const linked = findLinkedReversals(
    rows.map((t, i) => {
      const ids = cardLinkIds(t.detail);
      return {
        id: String(t.id),
        scope: scopes?.[i] ?? "",
        orderNo: ids.orderNo,
        txnId: ids.txnId || String(t.id),
        tradeStatus: t.detail?.["confirmationState"] ? null : t.detail?.["tradeStatus"],
        side: t.detail?.["side"] ?? t.type,
        pan4: t.pan4 ?? t.detail?.["pan4"],
        amount: t.amount,
        time: t.time,
      };
    }),
  );
  if (!linked.size) return rows;
  return rows.map((t, i) =>
    linked.has(String(t.id)) && t.status !== "refund" && rows.some((other, j) => j !== i &&
      String(scopes?.[j] ?? "") === String(scopes?.[i] ?? "") && isCardReversalEvent(other.detail?.side ?? other.type) &&
      ((cardLinkIds(other.detail).orderNo && cardLinkIds(other.detail).orderNo === cardLinkIds(t.detail).orderNo) ||
        (cardLinkIds(other.detail).txnId && cardLinkIds(other.detail).txnId === cardLinkIds(t.detail).txnId)))
      ? { ...t, status: "failed", reversed: true }
      : t,
  );
}

/** One central-ledger row built from one archived card record (single source of truth). */
function cardLedgerRow(accountId: string, c: any): LedgerInsert {
  const t = mapStoredRow(c);
  // This is the exact normalized row shown by the account's internal log.
  // A reversed authorisation is labelled "reversed" («معكوسة») like Bybit; it
  // is not a successful status, so the shift sheet never counts it.
  const reversed =
    Boolean(t.reversed) ||
    cardRecordOutcome(t.detail?.["tradeStatus"], t.detail?.["side"] ?? t.type, cryptoSoldOf(t.detail)) === "reversed";
  const status: string = t.status === "review" ? "review" : reversed ? "reversed" : t.status;
  const isRefund = status === "refund";
  const src = (t.detail ?? {}) as Record<string, any>;
  const { raw: _raw, ...original } = src;
  // Fee comes straight from the source account's own fee field (totalFees).
  const rawSrc = (src["raw"] ?? {}) as Record<string, any>;
  const feeRaw =
    src["totalFees"] ?? rawSrc["totalFees"] ?? src["feeAmount"] ?? rawSrc["foreignTransactionFee"] ?? null;
  const feeVal = feeRaw === null || feeRaw === undefined || feeRaw === "" ? 0 : num(feeRaw);
  return {
    account_id: accountId,
    kind: isRefund ? "refund" : "card",
    direction: isRefund ? "in" : "out",
    ref_id: String(t.id),
    title: t.merchant,
    amount: isRefund ? Math.abs(t.amount) : -Math.abs(t.amount),
    currency: t.currency,
    fee: feeVal,
    status,
    occurred_at: iso(t.time),
    // Full original payload (minus the oversized raw blob) so the central
    // ledger can render exactly the same fields as the source account.
    detail: sanitize({
      ...original,
      pan4: t.pan4 ?? null,
      totalFees: feeRaw,
      foreignTransactionFee: src["foreignTransactionFee"] ?? rawSrc["foreignTransactionFee"] ?? null,
      type: t.type ?? null,
      merchantName: src["merchantName"] ?? t.merchant ?? null,
      basicAmount: src["basicAmount"] ?? t.amount,
      basicCurrency: src["basicCurrency"] ?? t.currency,
    }),
  };
}

/** Mirror only persisted rows, with account and reset scoping; safe to retry. */
export async function mirrorStoredCardRows(
  db: any,
  accountId: string,
  ids: string[],
  save: (rows: LedgerInsert[]) => Promise<number> = upsertLedger,
): Promise<number> {
  const unique = [...new Set(ids.filter(Boolean))];
  const { periodStart, periodEnd } = currentBybitCycle();
  let saved = 0;
  for (let i = 0; i < unique.length; i += 200) {
    const { data, error } = await db.from("bybit_card_txns")
      .select("txn_id, created_at, confirmed_at, merchant, amount, currency, status, txn_time, pan4, txn_type, detail")
      .eq("account_id", accountId)
      .gte("txn_time", periodStart).lt("txn_time", periodEnd)
      .in("txn_id", unique.slice(i, i + 200));
    if (error) throw new Error(`card ledger mirror read failed: ${error.message}`);
    const rows = (data ?? [])
      .filter((row: any) => cardConfirmed(row) && !isCardReversalEvent(row.detail?.side || row.txn_type) && !SETTLEMENT_COPY_SIDES.has(String(row.detail?.side ?? "")))
      .map((row: any) => cardLedgerRow(accountId, row));
    if (rows.length) saved += await save(rows);
  }
  return saved;
}

/** On-chain, internal transfers and P2P of one account, read live from Bybit. */
async function assetLedgerRows(accountId: string): Promise<LedgerInsert[]> {
  const rows: LedgerInsert[] = [];
  const [onchain, internal, p2p] = await Promise.allSettled([
    fetchOnChain(accountId),
    fetchInternal(accountId),
    fetchP2P(accountId),
  ]);
  const pushAssets = (list: AssetRow[], kind: string) => {
    for (const a of list) {
      if (!a.id) continue;
      rows.push({
        account_id: accountId,
        kind,
        direction: a.direction,
        ref_id: a.id,
        title: `${a.coin}${a.chain ? ` · ${a.chain}` : ""}`,
        amount: a.amount,
        currency: a.coin || "USDT",
        fee: a.fee,
        status: a.status,
        occurred_at: iso(a.time),
        detail: { address: a.address, chain: a.chain },
      });
    }
  };
  if (onchain.status === "fulfilled") {
    pushAssets(onchain.value.deposits, "deposit");
    pushAssets(onchain.value.withdrawals, "withdraw");
  }
  if (internal.status === "fulfilled") {
    pushAssets(internal.value.deposits, "internal_in");
    pushAssets(internal.value.withdrawals, "internal_out");
  }
  if (p2p.status === "fulfilled") {
    for (const o of p2p.value) {
      if (!o.id) continue;
      rows.push({
        account_id: accountId,
        kind: o.side === "sell" ? "p2p_sell" : "p2p_buy",
        direction: o.side === "sell" ? "out" : "in",
        ref_id: o.id,
        title: `P2P ${o.coin}/${o.fiat}${o.counterparty ? ` · ${o.counterparty}` : ""}`,
        amount: o.side === "sell" ? -Math.abs(o.quantity) : Math.abs(o.quantity),
        currency: o.coin || "USDT",
        fee: 0,
        status: o.status,
        occurred_at: iso(o.time),
        detail: { fiatAmount: o.amount, fiat: o.fiat, price: o.price, counterparty: o.counterparty ?? null },
      });
    }
  }
  return rows;
}

/** Mirrors every movement type of one account into the central ledger. */
export async function syncAccountLedger(accountId: string): Promise<number> {
  const db = await admin();
  const rows: LedgerInsert[] = [];
  // Bounded repair, not archive/ledger count equality (side2 can never match).
  // Stable ID cursor survives late inserts; restart the cycle after exhaustion.
  const { periodStart, periodEnd } = currentBybitCycle();
  const key = `bybit-ledger-repair-v2:${accountId}`;
  const { data: state, error: stateError } = await db.from("site_settings")
    .select("value").eq("key", key).maybeSingle();
  if (stateError) throw new Error(stateError.message);
  const cursor = state?.value?.cycle === periodStart ? String(state.value.after ?? "") : "";
  let q = db.from("bybit_card_txns")
    .select("txn_id, created_at, confirmed_at, merchant, amount, currency, status, txn_time, pan4, txn_type, detail")
    .eq("account_id", accountId).gte("txn_time", periodStart).lt("txn_time", periodEnd).or(SETTLEMENT_COPY_FILTER);
  if (cursor) q = q.gt("txn_id", cursor);
  const { data: cards, error: cardError } = await q.order("txn_id", { ascending: true }).limit(200);
  if (cardError) throw new Error(cardError.message);
  const batch = cards ?? [];
  for (const c of batch) {
    if (cardConfirmed(c) && !isCardReversalEvent(c.detail?.side || c.txn_type)) rows.push(cardLedgerRow(accountId, c));
  }
  const cardSaved = await upsertLedger(rows);
  const { error: cursorError } = await db.from("site_settings").upsert({ key,
    value: { cycle: periodStart, after: batch.length === 200 ? batch[batch.length - 1]?.txn_id : "" },
  }, { onConflict: "key" });
  if (cursorError) throw new Error(cursorError.message);

  // 2) on-chain + internal transfers + P2P (live from Bybit)
  return cardSaved + await upsertLedger(await assetLedgerRows(accountId));
}

/** Runs the ledger sync for every linked account. */
export async function syncAllLedger(): Promise<{ saved: number; accounts: number }> {
  // Shared, sequential and rate-limited for the same reason as syncAllCardTxns.
  return heavyOnce("ledger:all", 8_000, async () => {
    const accounts = await listAccounts();
    let saved = 0;
    for (const a of accounts) {
      try {
        saved += await syncAccountLedger(a.id);
      } catch {
        /* حساب واحد يفشل لا يوقف الباقي */
      }
    }
    return { saved, accounts: accounts.length };
  });
}

/* ---------- fast "recent" sync (the real-time path) ----------
 * ROOT CAUSE of the delays: every tick used to re-walk the WHOLE month of card
 * history (3 query types x up to 20 pages, with pauses) for every account one
 * after another, then re-mirror each archive and only then link the shift. With
 * several accounts one tick took minutes, so a new purchase waited for all of it.
 *
 * The fast path reads only the newest page of each type per account (all
 * accounts in parallel), archives + mirrors exactly those rows, and links the
 * open shift once. The deep month walk still runs, but in the background at
 * most every few minutes, to catch late status changes on older rows.
 */
async function fetchRecentCardRows(creds: Creds): Promise<any[]> {
  const results = await Promise.allSettled(
    // Retry belongs to the next fast cycle; no 4-attempt delay inside the card pass.
    CARD_QUERY_TYPES.map((type) => callCardPage({ limit: 100, page: 1, type }, creds, 1, 5_000)),
  );
  return mergeCardTypeResults(results);
}

/** A card reaches the ledger AND shift without waiting for transfers or other accounts. */
export async function syncAccountRecent(
  accountId: string,
  operations = {
    read: async () => fetchRecentCardRows(await getCreds(accountId)),
    persist: persistCardTxns,
  },
): Promise<number> {
  const raw = await operations.read();
  const mapped = currentBybitRows(raw.map(mapCardTxn));
  await operations.persist(mapped, accountId, true);
  return mapped.length;
}

async function mapLimit<T>(items: T[], limit: number, fn: (item: T) => Promise<void>, onError?: (error: unknown) => void) {
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next++];
      if (item === undefined) continue;
      try {
        await fn(item);
      } catch (error) {
        onError?.(error);
        /* حساب واحد يفشل لا يوقف الباقي */
      }
    }
  });
  await Promise.all(workers);
}

/** Transfers have their own in-flight key: a slow transfer never locks card polling. */
function runRecentAssetSync(accounts: BybitAccount[]): void {
  void heavyOnce("recent:assets", 60_000, async () => withBybitLease(await admin(), "assets", async (guard) => {
    let failed = false;
    await mapLimit(accounts, 1, async (account) => {
      guard();
      if (!(await bybitConfigured(account.id))) return;
      await upsertLedger(await assetLedgerRows(account.id), true, guard);
    }, () => { failed = true; });
    if (failed) throw new Error("asset_sync_failed");
  })).catch(() => console.warn("recent asset sync failed"));
}

/** Fast card sync; each account links its shift as soon as its own rows land. */
export async function syncAllRecent(accountId?: string): Promise<{ saved: number; accounts: number; skipped?: boolean; reason?: string }> {
  return heavyOnce(`recent:${accountId ?? "all"}`, 0, async () => {
    const lease = await withBybitLease(await admin(), "ledger", async (guard) => {
      const accounts = (await listAccounts()).filter((a) => !accountId || a.id === accountId);
      let saved = 0;
      let failed = false;
      // Two accounts, not all accounts at once; each owns at most five card requests.
      await mapLimit(accounts, 2, async (a) => {
        guard();
        const creds = await accountCreds(a.id, true);
        if (!creds) return;
        saved += await syncAccountRecent(a.id, {
          read: async () => { guard(); return fetchRecentCardRows(creds); },
          persist: (rows, accountId, assign) => persistCardTxns(rows, accountId, assign, guard),
        });
      }, () => { failed = true; });
      if (failed) throw new Error("recent_account_sync_failed");
      runRecentAssetSync(accounts);
      return { saved, accounts: accounts.length };
    });
    return lease.skipped ? { saved: 0, accounts: 0, skipped: true, reason: lease.reason } : lease.value;
  });
}

const DEEP_EVERY_MS = 15_000;
let lastDeepAt = 0;

/** One durable historical page in the background, never awaited by card polling or visible reads. */
export function runDeepSyncIfDue(force = false): void {
  if (!force && Date.now() - lastDeepAt < DEEP_EVERY_MS) return;
  lastDeepAt = Date.now();
  void heavyOnce("deep:all", 0, async () => withBybitLease(await admin(), "card-followup", (guard) => resumeCardFollowup(guard)))
    .catch(() => { lastDeepAt = 0; console.warn("deep bybit sync failed"); });
}

/**
 * Screens call this before reading: it starts the fast sync without blocking
 * the response; Realtime refreshes the screen once the new rows land.
 */
export async function pullFromBybit(maxWaitMs = 0): Promise<void> {
  const job = syncAllRecent().catch(() => undefined);
  runDeepSyncIfDue();
  if (maxWaitMs > 0) await Promise.race([job, new Promise((r) => setTimeout(r, maxWaitMs))]);
}


const GROUP_KINDS: Record<string, string[]> = {
  txns: ["card", "refund"],
  onchain: ["deposit", "withdraw"],
  internal: ["internal_in", "internal_out"],
  p2p: ["p2p_buy", "p2p_sell"],
};

/** Sub-filters inside a group map straight to one ledger kind. */
const SUB_KIND: Record<string, string> = {
  deposit: "deposit",
  withdraw: "withdraw",
  internal_in: "internal_in",
  internal_out: "internal_out",
  p2p_buy: "p2p_buy",
  p2p_sell: "p2p_sell",
};

/** One page of the central ledger across all accounts. */
export async function fetchLedgerPage(opts: {
  group?: string;
  status?: string;
  accountId?: string;
  page?: number;
  pageSize?: number;
  /** Employees never see reversed («معكوسة») attempts. */
  hideReversed?: boolean;
}): Promise<LedgerPage> {
  const db = await admin();
  const pageSize = Math.min(Math.max(opts.pageSize ?? 50, 10), 200);
  const page = Math.max(opts.page ?? 1, 1);
  const from = (page - 1) * pageSize;
  const group = GROUP_KINDS[opts.group ?? "txns"] ? (opts.group as string) : "txns";
  const status = opts.status && opts.status !== "all" ? opts.status : "all";

  const { accountLabels } = await import("./account-labels.server");
  const nameById = await accountLabels(db);
  // bybit_ledger is a shared physical table; this route must expose only rows
  // whose account belongs to the Bybit domain, never null/other-provider rows.
  const bybitAccountIds = (await listAccounts()).map((account) => account.id);

  const base = () => {
    const { periodStart, periodEnd } = currentBybitCycle();
    // PostgREST exposes filters only after select(), not on from().
    let q = db.from("bybit_ledger").select("*", { count: "exact" })
      .gte("occurred_at", new Date(periodStart).toISOString())
      .lt("occurred_at", new Date(periodEnd).toISOString());
    q = bybitAccountIds.length
      ? q.in("account_id", bybitAccountIds)
      : q.eq("account_id", "00000000-0000-0000-0000-000000000000");
    return q;
  };

  const applyScope = (q: any, g: string, st: string) => {
    let out = q;
    if (opts.accountId) out = out.eq("account_id", opts.accountId);
    // side=2 is an authorisation-reversal EVENT, not a separate purchase.
    // Use JSONB containment NOT filters: unlike .or(), these compose with the
    // success/failed/refund OR filters instead of overwriting them in PostgREST.
    // Handle both string and numeric side values in legacy stored rows.
    if (g === "txns") out = out
      .or(CARD_READ_FILTER)
      .neq("status", "holding")
      .not("detail", "cs", '{"side":"2"}')
      .not("detail", "cs", '{"side":2}');
    if (opts.hideReversed) out = out.or("status.is.null,status.neq.reversed");
    if (g === "txns" && st === "review") out = out.eq("kind", "card").or(LEDGER_CARD_FILTERS.review.slice(3, -1));
    else if (g === "txns" && st === "refund") out = out.in("kind", ["card", "refund"]).or(LEDGER_CARD_FILTERS.refund.slice(3, -1));
    // Same groups as cardPurchasePresenter: ناجحة = everything not failed/reversed
    // (pending included), فاشلة = failed/reversed/linkedReversal.
    else if (g === "txns" && st === "success") {
      out = out.eq("kind", "card");
      for (const f of LEDGER_CARD_FILTERS.success) out = f.startsWith("or(") ? out.or(f.slice(3, -1)) : out.is("detail->>resolutionTarget", null);
    } else if (g === "txns" && st === "failed")
      out = out.eq("kind", "card").or(LEDGER_CARD_FILTERS.failed.slice(3, -1));
    else if (g !== "txns" && SUB_KIND[st] && (GROUP_KINDS[g] as string[]).includes(SUB_KIND[st]))
      out = out.eq("kind", SUB_KIND[st]);
    else out = out.in("kind", GROUP_KINDS[g] as string[]);
    return out;
  };

  // One round trip: the page rows and the row count for the same scope. The
  // previous version issued ~15 extra exact-count scans per request (one per
  // group and sub-filter) even though the UI shows no counters — that alone
  // made every ledger read scan the whole table more than a dozen times.
  let { data, error, count } = (await applyScope(base(), group, status)
    .order("occurred_at", { ascending: false })
    .range(from, from + pageSize - 1)) as {
    data: any[] | null;
    error: { code?: string; message: string } | null;
    count: number | null;
  };
  if (isPastLastPage(error)) {
    // The list shrank under an open page (reset, archive): empty page + real total.
    const head = (await applyScope(
      (bybitAccountIds.length
        ? db.from("bybit_ledger").select("id", { count: "exact", head: true }).in("account_id", bybitAccountIds)
        : db.from("bybit_ledger").select("id", { count: "exact", head: true }).eq("account_id", "00000000-0000-0000-0000-000000000000"))
        .gte("occurred_at", new Date(currentBybitCycle().periodStart).toISOString())
        .lt("occurred_at", new Date(currentBybitCycle().periodEnd).toISOString()),
      group,
      status,
    )) as { error: { message: string } | null; count: number | null };
    if (head.error) throw new Error(head.error.message);
    data = [];
    error = null;
    count = head.count ?? 0;
  }
  if (error) throw new Error(error.message);

  const counts: Record<string, number> = {};
  const total = Number(count ?? (data?.length ?? 0));

  return {
    rows: (data ?? []).map((r: any) => ({
      id: r.id,
      accountId: r.account_id ?? null,
      accountName: nameById.get(r.account_id) ?? "حساب محذوف",
      kind: r.kind,
      direction: r.direction === "in" ? "in" : "out",
      refId: r.ref_id,
      title: r.title || "—",
      amount: num(r.amount),
      currency: r.currency ?? "USD",
      fee: num(r.fee),
      status: r.status ?? "",
      time: new Date(r.occurred_at).getTime(),
      detail: (r.detail ?? {}) as Record<string, string | number | boolean | null>,
    })),
    total,
    page,
    pageSize,
    counts,
  };
}


/**
 * Same spend/fee rules as a single visa account, aggregated over every account
 * currently present in the system. Each account is summed with the shared spend
 * engine (identical to its own card), then the results are added together, so a
 * newly added account is included automatically and a removed one drops out.
 */
export async function computeSpendAllAccounts() {
  const { dayStart, monthStart, monthEnd } = spendWindows(await bybitNow().catch(() => Date.now()));
  const accounts = await listAccounts();
  const totals = { daySpend: 0, monthSpend: 0, dayFees: 0, monthFees: 0 };
  await mapLimit(accounts, 4, async (acc) => {
    const t = await computeSpend(acc.id, dayStart, monthStart, monthEnd);
    totals.daySpend += t.daySpend;
    totals.monthSpend += t.monthSpend;
    totals.dayFees += t.dayFees;
    totals.monthFees += t.monthFees;
  });
  return { ...totals, accounts: accounts.length, dayStart, monthStart, monthEnd };
}

/**
 * Automatic card-brand reference: the brand of every pan4 is derived from the
 * card records of the main account (full number IIN first, then the stored
 * brand). No manual per-row choice anywhere in the UI.
 */
export async function cardBrandsByPan(): Promise<Record<string, string>> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await (supabaseAdmin as any)
    .from("bybit_cards")
    .select("pan4,brand,full_number");
  const out: Record<string, string> = {};
  for (const c of (data ?? []) as any[]) {
    const pan4 = String(c.pan4 ?? "").trim();
    if (!pan4) continue;
    const brand = brandFromNumber(String(c.full_number ?? "")) ?? String(c.brand ?? "").trim();
    if (brand) out[pan4] = brand;
  }
  return out;
}

export function clearBybitSpendCache() { spendCache.clear(); }

export async function listReversalCases() {
  const db = await admin();
  const { data, error } = await db.from("bybit_reversal_cases").select("account_id,event_id,candidate_ids,source")
    .eq("state", "needs_review").limit(100);
  if (error) throw new Error(error.message);
  const cases = [];
  for (const c of data ?? []) {
    const { data: rows, error: readError } = await db.from("bybit_card_txns")
      .select("txn_id,amount,txn_time,pan4,merchant,status,tradeStatus:detail->>tradeStatus,orderNo:detail->>orderNo")
      .eq("account_id", c.account_id).in("txn_id", [...c.candidate_ids, c.event_id]);
    if (readError) throw new Error(readError.message);
    cases.push({ ...c, rows: rows ?? [] });
  }
  return { cases };
}

/** One history page per tick, durable cursor; full cycle is walked repeatedly.
 * No timeout sleeping for confirmation, no dependence on an open browser. */
export async function resumeCardFollowup(guard: LeaseGuard = () => undefined) {
  const db = await admin();
  const accounts = await listAccounts();
  const { data: state, error } = await db.from("site_settings").select("value").eq("key", "bybit-confirm-followup-v1").maybeSingle();
  if (error) throw new Error(error.message);
  const cycle = currentBybitCycle().periodStart;
  const sameCycle = state?.value?.cycle === cycle;
  let index = sameCycle ? accounts.findIndex((a) => a.id === state?.value?.accountId) : 0;
  if (index < 0) index = 0;
  let type = sameCycle ? Number(state?.value?.type ?? 0) : 0;
  let page = sameCycle ? Math.max(1, Number(state?.value?.page ?? 1)) : 1;
  if (index >= accounts.length) index = 0;
  if (type >= CARD_QUERY_TYPES.length) type = 0;
  const account = accounts[index];
  if (!account) return;
  if (!(await bybitConfigured(account.id))) { index++; type=0; page=1; }
  else {
    try {
      guard();
      const result = await callCardPage({ limit: 100, page, type: CARD_QUERY_TYPES[type] }, await getCreds(account.id), 1);
      const raw = result.data ?? [];
      await persistCardTxns(currentBybitRows(raw.filter((r: any) => !isLateSettlementRecord(r)).map(mapCardTxn)), account.id, true, guard);
      const exhausted = !raw.length || raw.some((r: any) => Number(r.txnCreate) < currentBybitCycle().periodStart) ||
        (Number(result.totalCount) > 0 && page*100 >= Number(result.totalCount));
      if (exhausted) { type++; page=1; } else page++;
    } catch (e) {
      if (!isUnsupportedCardTypeError(e)) throw e;
      type++; page=1;
    }
    if (type >= CARD_QUERY_TYPES.length) { index++; type=0; }
  }
  guard();
  const { error: saveError } = await db.from("site_settings").upsert({ key: "bybit-confirm-followup-v1", value: { cycle, accountId: accounts[index % accounts.length]?.id, type, page } }, { onConflict: "key" });
  if (saveError) throw new Error(saveError.message);
}


/**
 * Fail closed unless the selected account's stored UID matches a writable
 * master-UID API key that explicitly has Wallet -> Withdraw permission.
 * Bybit documents /v5/asset/withdraw/create as master-UID-key only.
 */
async function assertMasterWithdrawalKey(accountId: string, creds: Creds) {
  const db = await admin();
  const { data: account, error } = await db
    .from("bybit_accounts")
    .select("uid, provider")
    .eq("id", accountId)
    .maybeSingle();
  if (error || !account) throw new Error("BYBIT_ACCOUNT_NOT_FOUND");
  if (account.provider && account.provider !== "bybit") throw new Error("BYBIT_ACCOUNT_PROVIDER_MISMATCH");
  if (!account.uid) throw new Error("BYBIT_ACCOUNT_UID_MISSING");

  const info = await call("GET", "/v5/user/query-api", {}, creds);
  if (info?.isMaster !== true) throw new Error("BYBIT_MASTER_UID_KEY_REQUIRED");
  if (String(info?.userID ?? "") !== String(account.uid)) throw new Error("BYBIT_ACCOUNT_UID_MISMATCH");
  const walletPermissions = Array.isArray(info?.permissions?.Wallet) ? info.permissions.Wallet : [];
  if (Number(info?.readOnly) !== 0 || !walletPermissions.includes("Withdraw")) {
    throw new Error("BYBIT_WITHDRAW_PERMISSION_REQUIRED");
  }
  return { uid: String(info.userID) };
}

/**
 * Reads the withdrawal address book belonging to one specific Bybit account.
 * The account-scoped credentials are mandatory; never fall back to global keys.
 * This is intentionally read-only. A withdrawal must revalidate the selected
 * destination against a fresh address-book response immediately before submit.
 */
export async function listWithdrawalAddresses(input: {
  accountId: string;
  coin?: string;
  chain?: string;
  cursor?: string;
}) {
  const accountId = String(input?.accountId ?? "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(accountId)) throw new Error("BYBIT_ACCOUNT_REQUIRED");
  const coin = input.coin ? String(input.coin).trim().toUpperCase() : undefined;
  const chain = input.chain ? String(input.chain).trim() : undefined;
  if (coin && !/^[A-Z0-9]{2,20}$/.test(coin)) throw new Error("INVALID_COIN");
  if (chain && chain.length > 40) throw new Error("INVALID_CHAIN");
  const initialCursor = input.cursor ? String(input.cursor).trim() : undefined;
  if (initialCursor && initialCursor.length > 512) throw new Error("INVALID_CURSOR");

  const creds = await getCreds(accountId);
  await assertMasterWithdrawalKey(accountId, creds);

  // Walk every page so the admin sees the complete saved address book.
  // A hard page cap and cursor-cycle check fail closed on malformed provider pagination.
  const addresses: Array<{ coin: string; chain: string; address: string; tag: string; name: string; addressType: number | null }> = [];
  const seenCursors = new Set<string>();
  let cursor = initialCursor;
  let pages = 0;
  while (true) {
    if (cursor) {
      if (seenCursors.has(cursor)) throw new Error("BYBIT_ADDRESS_CURSOR_CYCLE");
      seenCursors.add(cursor);
    }
    const result = await call("GET", "/v5/asset/withdraw/query-address", {
      coin, chain, limit: 50, cursor,
    }, creds);
    const rawRows = Array.isArray(result?.rows) ? result.rows : [];
    for (const row of rawRows) {
      const normalized = {
        coin: String(row?.coin ?? "").toUpperCase(),
        chain: String(row?.chain ?? ""),
        address: String(row?.address ?? ""),
        tag: row?.tag == null ? "" : String(row.tag),
        name: String(row?.remark ?? row?.addressName ?? row?.name ?? ""),
        addressType: row?.addressType == null ? null : Number(row.addressType),
        status: row?.status == null ? null : Number(row.status),
        verified: row?.verified == null ? null : Number(row.verified),
      };
      if (normalized.coin && normalized.chain && normalized.address) addresses.push(normalized);
    }
    const next = result?.nextPageCursor ? String(result.nextPageCursor) : "";
    if (!next) break;
    if (next.length > 512) throw new Error("INVALID_CURSOR");
    cursor = next;
    pages++;
    if (pages >= 100) throw new Error("BYBIT_ADDRESS_PAGE_LIMIT");
  }

  return { accountId, addresses, nextCursor: null };
}
