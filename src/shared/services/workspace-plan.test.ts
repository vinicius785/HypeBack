import { describe, expect, it } from "vitest";

import { planAllows } from "./workspace-plan";

const plan = (enforced: boolean) => ({ enforced, features: { franquias: { enabled: false, limit: null }, lives_campanha: { enabled: true, limit: null } } });

describe("planAllows", () => {
  it("com a aplicação ligada, vale o que o plano diz; chave sem regra é liberada", () => {
    expect(planAllows(plan(true), "franquias")).toBe(false);
    expect(planAllows(plan(true), "lives_campanha")).toBe(true);
    expect(planAllows(plan(true), "integracoes")).toBe(true);
  });
  it("com a aplicação desligada na API, ou sem plano lido, tudo liberado", () => {
    expect(planAllows(plan(false), "franquias")).toBe(true);
    expect(planAllows(undefined, "franquias")).toBe(true);
  });
});

describe("planConfigAllows", () => {
  it("segue só o que o plano configura, mesmo com a aplicação desligada na API", async () => {
    const { planConfigAllows } = await import("./workspace-plan");
    expect(planConfigAllows(plan(false), "franquias")).toBe(false);
    expect(planConfigAllows(plan(false), "lives_campanha")).toBe(true);
    expect(planConfigAllows(plan(false), "sem_regra")).toBe(true);
    expect(planConfigAllows(undefined, "franquias")).toBe(false);
  });
});
