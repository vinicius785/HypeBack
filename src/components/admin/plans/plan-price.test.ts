import { describe, expect, it } from "vitest";

import { brlToCents, centsToBRL, priceLabel } from "./plan-price";

describe("preço do plano", () => {
  it("converte entre reais e centavos", () => {
    expect(brlToCents("1.790,00")).toBe(179000);
    expect(brlToCents("39,9")).toBe(3990);
    expect(brlToCents("189,90")).toBe(18990);
    expect(brlToCents("4990")).toBe(499000);
    expect(brlToCents("R$ 0")).toBe(0);
    expect(brlToCents("")).toBeNull();
    expect(brlToCents("abc")).toBeUndefined();
    expect(centsToBRL(18990)).toBe("189,90");
    expect(centsToBRL(null)).toBe("");
  });

  it("escreve o preço como a pessoa lê", () => {
    expect(priceLabel(3990, "monthly")).toBe("R$ 39,90 / mês");
    expect(priceLabel(499000, "yearly")).toBe("R$ 4.990,00 / ano");
    expect(priceLabel(0, null)).toBe("Grátis");
    expect(priceLabel(null, null)).toBe("Sem preço");
  });
});
