import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ code: vi.fn(), toast: { error: vi.fn() } }));
vi.mock("sonner", () => ({ toast: api.toast }));
vi.mock("@/shared/services/workspace-billing", async (orig) => ({
  ...(await orig<typeof import("@/shared/services/workspace-billing")>()),
  requestPlanCode: api.code,
}));

import { canManagePlan, openPlanOnSite } from "./plan-site";

const DESTINO = "https://www.hypeapp.com.br/planos/#code=abc";
const CODIGO = { code: "abc", expires_at: "2026-12-14T12:01:00Z", url_fragment: "#code=abc" };

const aba = { opener: {} as unknown, location: { replace: vi.fn() }, close: vi.fn() };

beforeEach(() => {
  vi.clearAllMocks();
  aba.location.replace = vi.fn();
  aba.close = vi.fn();
  api.code.mockResolvedValue(CODIGO);
  vi.stubGlobal("open", vi.fn(() => aba));
});
afterEach(() => vi.unstubAllGlobals());

describe("Abrir o plano no site", () => {
  it("abre a aba ANTES de pedir o código, e só depois a leva ao destino", async () => {
    // A resposta fica presa de propósito: é o único jeito de afirmar que a aba foi aberta enquanto a chamada
    // ainda não respondeu. Depois do `await` o navegador bloqueia a janela sem avisar.
    let liberar: (v: typeof CODIGO) => void = () => {};
    api.code.mockReturnValue(new Promise((r) => { liberar = r; }));
    const indo = openPlanOnSite();

    expect(window.open).toHaveBeenCalledWith("about:blank", "_blank");
    expect(aba.location.replace).not.toHaveBeenCalled();

    liberar(CODIGO);
    await indo;
    expect(aba.location.replace).toHaveBeenCalledWith(DESTINO);
  });

  it("o código vai no fragmento, que o navegador não envia a servidor nenhum", async () => {
    await openPlanOnSite();
    const url = new URL(aba.location.replace.mock.calls[0][0] as string);
    expect(url.hash).toBe("#code=abc");
    expect(url.search).toBe("");
  });

  it("com a janela bloqueada pelo navegador, vai na própria aba", async () => {
    vi.stubGlobal("open", vi.fn(() => null));
    const assign = vi.fn();
    vi.stubGlobal("location", { assign });
    await openPlanOnSite();
    expect(assign).toHaveBeenCalledWith(DESTINO);
  });

  it("se o código falha: avisa no formato da casa, fecha a aba e não navega", async () => {
    api.code.mockRejectedValue(new Error("Internal server error"));
    await openPlanOnSite();
    // Nunca a frase crua do servidor.
    expect(api.toast.error).toHaveBeenCalledWith("Não foi possível abrir o plano. Tente novamente.", { id: "plan-site" });
    expect(aba.close).toHaveBeenCalled();
    expect(aba.location.replace).not.toHaveBeenCalled();
  });

  it("recusa por permissão diz o motivo, em vez de mandar tentar de novo o impossível", async () => {
    const semPermissao = Object.assign(new Error("Você não tem permissão para esta ação neste workspace."), { status: 403 });
    api.code.mockRejectedValue(semPermissao);
    await openPlanOnSite();
    expect(api.toast.error).toHaveBeenCalledWith(
      "Você não tem permissão para gerenciar o plano. Fale com quem administra o workspace.",
      { id: "plan-site" },
    );
    expect(aba.close).toHaveBeenCalled();
  });

  it("as outras falhas continuam pedindo nova tentativa, que para elas é a atitude certa", async () => {
    api.code.mockRejectedValue(Object.assign(new Error("Service Unavailable"), { status: 503 }));
    await openPlanOnSite();
    expect(api.toast.error).toHaveBeenCalledWith("Não foi possível abrir o plano. Tente novamente.", { id: "plan-site" });
  });
});

describe("Quem pode mexer no plano", () => {
  it("proprietário e administrador da marca podem", () => {
    expect(canManagePlan("owner", false)).toBe(true);
    expect(canManagePlan("admin", false)).toBe(true);
  });

  it("os outros papéis da marca não podem", () => {
    for (const papel of ["member", "aprovador", "observador", "juridico", "financeiro", "analista", "cliente"]) {
      expect(canManagePlan(papel, false)).toBe(false);
    }
  });

  it("agência não pode, nem o proprietário dela — agência fica fora dos planos", () => {
    expect(canManagePlan("owner", true)).toBe(false);
    expect(canManagePlan("admin", true)).toBe(false);
  });

  it("sem papel conhecido, não pode", () => {
    expect(canManagePlan(undefined, false)).toBe(false);
  });
});

describe("Dois cliques seguidos", () => {
  it("o segundo não abre outra aba nem queima outro código", async () => {
    let liberar: (v: typeof CODIGO) => void = () => {};
    api.code.mockReturnValue(new Promise((r) => { liberar = r; }));
    const primeiro = openPlanOnSite();
    await openPlanOnSite();
    expect(window.open).toHaveBeenCalledTimes(1);
    expect(api.code).toHaveBeenCalledTimes(1);
    liberar(CODIGO);
    await primeiro;
  });

  it("depois que a primeira termina, abrir de novo volta a funcionar", async () => {
    await openPlanOnSite();
    await openPlanOnSite();
    expect(window.open).toHaveBeenCalledTimes(2);
  });
});
