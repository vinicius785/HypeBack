import { describe, expect, it } from "vitest";

import { FRANCHISE_HAS_REPORTS, FRANCHISE_HAS_TEAM_WRITE, FRANCHISE_IS_MOCK } from "./franchise";

// Em produção a tela de Franquias não pode mostrar dado inventado: sem barra de "dados simulados", sem relatórios nem convite de equipe
// enquanto a API não tiver essas rotas.
describe("franquias em produção", () => {
  it("não mostra a barra de dados simulados nem partes que a API ainda não tem", () => {
    expect(FRANCHISE_IS_MOCK).toBe(false);
    expect(FRANCHISE_HAS_REPORTS).toBe(false);
    expect(FRANCHISE_HAS_TEAM_WRITE).toBe(false);
  });
});
