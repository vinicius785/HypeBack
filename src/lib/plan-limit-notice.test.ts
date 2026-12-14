import { afterEach, describe, expect, it, vi } from "vitest";

const sonner = vi.hoisted(() => ({ toast: { error: vi.fn() } }));
vi.mock("sonner", () => sonner);

import { parsePlanBlock, planBlockMessage, setPlanBlockAction, showPlanBlock } from "./plan-limit-notice";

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

describe("o botão do aviso", () => {
  afterEach(() => {
    setPlanBlockAction(null);
    sonner.toast.error.mockClear();
  });

  it("sem ninguém ligar a ação, o aviso é só texto e manda falar com a Hype — como sempre foi", () => {
    showPlanBlock({ error: "PLAN_FEATURE_NOT_INCLUDED", feature: "franquias", plan: "free" });
    const [texto, opcoes] = sonner.toast.error.mock.calls[0];
    expect(texto).toContain("Fale com a Hype para mudar de plano.");
    expect(opcoes).not.toHaveProperty("action");
  });

  it("com a ação ligada, o aviso ganha o botão e para de mandar falar com a Hype", () => {
    const abrir = vi.fn();
    setPlanBlockAction(abrir);
    showPlanBlock({ error: "PLAN_LIMIT_REACHED", feature: "campanhas", plan: "basic", limit: 3 });
    const [texto, opcoes] = sonner.toast.error.mock.calls[0];
    // A frase não pode mandar procurar a Hype tendo um caminho ali do lado.
    // A frase ainda diz o próximo passo; o botão é só o atalho.
    expect(texto).toBe("Você atingiu o limite do plano Basic para Campanhas (3). Mude de plano para continuar.");
    expect(texto).not.toContain("Fale com a Hype");
    expect(opcoes.action.label).toBe("Gerenciar plano");
    // Um aviso que pede decisão não pode sumir em 5 s.
    expect(opcoes.duration).toBe(12_000);
    opcoes.action.onClick();
    expect(abrir).toHaveBeenCalled();
  });

  it("desligada de novo, volta a ser só texto", () => {
    setPlanBlockAction(vi.fn());
    setPlanBlockAction(null);
    showPlanBlock({ error: "PLAN_FEATURE_NOT_INCLUDED", feature: "franquias", plan: "free" });
    const [texto, opcoes] = sonner.toast.error.mock.calls[0];
    expect(texto).toContain("Fale com a Hype");
    expect(opcoes).not.toHaveProperty("action");
  });
});
