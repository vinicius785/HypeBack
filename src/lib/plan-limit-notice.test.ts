import { describe, expect, it } from "vitest";

import { parsePlanBlock, planBlockMessage } from "./plan-limit-notice";

describe("aviso de bloqueio por plano", () => {
  it("reconhece os dois erros e ignora outros 402", () => {
    expect(parsePlanBlock({ error: "PLAN_LIMIT_REACHED", feature: "campanhas", plan: "free", limit: 3 })).toEqual({ error: "PLAN_LIMIT_REACHED", feature: "campanhas", plan: "free", limit: 3 });
    expect(parsePlanBlock({ error: "PLAN_FEATURE_NOT_INCLUDED", feature: "franquias", plan: "free" })?.limit).toBeNull();
    expect(parsePlanBlock({ error: "PAYMENT_REQUIRED" })).toBeNull();
    expect(parsePlanBlock(null)).toBeNull();
  });

  it("diz qual plano e qual funcionalidade, com o limite quando há", () => {
    expect(planBlockMessage({ error: "PLAN_FEATURE_NOT_INCLUDED", feature: "franquias", plan: "free" })).toBe("O plano Free não inclui Franquias. Fale com a Hype para mudar de plano.");
    expect(planBlockMessage({ error: "PLAN_LIMIT_REACHED", feature: "campanhas", plan: "basic", limit: 3 })).toBe("Você atingiu o limite do plano Basic para Campanhas (3). Fale com a Hype para mudar de plano.");
    expect(planBlockMessage({ error: "PLAN_LIMIT_REACHED", feature: "outra", plan: "pro" })).toContain("“outra”");
  });
});
