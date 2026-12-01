import { describe, expect, it } from "vitest";

import { retryFinancialRead } from "./use-balance-movements";

const withStatus = (status: number) => Object.assign(new Error("x"), { status });

describe("retryFinancialRead", () => {
  it("não repete 401, 403 e 404 (repetir não muda a resposta)", () => {
    for (const status of [401, 403, 404]) expect(retryFinancialRead(0, withStatus(status))).toBe(false);
  });

  it("repete uma vez os outros erros", () => {
    expect(retryFinancialRead(0, withStatus(500))).toBe(true);
    expect(retryFinancialRead(1, withStatus(500))).toBe(false);
    expect(retryFinancialRead(0, new Error("rede"))).toBe(true);
  });
});
