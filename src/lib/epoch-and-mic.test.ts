import { describe, expect, it } from "vitest";
import { epochMs } from "./epoch-ms";
import { micErrorMessage } from "./mic-error";

describe("epochMs", () => {
  it("turns a seconds timestamp from internal deposits into milliseconds", () => {
    expect(epochMs("1797865215")).toBe(1797865215000);
  });
  it("keeps a millisecond timestamp unchanged", () => {
    expect(epochMs(1797865215000)).toBe(1797865215000);
  });
  it("returns 0 for a missing time", () => {
    expect(epochMs(undefined)).toBe(0);
  });
});

describe("micErrorMessage", () => {
  it("tells the user to allow the microphone when the browser blocks it", () => {
    const error = new Error("Permission denied"); error.name = "NotAllowedError";
    expect(micErrorMessage(error)).toContain("اسمح");
  });
  it("reports a missing microphone", () => {
    const error = new Error("Requested device not found"); error.name = "NotFoundError";
    expect(micErrorMessage(error)).toContain("مفيش ميكروفون");
  });
});
