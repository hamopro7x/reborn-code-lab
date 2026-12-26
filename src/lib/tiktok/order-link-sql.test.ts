import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, expect, it } from "vitest";

let db: PGlite;
const order = "00000000-0000-4000-8000-000000000001";
const account = "00000000-0000-4000-8000-000000000002";
const otherAccount = "00000000-0000-4000-8000-000000000003";
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE TABLE orders(id uuid PRIMARY KEY,status text,payment_screenshot text);
    CREATE TABLE tiktok_accounts(id uuid PRIMARY KEY,display_name text);
    CREATE TABLE categories(id uuid PRIMARY KEY,slug text);
    CREATE TABLE products(id uuid PRIMARY KEY,category_id uuid);
    CREATE TABLE order_items(order_id uuid,product_id uuid);
    INSERT INTO orders VALUES('${order}','awaiting_confirmation','proof.png');
    INSERT INTO tiktok_accounts VALUES('${account}','Customer TikTok'),('${otherAccount}','Other TikTok');
    INSERT INTO categories VALUES('${order}','tiktok-coins');
    INSERT INTO products VALUES('${order}','${order}');
    INSERT INTO order_items VALUES('${order}','${order}');`);
  await db.exec(readFileSync("supabase/migrations/20261226164104_7212ad37-289e-4533-9ce4-e018863d12ab.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/20261226164114_7c4040c0-9b6f-4932-ae61-934808188ee6.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/20261226164436_8306a377-7d26-463d-90cb-73fbec8e0d86.sql", "utf8"));
  await db.exec(`INSERT INTO tiktok_order_oauth_states(state_hash,order_id,expires_at,used_at) VALUES('valid','${order}',now()+interval '10 minutes',now()),('unused','${order}',now()+interval '10 minutes',null),('expired','${order}',now()-interval '1 minute',now());`);
}, 20000);
afterAll(async () => { await db?.close(); });
it("links immediately after proof and never changes payment status", async () => {
  const result = await db.query<{ id: string }>(`SELECT tiktok_finish_order_link('valid',$1) AS id`, [account]);
  expect(result.rows[0]?.id).toBe(account);
  expect((await db.query<{ status: string }>(`SELECT status FROM orders WHERE id=$1`, [order])).rows[0]?.status).toBe("awaiting_confirmation");
});
it("keeps first account and accepts only idempotent same-account completion", async () => {
  await db.query(`SELECT tiktok_finish_order_link('valid',$1)`, [account]);
  await expect(db.query(`SELECT tiktok_finish_order_link('valid',$1)`, [otherAccount])).rejects.toThrow("already linked");
  expect((await db.query<{ account_id: string }>(`SELECT account_id FROM tiktok_order_links`)).rows[0]?.account_id).toBe(account);
});
it("rejects unused and expired consent sessions", async () => {
  for (const session of ["unused", "expired", "missing"]) await expect(db.query(`SELECT tiktok_finish_order_link($1,$2)`, [session, account])).rejects.toThrow("Invalid order linking session");
});
it("rejects completed orders, missing proof and non-recharge products", async () => {
  await db.exec(`UPDATE orders SET status='completed';`);
  await expect(db.query(`SELECT tiktok_finish_order_link('valid',$1)`, [account])).rejects.toThrow("not eligible");
  await db.exec(`UPDATE orders SET status='awaiting_confirmation',payment_screenshot=null;`);
  await expect(db.query(`SELECT tiktok_finish_order_link('valid',$1)`, [account])).rejects.toThrow("not eligible");
  await db.exec(`UPDATE orders SET payment_screenshot='proof'; UPDATE categories SET slug='other';`);
  await expect(db.query(`SELECT tiktok_finish_order_link('valid',$1)`, [account])).rejects.toThrow("Not a TikTok recharge order");
});
it("denies direct visitor/staff reads and execution of the service-only finalizer", async () => {
  const result = await db.query<{ role: string; can_read: boolean; can_execute: boolean }>(`SELECT r AS role,has_table_privilege(r,'public.tiktok_order_links','SELECT') AS can_read,has_function_privilege(r,'public.tiktok_finish_order_link(text,uuid)','EXECUTE') AS can_execute FROM unnest(ARRAY['anon','authenticated']) r`);
  expect(result.rows).toEqual([{ role: "anon", can_read: false, can_execute: false }, { role: "authenticated", can_read: false, can_execute: false }]);
});
it("allows existing account unlink while preserving the customer's name in order history", async () => {
  await db.query(`DELETE FROM tiktok_accounts WHERE id=$1`, [account]);
  expect((await db.query<{ account_id: string | null; display_name: string }>(`SELECT account_id,display_name FROM tiktok_order_links`)).rows[0]).toEqual({ account_id: null, display_name: "Customer TikTok" });
});
it("does not block the existing order-deletion path after order-item cleanup", async () => {
  await db.query(`DELETE FROM order_items WHERE order_id=$1`, [order]);
  await db.query(`DELETE FROM orders WHERE id=$1`, [order]);
  expect((await db.query(`SELECT * FROM tiktok_order_links`)).rows).toHaveLength(0);
  expect((await db.query(`SELECT * FROM tiktok_order_oauth_states`)).rows).toHaveLength(0);
});
