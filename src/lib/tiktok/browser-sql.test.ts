import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { beforeAll, afterAll, beforeEach, it, expect } from "vitest";
let db: PGlite;
const staff = randomUUID(), admin = randomUUID(), customer = randomUUID(), category = randomUUID(), product = randomUUID();
let order: string;
type Job = { id: string; generation: string; claim_token: string; expires_at: string };
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE TABLE orders(id uuid PRIMARY KEY,status text,payment_screenshot text);
    CREATE TABLE categories(id uuid PRIMARY KEY,slug text);
    CREATE TABLE products(id uuid PRIMARY KEY,category_id uuid);
    CREATE TABLE order_items(order_id uuid,product_id uuid);
    CREATE TABLE user_roles(user_id uuid,role text);
    CREATE TABLE tiktok_accounts(id uuid PRIMARY KEY,updated_at timestamptz DEFAULT now());
    INSERT INTO user_roles VALUES('${staff}','employee'),('${admin}','admin');
    INSERT INTO categories VALUES('${category}','tiktok-coins'); INSERT INTO products VALUES('${product}','${category}');`);
  await db.exec(readFileSync("supabase/manual/tiktok_browser_sessions.sql", "utf8"));
}, 20000);
afterAll(async () => { await db?.close(); });
beforeEach(async () => {
  // Disposable local database only. Never production.
  await db.exec("DELETE FROM tiktok_browser_sessions; DELETE FROM tiktok_accounts; DELETE FROM order_items; DELETE FROM orders;");
  order = randomUUID();
  await db.query("INSERT INTO orders VALUES($1,'awaiting_confirmation','proof')", [order]);
  await db.query("INSERT INTO order_items VALUES($1,$2)", [order, product]);
});
async function start(id = order) { return (await db.query<{ id: string }>("SELECT tiktok_browser_start($1) id", [id])).rows[0]!.id; }
async function claim() { return (await db.query<{ job: Job | null }>("SELECT tiktok_browser_claim() job")).rows[0]!.job; }
async function report(job: Job, event: string, data = {}) { return db.query("SELECT tiktok_browser_report($1,$2,$3,$4,$5::jsonb) result", [job.id, job.generation, job.claim_token, event, JSON.stringify(data)]); }
async function account() { await start(); const j = (await claim())!; await report(j, "account", { username: "customer_1", balance: 0 }); return j; }
async function approve(j: Job, user = staff, generation = j.generation) { return db.query("SELECT tiktok_browser_approve($1,$2,$3,30,250,'USD','customer_1')", [order, generation, user]); }
async function approved() { const j = await account(); await db.query("UPDATE orders SET status='confirmed' WHERE id=$1", [order]); await approve(j); return j; }
const quote = { username: "customer_1", coins: 30, minor: 200, currency: "USD" };


it("checks a linked account balance in a QR-only session and saves it only after admin identity confirmation", async () => {
  const linkedAccount = randomUUID();
  await db.query("INSERT INTO tiktok_accounts(id) VALUES($1)", [linkedAccount]);
  await expect(db.query("SELECT tiktok_account_balance_start($1,$2,1)", [linkedAccount, staff])).rejects.toThrow("forbidden");

  const sessionId = (await db.query<{ id: string }>("SELECT tiktok_account_balance_start($1,$2,1) id", [linkedAccount, admin])).rows[0]!.id;
  const job = (await claim())!;
  expect(job.id).toBe(sessionId);

  await report(job, "qr", { qr: "data:image/png;base64,eA==" });
  await report(job, "account", { username: "linked_handle", balance: 28 });
  const beforeConfirm = (await db.query<{ coin_balance: number | null }>("SELECT coin_balance FROM tiktok_accounts WHERE id=$1", [linkedAccount])).rows[0]!;
  expect(beforeConfirm.coin_balance).toBeNull();
  await expect(db.query("SELECT tiktok_account_balance_confirm($1,$2,$3)", [linkedAccount, randomUUID(), admin])).rejects.toThrow("stale session");
  await expect(db.query("SELECT tiktok_account_balance_confirm($1,$2,$3)", [linkedAccount, job.generation, staff])).rejects.toThrow("forbidden");

  await db.query("SELECT tiktok_account_balance_confirm($1,$2,$3)", [linkedAccount, job.generation, admin]);
  const saved = (await db.query<{ coin_balance: number; coin_balance_username: string; coin_balance_checked_at: string }>(
    "SELECT coin_balance,coin_balance_username,coin_balance_checked_at FROM tiktok_accounts WHERE id=$1", [linkedAccount]
  )).rows[0]!;
  expect(saved.coin_balance).toBe(28);
  expect(saved.coin_balance_username).toBe("linked_handle");
  expect(saved.coin_balance_checked_at).toBeTruthy();

  const heartbeat = await report(job, "heartbeat");
  expect((heartbeat.rows[0] as any).result.status).toBe("balance_read");
  const status = (await db.query<{ status: string }>("SELECT status FROM tiktok_browser_sessions WHERE id=$1", [sessionId])).rows[0]!;
  expect(status.status).toBe("balance_read");
});

it("allows admins to cancel a wrong-account balance check and frees the worker slot", async () => {
  const linkedAccount = randomUUID();
  await db.query("INSERT INTO tiktok_accounts(id) VALUES($1)", [linkedAccount]);
  await db.query("SELECT tiktok_account_balance_start($1,$2,1)", [linkedAccount, admin]);
  const job = (await claim())!;
  await report(job, "qr", { qr: "data:image/png;base64,eA==" });
  await expect(db.query("SELECT tiktok_account_balance_cancel($1,$2,$3)", [linkedAccount, job.generation, staff])).rejects.toThrow("forbidden");
  await db.query("SELECT tiktok_account_balance_cancel($1,$2,$3)", [linkedAccount, job.generation, admin]);
  const row = (await db.query<{ status: string; qr_image: string | null }>("SELECT status,qr_image FROM tiktok_browser_sessions WHERE account_id=$1", [linkedAccount])).rows[0]!;
  expect(row).toEqual({ status: "manual", qr_image: null });
  await expect(report(job, "heartbeat")).rejects.toThrow("stale worker");
  await db.query("SELECT tiktok_account_balance_start($1,$2,1)", [linkedAccount, admin]);
  const restarted = (await claim())!;
  expect(restarted.generation).not.toBe(job.generation);
});

it("reuses a completed account balance session with a fresh generation and does not let employees start one", async () => {
  const linkedAccount = randomUUID();
  await db.query("INSERT INTO tiktok_accounts(id) VALUES($1)", [linkedAccount]);
  await db.query("SELECT tiktok_account_balance_start($1,$2,1)", [linkedAccount, admin]);
  const first = (await claim())!;
  await report(first, "account", { username: "linked_handle", balance: 28 });
  await db.query("SELECT tiktok_account_balance_confirm($1,$2,$3)", [linkedAccount, first.generation, admin]);
  const restartedId = (await db.query<{ id: string }>("SELECT tiktok_account_balance_start($1,$2,1) id", [linkedAccount, admin])).rows[0]!.id;
  expect(restartedId).toBe(first.id);
  const second = (await claim())!;
  expect(second.generation).not.toBe(first.generation);
  await expect(report(first, "account", { username: "stale_handle", balance: 999 })).rejects.toThrow("stale worker");
});

it("allows login immediately after proof, never before proof or for another category", async () => {
  await db.query("UPDATE orders SET payment_screenshot=NULL WHERE id=$1", [order]);
  await expect(start()).rejects.toThrow("ineligible");
  await db.query("UPDATE orders SET payment_screenshot='proof',status='pending_payment' WHERE id=$1", [order]);
  await expect(start()).rejects.toThrow("ineligible");
  await db.query("UPDATE orders SET status='awaiting_confirmation' WHERE id=$1", [order]);
  await db.query("DELETE FROM order_items WHERE order_id=$1", [order]);
  await expect(start()).rejects.toThrow("ineligible");
});
it("queues once and never gives the same job to a second claimant", async () => {
  expect(await start()).toBe(await start());
  expect(await claim()).not.toBeNull(); expect(await claim()).toBeNull();
});
it("keeps independent order contexts, and rejects another order's worker token", async () => {
  await start(); const a = (await claim())!;
  const second = randomUUID(); await db.query("INSERT INTO orders VALUES($1,'awaiting_confirmation','proof')", [second]);
  await db.query("INSERT INTO order_items VALUES($1,$2)", [second, product]);
  await start(second); const b = (await claim())!;
  expect(b.id).not.toBe(a.id); expect(b.claim_token).not.toBe(a.claim_token);
  await expect(report({ ...b, claim_token: a.claim_token }, "account", { username: "wrong", balance: 0 })).rejects.toThrow("stale worker");
});
it("requires reviewed payment, existing staff role and exact account/generation", async () => {
  const j = await account();
  await expect(approve(j)).rejects.toThrow("payment not reviewed");
  await db.query("UPDATE orders SET status='confirmed' WHERE id=$1", [order]);
  await expect(approve(j, customer)).rejects.toThrow("forbidden");
  await expect(approve(j, staff, randomUUID())).rejects.toThrow("stale session");
  await approve(j); await expect(approve(j)).rejects.toThrow("stale session");
});
it("does not allow the customer to reset an approved or possibly charged session", async () => {
  const j = await approved();
  await report(j, "charge", quote); await report(j, "manual");
  await start();
  expect((await db.query<{ status: string; generation: string }>("SELECT status,generation FROM tiktok_browser_sessions")).rows[0]).toEqual({ status: "uncertain", generation: j.generation });
  expect(await claim()).toBeNull();
});
it("checks exact account, coins, currency and maximum debit at the final fence", async () => {
  const j = await approved();
  for (const bad of [{ ...quote, username: "different" }, { ...quote, coins: 31 }, { ...quote, minor: 251 }, { ...quote, currency: "EGP" }, { ...quote, minor: 0 }]) await expect(report(j, "charge", bad)).rejects.toThrow("payment mismatch");
  await report(j, "charge", quote);
  await expect(report(j, "charge", quote)).rejects.toThrow("invalid transition");
});
it("cancellation between approval and charge stops payment", async () => {
  const j = await approved(); await db.query("UPDATE orders SET status='cancelled' WHERE id=$1", [order]);
  const result = await report(j, "charge", quote);
  expect((result.rows[0] as any).result.status).toBe("expired");
});
it("requires a receipt, records it once, and never auto-completes the store order", async () => {
  const j = await approved(); await report(j, "charge", quote);
  await expect(report(j, "done")).rejects.toThrow("receipt required");
  await report(j, "done", { receipt: "PROVIDER_123" });
  await expect(report(j, "done", { receipt: "PROVIDER_123" })).rejects.toThrow("stale worker");
  expect((await db.query<{ status: string }>("SELECT status FROM orders")).rows[0]?.status).toBe("confirmed");
});
it("turns payment lease loss into uncertainty without retry; login loss can restart with a fresh generation", async () => {
  const j = await approved(); await report(j, "charge", quote);
  await db.query("UPDATE tiktok_browser_sessions SET lease_until=now()-interval '1 second'");
  expect(await claim()).toBeNull();
  expect((await db.query<{ status: string }>("SELECT status FROM tiktok_browser_sessions")).rows[0]?.status).toBe("uncertain");
});
it("fences an old login worker out after a customer restart", async () => {
  const j = await account();
  await db.query("UPDATE tiktok_browser_sessions SET lease_until=now()-interval '1 second'");
  await start(); const newer = (await claim())!;
  expect(newer.generation).not.toBe(j.generation);
  await expect(report(j, "account", { username: "stale", balance: 0 })).rejects.toThrow("stale worker");
});
it("locks direct visitor/staff table reads/writes and service RPC execution", async () => {
  for (const role of ["anon", "authenticated"]) {
    const result = await db.query<{ read: boolean; write: boolean; execute: boolean }>(`SELECT has_table_privilege($1,'tiktok_browser_sessions','SELECT') read,has_table_privilege($1,'tiktok_browser_sessions','UPDATE') write,has_function_privilege($1,'tiktok_browser_claim()','EXECUTE') execute`, [role]);
    expect(result.rows[0]).toEqual({ read: false, write: false, execute: false });
  }
});
it("gives login, staff review, checkout and receipt their own server deadlines", async () => {
  await start(); const j = (await claim())!;
  const remaining = async () => Number((await db.query<{ seconds: number }>("SELECT extract(epoch from (expires_at-now()))::integer seconds FROM tiktok_browser_sessions")).rows[0]!.seconds);
  expect(await remaining()).toBeGreaterThan(890);
  const accountResult = await report(j, "account", { username: "customer_1", balance: 0 });
  expect((accountResult.rows[0] as any).result.expires_at).toBeTruthy();
  expect(await remaining()).toBeGreaterThan(1790);
  // Approval just before the old QR/review deadline gets a fresh payment window.
  await db.query("UPDATE tiktok_browser_sessions SET expires_at=now()+interval '1 second'");
  await db.query("UPDATE orders SET status='confirmed' WHERE id=$1", [order]);
  await approve(j); expect(await remaining()).toBeGreaterThan(290);
  await db.query("UPDATE tiktok_browser_sessions SET expires_at=now()+interval '1 second'");
  await report(j, "charge", quote); expect(await remaining()).toBeGreaterThan(110);
  await report(j, "done", { receipt: "PHASE_RECEIPT" });
});
it("rejects excess starts explicitly instead of stranding queued customers behind waiting accounts", async () => {
  await account();
  const second = randomUUID(), third = randomUUID();
  for (const id of [second, third]) { await db.query("INSERT INTO orders VALUES($1,'awaiting_confirmation','proof')", [id]); await db.query("INSERT INTO order_items VALUES($1,$2)", [id, product]); }
  await start(second); const j = (await claim())!; await report(j, "account", { username: "customer_2", balance: 10 });
  await expect(start(third)).rejects.toThrow("capacity");
  expect((await db.query("SELECT id FROM tiktok_browser_sessions WHERE status='queued'")).rows).toHaveLength(0);
});
