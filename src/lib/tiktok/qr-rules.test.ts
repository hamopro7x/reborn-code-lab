import { describe, expect, it } from "vitest";
import { parseQrRedirect, qrRedirectOrder, qrStep, withClientTicket } from "./qr-rules";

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
    expect(parseQrRedirect({ redirect_uri: "https%3A%2F%2Fmag-pro1.com%2Fcb%3Fcode%3Dabc%26state%3Ds" }))
      .toEqual({ code: "abc", redirectBase: "https://mag-pro1.com/cb" });
    expect(parseQrRedirect({ code: "raw-code_1" })).toEqual({ code: "raw-code_1", redirectBase: null });
    expect(parseQrRedirect({ redirect_uri: "", code: "" })).toBeNull();
  });
  it("rejects a confirmed reply carrying another ticket", () => {
    expect(qrStep({ status: "confirmed", client_ticket: "mine" }, "mine")).toBe("confirmed");
    expect(qrStep({ status: "confirmed", client_ticket: "other" }, "mine")).toBe("failed");
    expect(qrStep({ status: "new", client_ticket: "" }, "mine")).toBe("wait");
    expect(qrStep({ status: "expired", client_ticket: "" }, "mine")).toBe("expired");
    expect(qrStep({ status: "utilised", client_ticket: "mine" }, "mine")).toBe("failed");
    expect(qrStep({ error: "invalid_request" }, "mine")).toBe("failed");
  });
  it("offers the registered address first only when TikTok names another one", () => {
    const registered = "https://mag-pro1.com/api/public/tiktok-oauth/callback";
    expect(qrRedirectOrder(registered, null)).toEqual([null, registered]);
    expect(qrRedirectOrder(registered, registered)).toEqual([null, registered]);
    expect(qrRedirectOrder(registered, "https://other.example/cb")).toEqual([registered, null, "https://other.example/cb"]);
  });
});
