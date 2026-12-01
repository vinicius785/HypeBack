import { describe, expect, it } from "vitest";

import { limitLabel, multiplierText, multiplierToHundredths } from "./multiplier";

describe("multiplicador de Hype Points", () => {
  it("guarda em centésimos e mostra como multiplicador", () => {
    expect(multiplierText("100")).toBe("1");
    expect(multiplierText("150")).toBe("1,5");
    expect(multiplierText("200")).toBe("2");
    expect(multiplierToHundredths("1,5")).toBe("150");
    expect(multiplierToHundredths("2")).toBe("200");
    expect(multiplierToHundredths("1.25")).toBe("125");
    expect(multiplierToHundredths("")).toBe("");
    expect(multiplierToHundredths("abc")).toBeNull();
  });

  it("descreve o limite para o resumo", () => {
    expect(limitLabel("hype_points_multiplicador", "150")).toBe("liberado, 1,5x");
    expect(limitLabel("campanhas_ativas", "5")).toBe("liberado, limite 5");
    expect(limitLabel("campanhas_ativas", "")).toBe("liberado, sem limite");
  });
});
