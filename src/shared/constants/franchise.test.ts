import { describe, expect, it, vi } from "vitest";

// Quem vê Franquias é decidido pela API (vínculo e plano do workspace); a flag só existe para poder desligar tudo de uma vez.
describe("flag de franquias", () => {
  it("fica ligada: o acesso é decidido pelo vínculo e pelo plano que a API devolve", async () => {
    const real = await vi.importActual<typeof import("./franchise")>("./franchise");
    expect(real.FRANCHISE_ENABLED).toBe(true);
  });
});
