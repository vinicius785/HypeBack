import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/shared/constants/franchise", () => ({ FRANCHISE_ENABLED: true }));
// Estes testes exercitam o modo de demonstração (dados simulados, relatórios e convite de equipe); em produção essas partes ficam escondidas.
vi.mock("@/shared/services/franchise", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/shared/services/franchise")>()),
  FRANCHISE_IS_MOCK: true,
  FRANCHISE_HAS_REPORTS: true,
  FRANCHISE_HAS_TEAM_WRITE: true,
}));
// As rotas reais (vínculo e unidades) não existem nos testes: usam o armazenamento simulado.
vi.mock("@/shared/services/franchise-api", async () => {
  const m = await import("@/shared/services/franchise.mock");
  return {
    apiGetFranchiseLink: async () => m.mockLink(),
    apiListFranchiseUnits: async () => m.mockUnits(),
    apiCreateFranchiseUnit: async (i: Parameters<typeof m.mockCreateUnit>[0]) => m.mockCreateUnit(i),
    apiRemoveFranchiseUnit: async (id: string) => m.mockRemoveUnit(id),
    apiListFranchiseCampaigns: async (id: string) => m.mockCampaigns(id),
    apiGetFranchiseFinancial: async (id: string) => m.mockFinancial(id),
    apiGetFranchiseCampaignDetail: async (u: string, c: string) => m.mockCampaignDetail(u, c),
    apiGetFranchiseTeam: async (id: string) => m.mockTeam(id),
    apiGetFranchiseChatConversations: async () => m.mockChatConversations(),
    apiGetFranchiseChatMessages: async (_side: string, id: string) => m.mockChatMessages(id),
    apiSendFranchiseChatMessage: async (_side: string, id: string, body: string) => m.mockChatSend(id, body),
  };
});
vi.mock("@/hooks/use-workspace-query-key", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/hooks/use-workspace-query-key")>();
  return { ...actual, useWorkspaceQueryKey: () => "ws-unidade" };
});

import { setFranchiseMockRole } from "@/shared/services/franchise";

import { FranchiseUnitPage } from "./franchise-unit-page";

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <FranchiseUnitPage />
    </QueryClientProvider>,
  );
}

describe("Minha rede (a unidade da franquia)", () => {
  beforeEach(() => setFranchiseMockRole("unit"));

  it("mostra a rede, o vínculo ativo e o que a rede vê, sem nada das outras unidades nem da marca-mãe", async () => {
    renderPage();
    expect(await screen.findByRole("heading", { level: 1, name: "Minha rede" })).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Rede Sabor & Cia" })).toBeInTheDocument();
    expect(screen.getByText(/Vínculo ativo desde 12\/08\/2026\./)).toBeInTheDocument();
    const sees = screen.getByRole("heading", { name: "O que a rede vê da sua unidade" }).closest("section")!;
    for (const area of ["Campanhas", "Financeiro", "Relatórios", "Equipe"]) expect(within(sees).getByText(area)).toBeInTheDocument();
    expect(within(sees).getByText(/pode adicionar e remover pessoas da equipe/)).toBeInTheDocument();
    // a unidade nunca vê as irmãs: nenhuma lista nem seletor de unidades
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(screen.queryByText("Unidade Savassi")).toBeNull();
    expect(screen.queryByRole("button", { name: /Criar unidade/ })).toBeNull();
  });

  it("não há convite dentro da plataforma: a unidade foi cadastrada pela rede e entra com acesso de Marca", async () => {
    renderPage();
    await screen.findByRole("heading", { name: "Rede Sabor & Cia" });
    expect(screen.queryByRole("heading", { name: /Convite/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Aceitar|Recusar/ })).toBeNull();
    expect(screen.getByText(/Sua unidade foi cadastrada pela rede/)).toBeInTheDocument();
    const facts = screen.getByText("Seu acesso").closest("div")!;
    expect(within(facts).getByText("Marca")).toBeInTheDocument();
    expect(screen.getByText(/Você entra com o seu login e senha e usa a plataforma como uma Marca/)).toBeInTheDocument();
  });

  it("a unidade não sai da rede por conta própria: só a marca-mãe adiciona e remove unidades", async () => {
    renderPage();
    await screen.findByRole("heading", { name: "Rede Sabor & Cia" });
    expect(screen.queryByRole("heading", { name: /Sair da rede/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Sair da rede|Remover|Criar unidade/ })).toBeNull();
    expect(screen.getByText(/Só a rede cadastra e remove unidades/)).toBeInTheDocument();
  });

  it("os dados simulados permitem trocar o lado da rede", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole("heading", { name: "Rede Sabor & Cia" });
    const group = await screen.findByRole("group", { name: "Ver como (dados simulados)" });
    expect(within(group).getByRole("button", { name: "Unidade", pressed: true })).toBeInTheDocument();
    await user.click(within(group).getByRole("button", { name: "Marca-mãe" }));
    // visto do lado da marca-mãe, esta tela (da unidade) não tem rede para mostrar
    expect(await screen.findByText("Sua unidade não faz parte de nenhuma rede no momento.")).toBeInTheDocument();
    const again = await screen.findByRole("group", { name: "Ver como (dados simulados)" });
    expect(within(again).getByRole("button", { name: "Marca-mãe", pressed: true })).toBeInTheDocument();
  });
});
