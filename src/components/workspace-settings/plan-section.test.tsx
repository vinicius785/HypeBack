import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { WorkspacePlan } from "@/shared/services/workspace-plan";

const api = vi.hoisted(() => ({ plan: vi.fn(), abrir: vi.fn() }));
vi.mock("@/hooks/use-workspace-plan", () => ({ useWorkspacePlan: api.plan }));
vi.mock("@/lib/plan-site", async (orig) => ({
  ...(await orig<typeof import("@/lib/plan-site")>()),
  openPlanOnSite: api.abrir,
}));

import { PlanSection } from "./plan-section";

const plano = (over: Partial<WorkspacePlan> = {}): WorkspacePlan => ({
  enforced: true,
  audience: "workspace",
  plan: { code: "free", name: "Free" },
  source: "default",
  ends_at: null,
  features: {},
  ...over,
});

/** O estado que o gancho devolve, no formato que o componente lê. */
function comPlano(data: WorkspacePlan | undefined, over: Record<string, unknown> = {}) {
  api.plan.mockReturnValue({ data, isLoading: false, isError: false, refetch: vi.fn(), ...over });
}

const botao = () => screen.getByRole("button", { name: /Gerenciar plano|Abrindo/ });

beforeEach(() => {
  vi.clearAllMocks();
  api.abrir.mockResolvedValue(undefined);
});

describe("Plano nas configurações da marca", () => {
  it("enquanto o plano não chega, a ação fica desabilitada — não some", () => {
    comPlano(undefined, { isLoading: true });
    render(<PlanSection />);
    expect(screen.getByText("Carregando o plano…")).toBeInTheDocument();
    // Montada desde o começo, como no vizinho: o cabeçalho não se remonta quando o plano chega.
    expect(botao()).toBeDisabled();
  });

  it("falha na leitura: avisa e oferece tentar de novo", async () => {
    const refetch = vi.fn();
    comPlano(undefined, { isError: true, refetch });
    render(<PlanSection />);
    expect(screen.getByRole("alert")).toHaveTextContent("Não foi possível carregar o plano.");
    await userEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(refetch).toHaveBeenCalled();
  });

  it("com a leitura do plano falhada, quem paga ainda alcança a assinatura", async () => {
    // A ação não depende do plano lido: o código vem do workspace do cabeçalho. Desabilitar aqui prenderia
    // um cliente pagante fora da própria assinatura.
    comPlano(undefined, { isError: true });
    render(<PlanSection />);
    expect(botao()).toBeEnabled();
    await userEvent.click(botao());
    expect(api.abrir).toHaveBeenCalled();
  });

  it("plano de entrada: diz que não há assinatura", () => {
    comPlano(plano());
    render(<PlanSection />);
    expect(screen.getByText("Free")).toBeInTheDocument();
    expect(screen.getByText("É o plano de entrada, sem assinatura.")).toBeInTheDocument();
  });

  it("assinatura do site: diz onde ela foi contratada", () => {
    comPlano(plano({ source: "site", plan: { code: "pro", name: "Pro" } }));
    render(<PlanSection />);
    expect(screen.getByText("Assinatura contratada no site.")).toBeInTheDocument();
  });

  it("concessão da Hype com prazo: mostra a data", () => {
    comPlano(plano({ source: "manual", ends_at: "2027-01-31" }));
    render(<PlanSection />);
    expect(screen.getByText("Plano liberado pela Hype, até 31/01/2027.")).toBeInTheDocument();
  });

  it("concessão da Hype sem prazo: não inventa data", () => {
    comPlano(plano({ source: "manual", ends_at: null }));
    render(<PlanSection />);
    expect(screen.getByText("Plano liberado pela Hype.")).toBeInTheDocument();
  });

  it("a assinatura do site nunca mostra data, mesmo quando ends_at vem preenchido", () => {
    comPlano(plano({ source: "site", ends_at: "2027-01-31" }));
    render(<PlanSection />);
    expect(screen.getByText("Assinatura contratada no site.")).toBeInTheDocument();
    expect(screen.queryByText(/31\/01\/2027/)).not.toBeInTheDocument();
  });

  it("o nome do plano e a origem ficam no mesmo bloco, como na seção vizinha", () => {
    comPlano(plano({ plan: { code: "pro", name: "Pro" } }));
    const { container } = render(<PlanSection />);
    const bloco = container.querySelector(".st-plan-cur");
    expect(bloco?.querySelector("b")).toHaveTextContent("Pro");
    expect(bloco?.querySelector("p")).toHaveTextContent("É o plano de entrada, sem assinatura.");
  });

  it("enquanto abre, o botão diz Abrindo e não aceita um segundo clique", async () => {
    comPlano(plano());
    let liberar: () => void = () => {};
    api.abrir.mockReturnValue(new Promise<void>((r) => { liberar = r; }));
    render(<PlanSection />);
    await userEvent.click(botao());
    expect(botao()).toHaveTextContent("Abrindo…");
    expect(botao()).toBeDisabled();
    liberar();
    await waitFor(() => expect(botao()).toBeEnabled());
    expect(api.abrir).toHaveBeenCalledTimes(1);
  });
});
