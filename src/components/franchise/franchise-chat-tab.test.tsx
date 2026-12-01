import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/shared/constants/franchise", () => ({ FRANCHISE_ENABLED: true }));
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
  return { ...actual, useWorkspaceQueryKey: () => "ws-rede" };
});

import { setFranchiseMockRole } from "@/shared/services/franchise";

import { FranchiseChatTab } from "./franchise-chat-tab";

function renderTab() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <FranchiseChatTab top={<h2>Mensagens</h2>} onThreadChange={() => undefined} />
    </QueryClientProvider>,
  );
}

describe("chat entre a marca-mãe e as unidades", () => {
  beforeEach(() => {
    setFranchiseMockRole("franchisor");
  });

  it("a marca-mãe tem uma conversa por unidade, com a cidade e as não lidas", async () => {
    renderTab();
    const list = await screen.findByRole("list", { name: "Conversas com as unidades" });
    const rows = within(list).getAllByRole("button");
    expect(rows).toHaveLength(4);
    expect(within(list).getByText("Unidade Pinheiros")).toBeInTheDocument();
    expect(within(list).getByText("São Paulo/SP")).toBeInTheDocument();
    // a unidade 1 deixou uma mensagem sem ler
    expect(within(list).getByLabelText("1 não lida")).toBeInTheDocument();
    expect(screen.getByText("Escolha uma unidade na lista para conversar.")).toBeInTheDocument();
  });

  it("abrir a conversa mostra o histórico, marca como lida e permite escrever e enviar", async () => {
    const user = userEvent.setup();
    renderTab();
    await user.click(await screen.findByRole("button", { name: /Unidade Pinheiros/ }));
    const log = await screen.findByRole("log", { name: "Mensagens: Unidade Pinheiros" });
    expect(await within(log).findByText("Posso usar o mesmo roteiro do lançamento?")).toBeInTheDocument();
    await user.type(screen.getByPlaceholderText("Escreva para Unidade Pinheiros"), "Pode usar, só troca a oferta.{Enter}");
    expect(await within(log).findByText("Pode usar, só troca a oferta.")).toBeInTheDocument();
    // a lista mostra a última mensagem como minha
    await waitFor(() => expect(screen.getByText(/Você: Pode usar, só troca a oferta\./)).toBeInTheDocument());
    expect(screen.queryByLabelText("1 não lida")).toBeNull();
  });

  it("a unidade só conversa com a rede: uma conversa, nunca com as outras unidades", async () => {
    setFranchiseMockRole("unit");
    renderTab();
    const list = await screen.findByRole("list", { name: "Conversa com a marca-mãe" });
    expect(within(list).getAllByRole("button")).toHaveLength(1);
    expect(within(list).getByText("Rede Sabor & Cia")).toBeInTheDocument();
    expect(screen.queryByText("Unidade Savassi")).toBeNull();
    expect(screen.queryByPlaceholderText("Buscar unidade")).toBeNull();
    // já abre na conversa e a mensagem enviada pela marca-mãe chega para a unidade
    const log = await screen.findByRole("log", { name: "Mensagens: Rede Sabor & Cia" });
    expect(await within(log).findByText("Oi! Já deu uma olhada nas campanhas de dezembro?")).toBeInTheDocument();
  });
});
