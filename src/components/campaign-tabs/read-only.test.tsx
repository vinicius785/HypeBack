/**
 * Modo só leitura das abas REAIS da campanha (usado pela visão da marca-mãe de uma franquia): as ações somem, nada é
 * escrito na API e as consultas da campanha ficam desligadas (os dados vêm prontos do provider).
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";

const h = vi.hoisted(() => ({
  updateStatus: vi.fn(),
  respond: vi.fn(),
  resend: vi.fn(),
  download: vi.fn(),
  openChat: vi.fn(),
  navigate: vi.fn(),
  niches: vi.fn(),
  profile: vi.fn(),
  contracts: vi.fn(),
  templates: vi.fn(),
  metricsMap: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  useParams: () => ({ campaignId: "rota-c1" }),
  useNavigate: () => h.navigate,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/components/chat-drawer", () => ({ openChatDrawer: h.openChat }));
vi.mock("@/contexts/workspace-context", () => ({ useWorkspacePermissions: () => ({ influencer_values_read: true }) }));
vi.mock("@/hooks/use-niches", () => ({ useNiches: (o?: unknown) => (h.niches(o), { data: [] }) }));
vi.mock("@/hooks/use-influencer-profile", () => ({ useInfluencerProfile: (id: string) => (h.profile(id), { data: undefined }) }));
vi.mock("@/hooks/use-campaign-influencers", () => ({
  useUpdateInfluencerStatus: () => ({ mutate: h.updateStatus, isPending: false }),
  useRespondToPriceCounter: () => ({ mutateAsync: h.respond, isPending: false }),
}));
vi.mock("@/hooks/use-campaign-contracts", () => ({
  useCampaignContracts: (id: string) => (h.contracts(id), { data: [], isLoading: false, refetch: vi.fn() }),
  useContractTemplates: (o?: unknown) => (h.templates(o), { data: [], isLoading: false }),
  useResendContract: () => ({ mutate: h.resend, isPending: false }),
  useDownloadContract: () => ({ mutate: h.download, isPending: false }),
}));
vi.mock("@/hooks/use-campaign-metrics", () => ({
  useCampaignContentsMetricsMap: (id: string, enabled?: boolean) => (h.metricsMap(id, enabled), { data: undefined }),
}));

import { toFlowParticipants } from "./campaign-flow";
import { mapUserStatusToKanbanColumn } from "./management-status-map";
import { ContractsTab } from "./contracts-tab";
import { ManagementTab } from "./management-tab";
import { MetricsTab } from "./metrics-tab";
import { OverviewTab } from "./overview-tab";
import { CampaignReadOnlyProvider } from "./read-only-context";
import type { FranchiseCampaignDetail } from "@/shared/services/franchise";
import { mockCampaignDetail } from "@/shared/services/franchise.mock";

let c: FranchiseCampaignDetail;
beforeAll(async () => {
  // jsdom não rola elementos: trocar de etapa no quadro chama `scrollTo`/`scrollBy`.
  Element.prototype.scrollTo ??= () => undefined;
  Element.prototype.scrollBy ??= () => undefined;
  // Os dados do adaptador de franquias, na forma que as abas reais esperam.
  c = mockCampaignDetail("mock-unit-1", "mock-unit-1-c1")!;
});
beforeEach(() => vi.clearAllMocks());

function ro(ui: ReactNode) {
  return render(
    <CampaignReadOnlyProvider campaignId={c.id} data={{ contracts: c.contracts, contentsMetrics: c.contents_metrics }}>
      {ui}
    </CampaignReadOnlyProvider>,
  );
}

/** Nenhuma escrita: nenhuma mutation, chat ou navegação para fora. */
function expectNoWrites() {
  for (const fn of [h.updateStatus, h.respond, h.resend, h.download, h.openChat, h.navigate]) expect(fn).not.toHaveBeenCalled();
}

const ACTIONS = /cobrar|recusar|reconsiderar|aprovar|aceitar|contrapropor|pagar|enviar|reenviar|baixar|abrir chat|perfil completo|ver criador|ver modelo|mais ações|pré-selecionar|convidar|curar|responder|revisar|marcar enviado|ver contrato/i;

describe("abas reais em modo só leitura", () => {
  it("Visão geral: mostra os atrasados sem o botão Cobrar; fora do modo só leitura o Cobrar continua lá", () => {
    const props = {
      participants: toFlowParticipants(c.participants),
      isLoading: false,
      progress: c.progress,
      reach: c.reach,
      engagement: c.engagement_pct,
      phases: c.phases,
      onGoTile: vi.fn(),
      onRemind: vi.fn(),
    };
    const { unmount } = ro(<OverviewTab {...props} />);
    expect(screen.getByRole("heading", { name: "Em atraso" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cobrar" })).toBeNull();
    unmount();
    render(<OverviewTab {...props} />);
    expect(screen.getByRole("button", { name: "Cobrar" })).toBeInTheDocument();
  });

  it("Gerenciamento: o quadro aparece inteiro, sem arrastar nem ações; o painel do criador abre só para ler", async () => {
    const user = userEvent.setup();
    const { container } = ro(
      <ManagementTab participants={c.participants} paymentType={c.payment_method} progress={c.progress} phases={c.phases} phasesWithFormats={c.phases} />,
    );
    // todos os criadores no quadro, em várias etapas
    for (const p of c.participants) expect(screen.getByText(p.name)).toBeInTheDocument();
    expect(container.querySelectorAll(".kcol").length).toBeGreaterThan(5);
    // cada criador cai na coluna da sua etapa (nenhum status desconhecido volta para Inscrições)
    for (const p of c.participants) {
      if (p.status !== "applications") expect(mapUserStatusToKanbanColumn(p.status ?? "")).not.toBe("applications");
    }
    const filled = [...container.querySelectorAll<HTMLElement>(".kcol")].filter((col) => col.querySelector(".kc"));
    expect(filled.length).toBeGreaterThanOrEqual(10);
    // cartões não são arrastáveis (sem os atributos do dnd-kit) e não há zona de recusa
    expect(container.querySelector('[aria-roledescription="sortable"]')).toBeNull();
    expect(screen.queryByRole("region", { name: "Zona para recusar o criador" })).toBeNull();
    expect(screen.queryAllByRole("button", { name: ACTIONS })).toEqual([]);
    // filtrar e trocar de etapa continuam
    await user.click(screen.getByRole("button", { name: "Roteiros" }));
    await user.click(screen.getByRole("button", { name: "Filtros" }));
    expect(screen.getByRole("dialog", { name: "Filtros do quadro" })).toBeInTheDocument();
    // abrir o painel de quem tem contraproposta: lê os valores, sem responder
    await user.click(screen.getByText("Tati Moraes"));
    const panel = screen.getByRole("region", { name: "Detalhes de Tati Moraes" });
    expect(within(panel).getByText("Negociação de valor")).toBeInTheDocument();
    expect(within(panel).getByText("Contraproposta do criador")).toBeInTheDocument();
    expect(within(panel).queryAllByRole("button", { name: ACTIONS })).toEqual([]);
    // outro criador, em etapa com decisão (conteúdo para aprovar): nada para decidir
    await user.click(screen.getByText("Luiza Prado"));
    expect(within(screen.getByRole("region", { name: "Detalhes de Luiza Prado" })).queryAllByRole("button", { name: ACTIONS })).toEqual([]);
    // nenhuma consulta da campanha nem do perfil, nenhuma escrita
    expect(h.niches).toHaveBeenCalledWith({ enabled: false });
    expect(h.profile.mock.calls.every(([id]) => id === "")).toBe(true);
    expectNoWrites();
  });

  it("Contratos: as linhas vêm do provider, sem selecionar, enviar, reenviar, baixar nem ver modelo", async () => {
    const user = userEvent.setup();
    ro(<ContractsTab influencers={[]} />);
    expect(h.contracts).toHaveBeenCalledWith("");
    expect(h.templates).toHaveBeenCalledWith({ enabled: false });
    const signed = c.contracts.find((x) => x.status === "signed")!;
    expect(screen.getByText(signed.influencer_name)).toBeInTheDocument();
    expect(screen.queryAllByRole("checkbox")).toEqual([]);
    // os filtros ("Para enviar", "Contratos para enviar") continuam; as ações de cada linha não
    expect(screen.queryAllByRole("button", { name: /^(enviar|reenviar|baixar|ver modelo|enviar contratos)$/i })).toEqual([]);
    // filtrar e abrir o detalhe continuam (só para ler)
    await user.click(screen.getByRole("button", { name: /Assinados/ }));
    await user.click(screen.getByText(signed.influencer_name));
    expect(screen.queryByRole("button", { name: /Baixar assinado|Reenviar|Enviar contrato/ })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Ver contrato" }));
    expect(screen.getByText("Detalhes do contrato")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Baixar contrato|Reenviar contrato/ })).toBeNull();
    expectNoWrites();
  });

  it("Métricas e conteúdos: usa as métricas prontas (sem consultar) e o conteúdo abre sem 'Ver criador'", async () => {
    const user = userEvent.setup();
    const { container } = ro(<MetricsTab contents={c.contents} campaignPhases={c.phases} topCities={c.top_cities} audienceByAge={c.audience_by_age} />);
    expect(h.metricsMap).toHaveBeenCalledWith(c.id, false);
    const published = c.contents.filter((x) => x.status === "published");
    expect(screen.getByText(`${published.length} conteúdos desta campanha`)).toBeInTheDocument();
    const cards = container.querySelectorAll<HTMLElement>(".mx-g article.mx-c");
    expect(cards.length).toBe(published.length);
    await user.click(cards[0]);
    const dialog = screen.getByRole("dialog", { name: "Conteúdo" });
    expect(within(dialog).queryByText("Métricas indisponíveis")).toBeNull();
    expect(within(dialog).queryByRole("button", { name: /Ver criador/ })).toBeNull();
    expectNoWrites();
  });
});
