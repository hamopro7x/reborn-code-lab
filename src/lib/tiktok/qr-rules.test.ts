import { describe, expect, it } from "vitest";
import { parseQrRedirect, qrStep, withClientTicket } from "./qr-rules";

describe("TikTok QR linking rules", () => {
  it("replaces the placeholder ticket in the scan URL", () => {
    expect(withClientTicket("aweme://authorize?authType=100&client_ticket=tobefilled&x=1", "abc_1"))
      .toBe("aweme://authorize?authType=100&client_ticket=abc_1&x=1");
    expect(withClientTicket("aweme://authorize?authType=100", "abc")).toBe("aweme://authorize?authType=100&client_ticket=abc");
  });
  it("reads the code from the confirmed redirect", () => {
    expect(parseQrRedirect("https://mag-pro1.com/api/public/tiktok-oauth/callback?code=a%2Ab&state=s"))
      .toEqual({ code: "a*b", redirectBase: "https://mag-pro1.com/api/public/tiktok-oauth/callback" });
    expect(parseQrRedirect("https://mag-pro1.com/cb?state=s")).toBeNull();
  });
  it("rejects a confirmed reply carrying another ticket", () => {
    expect(qrStep({ status: "confirmed", client_ticket: "mine" }, "mine")).toBe("confirmed");
    expect(qrStep({ status: "confirmed", client_ticket: "other" }, "mine")).toBe("failed");
    expect(qrStep({ status: "new", client_ticket: "" }, "mine")).toBe("wait");
    expect(qrStep({ status: "expired", client_ticket: "" }, "mine")).toBe("expired");
    expect(qrStep({ status: "utilised", client_ticket: "mine" }, "mine")).toBe("failed");
    expect(qrStep({ error: "invalid_request" }, "mine")).toBe("failed");
  });
});
