import { expect, it } from "vitest";
import { approvalSchema, browserSessionView, workerSchema, type BrowserSession } from "./browser-rules";
const id = "00000000-0000-4000-8000-000000000001";
const row: BrowserSession & { claim_token: string; approved_at: string | null; lease_until: string } = { id, generation: id, status: "qr_ready", qr_image: "data:image/png;base64,eA==", username: null, balance: null, coins: null, max_minor: null, currency: null, expires_at: "2030-01-01T00:00:00Z", receipt: null, can_restart: false, claim_token: "private-worker-fence", approved_at: null, lease_until: "2030-01-01T00:00:00Z" };
it("never returns claim credentials, lease or approval identity in customer DTO", () => {
  const view = browserSessionView(row, 0);
  expect(view).not.toHaveProperty("claim_token"); expect(view).not.toHaveProperty("approved_at"); expect(view).not.toHaveProperty("lease_until");
  expect(view.qr_image).toBe(row.qr_image);
});
it("hides expired QR and makes interrupted payment uncertain instead of retryable", () => {
  expect(browserSessionView(row, Date.parse("2031-01-01")).qr_image).toBeNull();
  const view = browserSessionView({ ...row, status: "charging", approved_at: "2026-01-01" }, Date.parse("2031-01-01"));
  expect(view.status).toBe("uncertain"); expect(view.can_restart).toBe(false);
});
it("does not expose QR after successful sign-in", () => { expect(browserSessionView({ ...row, status: "authenticated" }, 0).qr_image).toBeNull(); });
it("keeps an admin-confirmed balance read terminal and restartable without exposing QR", () => {
  const view = browserSessionView({ ...row, status: "balance_read", qr_image: null, username: "linked_handle", balance: 28 }, Date.parse("2035-01-01"));
  expect(view.status).toBe("balance_read");
  expect(view.balance).toBe(28);
  expect(view.qr_image).toBeNull();
  expect(view.can_restart).toBe(true);
});
it("rejects malformed or out-of-bound approvals", () => {
  const good = { order_id: id, generation: id, username: "customer_1", coins: 30, max_minor: 250, currency: "USD" };
  expect(approvalSchema.safeParse(good).success).toBe(true);
  for (const bad of [{ ...good, coins: 0 }, { ...good, coins: 1.5 }, { ...good, max_minor: -1 }, { ...good, username: "" }, { ...good, currency: "JPY" }]) expect(approvalSchema.safeParse(bad).success).toBe(false);
});
it("worker API refuses cookie/password payloads, arbitrary QR URLs and giant images", () => {
  const good = { action: "report", id, generation: id, claim_token: id, event: "qr", data: { qr: "data:image/png;base64,eA==" } };
  expect(workerSchema.safeParse(good).success).toBe(true);
  for (const data of [{ cookies: "secret" }, { password: "secret" }, { qr: "https://evil.example/qr" }, { qr: "data:image/png;base64," + "A".repeat(180000) }]) expect(workerSchema.safeParse({ ...good, data }).success).toBe(false);
});
