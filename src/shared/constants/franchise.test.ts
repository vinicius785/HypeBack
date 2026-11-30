import { describe, expect, it, vi } from "vitest";

// Lembrete antes de publicar: a flag precisa estar desligada enquanto a API não tem as rotas de franquia. Só roda no CI (a flag fica
// ligada no arquivo, de propósito, enquanto alguém olha a tela no preview local).
describe.skipIf(!process.env.CI)("flag de franquias", () => {
  it("fica desligada enquanto a API não tem as rotas de franquia (nada de franquia aparece)", async () => {
    const real = await vi.importActual<typeof import("./franchise")>("./franchise");
    expect(real.FRANCHISE_ENABLED).toBe(false);
  });
});
