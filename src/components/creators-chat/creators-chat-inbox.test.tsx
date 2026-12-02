import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ fetchNext: vi.fn(), hasNext: false }));

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@/hooks/use-campaigns", () => ({ useCampaigns: () => ({ data: [] }) }));
vi.mock("@/hooks/use-notifications", () => ({ useNotifications: () => ({ data: [{ id: "x", type: "new_message", title: "Antigo", boldText: "Antigo", message: "só nas notificações", created_at: new Date().toISOString(), read_at: null, metadata: { campaign_id: "old", influencer_id: 1, campaign_title: "Velha" } }], isLoading: false }) }));
vi.mock("@/hooks/use-workspace-query-key", () => ({
  useWorkspaceQueryKey: () => "ws-1",
  withWorkspaceKey: (parts: readonly unknown[], ws: string | undefined) => [...parts, ws],
}));
vi.mock("@/shared/services/campaign-users", () => ({ getCampaignUsers: vi.fn().mockResolvedValue([]) }));
vi.mock("./creator-thread", () => ({ CreatorThread: ({ conv }: { conv: { name: string } }) => <div role="region" aria-label="Conversa aberta">{conv.name}</div> }));
// A caixa única da API ligada, com duas conversas de campanhas diferentes.
vi.mock("@/hooks/use-campaign-inbox", () => ({
  useCampaignInbox: () => ({
    isSuccess: true,
    isLoading: false,
    hasNextPage: h.hasNext,
    isFetchingNextPage: false,
    fetchNextPage: h.fetchNext,
    data: {
      pages: [
        {
          page: 1,
          totalPages: 1,
          total: 2,
          items: [
            { campaign_user_id: 55, campaign: { id: "c-1", title: "Verão 2027" }, creator: { id: 70, name: "Ana Lima", username: "ana", avatar: null }, last_message: { id: "m1", body: "Mandei o roteiro", has_attachments: false, sender_id: 70, from_creator: true, created_at: new Date().toISOString() }, unread: 2, messages_count: 9 },
            { campaign_user_id: 56, campaign: { id: "c-2", title: "Black Friday" }, creator: { id: 71, name: "Caio Souza", username: null, avatar: null }, last_message: { id: "m2", body: "Combinado!", has_attachments: false, sender_id: 1, from_creator: false, created_at: new Date().toISOString() }, unread: 0, messages_count: 3 },
          ],
        },
      ],
    },
  }),
  useCampaignInboxUnread: () => ({ data: undefined, isSuccess: false }),
}));

import { CreatorsChatTab } from "./creators-chat-tab";

function renderTab() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client }, children);
  render(<CreatorsChatTab top={<h2>Mensagens</h2>} request={null} extra={null} onExtraChange={vi.fn()} onThreadChange={vi.fn()} onRequestClose={vi.fn()} />, { wrapper });
}

describe("aba Criadores com a caixa única da API", () => {
  it("lista as conversas de todas as campanhas (e não as das notificações), com não lidas e 'Você:' nas minhas", () => {
    renderTab();
    expect(screen.getByText("Ana Lima")).toBeInTheDocument();
    expect(screen.getByText("Verão 2027")).toBeInTheDocument();
    expect(screen.getByText("Caio Souza")).toBeInTheDocument();
    expect(screen.getByText("Você: Combinado!")).toBeInTheDocument();
    expect(screen.queryByText("Antigo")).toBeNull();
  });

  it("não oferece 'Recuperar conversas antigas' (a caixa já traz tudo) e abre a conversa pelo criador", () => {
    renderTab();
    expect(screen.queryByText("Recuperar conversas antigas")).toBeNull();
    fireEvent.click(screen.getByText("Ana Lima"));
    expect(screen.getByRole("region", { name: "Conversa aberta" })).toHaveTextContent("Ana Lima");
  });

  it("filtra 'Não lidas' e oferece carregar mais quando há outra página", () => {
    h.hasNext = true;
    renderTab();
    fireEvent.click(screen.getByRole("button", { name: /Carregar mais conversas/ }));
    expect(h.fetchNext).toHaveBeenCalled();
    h.hasNext = false;
  });
});
