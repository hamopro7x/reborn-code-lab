import { describe, expect, it } from "vitest";
import { appendOrderCookie, parseOrderCookie } from "./order-cookie";

const A = "ORD-" + "A".repeat(32);
const B = "ORD-" + "B".repeat(32);

describe("guest order cookie", () => {
  it("keeps only well-formed order codes", () => {
    expect(parseOrderCookie(`${A}.fingerprint-123.${B}.' or 1=1`)).toEqual([A, B]);
    expect(parseOrderCookie(undefined)).toEqual([]);
    expect(parseOrderCookie("x".repeat(3000))).toEqual([]);
  });
  it("puts the newest order first without duplicates and caps the list", () => {
    expect(appendOrderCookie(`${A}.${B}`, B)).toBe(`${B}.${A}`);
    let raw = "";
    for (let i = 0; i < 30; i++) raw = appendOrderCookie(raw, "ORD-" + i.toString(16).toUpperCase().padStart(32, "0"));
    expect(parseOrderCookie(raw)).toHaveLength(20);
  });
  it("never stores a malformed code", () => {
    expect(appendOrderCookie(A, "device-fingerprint")).toBe(A);
  });
});
