import { describe, expect, it } from "vitest";
import { cardBrandMap, cardLast4 } from "./card-brand-map";

describe("cardBrandMap", () => {
  it("uses the saved card for transactions carrying the last 4 digits of its saved number", () => {
    const map = cardBrandMap([
      { pan4: "3160", fullNumber: "5412 7500 0000 4041", brand: "MasterCard" },
      { pan4: "4139", fullNumber: "4000000000006352", brand: "Visa" },
    ]);
    expect(map["4041"]).toBe("MasterCard");
    expect(map["6352"]).toBe("Visa");
    expect(map["3160"]).toBe("MasterCard");
  });
  it("leaves cards that were never saved without a brand", () => {
    expect(cardBrandMap([{ pan4: "9184", fullNumber: "", brand: "MasterCard" }])["0006"]).toBeUndefined();
  });
  it("saves the last 4 digits of the full number even when an older value is sent", () => {
    expect(cardLast4("5412 7500 0000 4041", "3160")).toBe("4041");
    expect(cardLast4("", "3160")).toBe("3160");
  });
});
