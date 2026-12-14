import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ ws: vi.fn(), ligar: vi.fn(), abrir: vi.fn() }));
vi.mock("@/contexts/workspace-context", () => ({ useWorkspaceContext: api.ws }));
vi.mock("@/lib/plan-limit-notice", () => ({ setPlanBlockAction: api.ligar }));
vi.mock("@/lib/plan-site", async (orig) => ({
  ...(await orig<typeof import("@/lib/plan-site")>()),
  openPlanOnSite: api.abrir,
}));

import { PlanBlockAction } from "./plan-block-action";

const workspace = (role: string, account_type = "brand") =>
  api.ws.mockReturnValue({ selectedWorkspace: { id: "w1", role, account_type } });

beforeEach(() => vi.clearAllMocks());

describe("A ação do aviso de bloqueio", () => {
  it("liga para o proprietário da marca, e o botão abre o plano no site", () => {
    workspace("owner");
    render(<PlanBlockAction />);
    const run = api.ligar.mock.calls[0][0];
    expect(run).toBeTypeOf("function");
    run();
    expect(api.abrir).toHaveBeenCalled();
  });

  it("liga para o administrador", () => {
    workspace("admin");
    render(<PlanBlockAction />);
    expect(api.ligar.mock.calls[0][0]).toBeTypeOf("function");
  });

  it("não liga para os outros papéis — eles veriam um botão que a API recusa", () => {
    workspace("member");
    render(<PlanBlockAction />);
    expect(api.ligar).toHaveBeenCalledWith(null);
  });

  it("não liga na agência, nem para o proprietário dela", () => {
    workspace("owner", "agency");
    render(<PlanBlockAction />);
    expect(api.ligar).toHaveBeenCalledWith(null);
  });

  it("sem workspace escolhido, não liga", () => {
    api.ws.mockReturnValue({ selectedWorkspace: null });
    render(<PlanBlockAction />);
    expect(api.ligar).toHaveBeenCalledWith(null);
  });

  it("ao sair, desliga — senão o botão sobreviveria à troca de marca", () => {
    workspace("owner");
    const { unmount } = render(<PlanBlockAction />);
    api.ligar.mockClear();
    unmount();
    expect(api.ligar).toHaveBeenCalledWith(null);
  });

  it("não desenha nada", () => {
    workspace("owner");
    const { container } = render(<PlanBlockAction />);
    expect(container).toBeEmptyDOMElement();
  });
});
