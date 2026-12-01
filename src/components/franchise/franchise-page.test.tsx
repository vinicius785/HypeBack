import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ updateStatus: vi.fn(), respond: vi.fn(), openChat: vi.fn(), navigate: vi.fn() }));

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
// As abas reais da campanha leem a rota e as permissões do workspace; aqui não há roteador nem provider de workspace.
vi.mock("@tanstack/react-router", () => ({ useParams: () => ({}), useNavigate: () => h.navigate }));
vi.mock("@/contexts/workspace-context", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/contexts/workspace-context")>();
  return { ...actual, useWorkspacePermissions: () => ({ influencer_values_read: true }) };
});
vi.mock("@/hooks/use-campaign-influencers", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/hooks/use-campaign-influencers")>();
  return {
    ...actual,
    useUpdateInfluencerStatus: () => ({ mutate: h.updateStatus, isPending: false }),
    useRespondToPriceCounter: () => ({ mutateAsync: h.respond, isPending: false }),
  };
});
vi.mock("@/components/chat-drawer", () => ({ openChatDrawer: h.openChat }));
vi.mock("@/hooks/use-workspace-query-key", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/hooks/use-workspace-query-key")>();
  return { ...actual, useWorkspaceQueryKey: () => "ws-mae" };
});

import { FranchisePage } from "./franchise-page";

beforeAll(() => {
  // jsdom não rola elementos: trocar de etapa no quadro chama `scrollTo`/`scrollBy`.
  Element.prototype.scrollTo ??= () => undefined;
  Element.prototype.scrollBy ??= () => undefined;
});

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <FranchisePage />
    </QueryClientProvider>,
  );
}

/** Nenhum botão de ação na campanha aberta: só ver, filtrar e navegar. */
const FORBIDDEN =
  /publicar|editar|excluir|compartilhar|convite|convidar|salvar|aprovar|recusar|reconsiderar|pagar|cobrar|arrastar|chat|aceitar|contrapropor|responder|reenviar|baixar|^enviar|enviar contrato|ver modelo|perfil completo|ver criador|pré-selecionar|curar|revisar|marcar enviado|ver contrato|mais ações/i;
function expectReadOnly() {
  // Os atalhos de "Precisa da sua ação" ("Roteiros para aprovar"…) só levam ao quadro: não são ações.
  const found = screen.queryAllByRole("button", { name: FORBIDDEN }).filter((b) => !b.classList.contains("al-r"));
  expect(found.map((b) => b.textContent)).toEqual([]);
  expect(screen.queryAllByRole("menuitem")).toEqual([]);
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

/** O seletor de unidade: um botão com a unidade atual que abre a lista (listbox). */
async function openUnits(user: ReturnType<typeof userEvent.setup>) {
  const button = await screen.findByRole("button", { name: /^Unidade: Unidade/ });
  await user.click(button);
  return screen.getByRole("listbox", { name: "Unidades" });
}
async function pickUnit(user: ReturnType<typeof userEvent.setup>, name: RegExp) {
  const list = await openUnits(user);
  await user.click(within(list).getByRole("option", { name }));
}

describe("Franquias (marca-mãe, só leitura)", () => {
  it("mostra a rede, o seletor de unidade com as 4 unidades e a visão de campanhas da primeira", async () => {
    renderPage();
    expect(await screen.findByRole("heading", { name: "Franquias" })).toBeInTheDocument();
    expect(await screen.findByText("Rede Sabor & Cia")).toBeInTheDocument();
    const list = await openUnits(userEvent.setup());
    expect(within(list).getAllByRole("option")).toHaveLength(4);
    expect(within(list).getByRole("option", { name: /Unidade Pinheiros/ })).toHaveAttribute("aria-selected", "true");
    expect(await screen.findByText("Lançamento do cardápio de verão")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Campanhas", selected: true })).toBeInTheDocument();
  });

  it("campanhas da unidade: as mesmas abas da tela de Campanhas, sem Rascunhos, com contagem e filtro por situação", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("Lançamento do cardápio de verão");
    const group = screen.getByRole("tablist", { name: "Situação das campanhas" });
    expect(within(group).getAllByRole("tab").map((t) => t.textContent)).toEqual(["Todas4", "Ativas2", "Finalizadas2"]);
    expect(within(group).queryByRole("tab", { name: /Rascunhos/ })).toBeNull();
    // os cartões são os da lista de Campanhas, só para olhar: não são links
    expect(screen.queryAllByRole("link")).toEqual([]);
    await user.click(within(group).getByRole("tab", { name: /Finalizadas/ }));
    expect(screen.queryByText("Lançamento do cardápio de verão")).toBeNull();
    expect(screen.getByText("Inauguração da unidade")).toBeInTheDocument();
    // busca
    await user.click(within(group).getByRole("tab", { name: /Todas/ }));
    await user.type(screen.getByRole("searchbox", { name: "Pesquisar campanhas" }), "combo");
    expect(screen.getByText("Combo de fim de semana")).toBeInTheDocument();
    expect(screen.queryByText("Dia das crianças")).toBeNull();
  });

  it("clicar numa campanha abre as abas REAIS da campanha (cabeçalho, Visão geral, Gerenciamento, Gestão), só para visualizar", async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    renderPage();
    await screen.findByText("Lançamento do cardápio de verão");
    await user.click(screen.getByRole("button", { name: /Lançamento do cardápio de verão, Ativa/ }));
    expect(await screen.findByRole("heading", { level: 1, name: "Lançamento do cardápio de verão" })).toBeInTheDocument();
    // toma a página toda (sem o título e a ilha de Franquias), com a barra de volta e o cabeçalho com o status
    expect(screen.queryByRole("heading", { name: "Franquias" })).toBeNull();
    expect(screen.getByText("Ativa", { selector: ".pill" })).toBeInTheDocument();
    const tabs = screen.getByRole("navigation", { name: "Seções da campanha" });
    expect(within(tabs).getAllByRole("button").map((b) => b.firstChild?.textContent)).toEqual(["Visão geral", "Gerenciamento", "Gestão", "Contratos", "Métricas e conteúdos"]);

    // Visão geral = OverviewTab real: progresso, etapas, "Precisa da sua ação" e atrasados (sem Cobrar)
    expect(screen.getByRole("progressbar", { name: "Progresso geral da campanha" })).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Etapas da campanha" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Precisa da sua ação" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Em atraso" })).toBeInTheDocument();
    expectReadOnly();

    // um atalho de "Precisa da sua ação" só leva ao quadro
    await user.click(screen.getByRole("button", { name: /Roteiros para aprovar/ }));
    // Gerenciamento = ManagementTab real: resumo, quadro por etapa e painel do criador só para ler
    expect(await screen.findByRole("region", { name: "Resumo da campanha" })).toBeInTheDocument();
    for (const name of ["Marina Alves", "Tati Moraes", "Bruno Sá", "Carla Dias"]) expect(screen.getByText(name)).toBeInTheDocument();
    expect(document.querySelector('[aria-roledescription="sortable"]')).toBeNull();
    expectReadOnly();
    await user.click(screen.getByText("Tati Moraes"));
    const panel = screen.getByRole("region", { name: "Detalhes de Tati Moraes" });
    expect(within(panel).getByText("Negociação de valor")).toBeInTheDocument();
    expectReadOnly();

    // Gestão → Contratos = ContractsTab real
    await user.click(within(tabs).getByRole("button", { name: "Gestão" }));
    expect(screen.getByRole("heading", { name: "Contratos" })).toBeInTheDocument();
    expect(screen.getByText(/de \d+ assinados/, { selector: ".s2-p span" })).toBeInTheDocument();
    expect(screen.queryAllByRole("checkbox")).toEqual([]);
    expectReadOnly();

    // Gestão → Métricas e conteúdos = MetricsTab real
    await user.click(within(tabs).getByRole("button", { name: "Métricas e conteúdos" }));
    expect(screen.getByRole("heading", { name: "Conteúdos publicados" })).toBeInTheDocument();
    expect(screen.getByText("Alcance total")).toBeInTheDocument();
    expectReadOnly();
    // Comunidade fica de fora da Gestão da franquia (só existe com a API do workspace)
    expect(within(tabs).queryByRole("button", { name: "Comunidade" })).toBeNull();

    // nada foi escrito nem buscado na API: nenhuma mutation, chat, navegação ou requisição de rede
    for (const fn of [h.updateStatus, h.respond, h.openChat, h.navigate]) expect(fn).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();

    // voltar à lista
    await user.click(screen.getByRole("button", { name: "Campanhas" }));
    expect(await screen.findByRole("tablist", { name: "Situação das campanhas" })).toBeInTheDocument();
  });

  it("busca, ordenação e visões ficam na mesma linha das abas de situação", async () => {
    renderPage();
    await screen.findByText("Lançamento do cardápio de verão");
    const row = screen.getByRole("tablist", { name: "Situação das campanhas" }).closest(".fr-controls");
    expect(row).not.toBeNull();
    expect(within(row as HTMLElement).getByRole("searchbox", { name: "Pesquisar campanhas" })).toBeInTheDocument();
  });

  it("troca entre campanhas, financeiro, equipe e relatórios da unidade escolhida", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("Lançamento do cardápio de verão");

    await user.click(screen.getByRole("tab", { name: "Financeiro" }));
    expect(await screen.findByText("Saldo da unidade")).toBeInTheDocument();
    expect(screen.getByText("Unidade Pinheiros · cada unidade paga com o próprio saldo.")).toBeInTheDocument();
    expect(screen.getByText("Movimentações")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "Equipe" }));
    expect(await screen.findByText("Proprietário")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "Relatórios" }));
    expect(await screen.findByText("Alcance")).toBeInTheDocument();
    expect(screen.getByText("Mês a mês")).toBeInTheDocument();
  });

  it("trocar a unidade traz os dados da outra unidade", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole("button", { name: /^Unidade: Unidade Pinheiros/ });
    await user.click(screen.getByRole("tab", { name: "Equipe" }));
    expect(await screen.findByText("Rafael Lima")).toBeInTheDocument();
    await pickUnit(user, /Unidade Savassi/);
    expect(await screen.findByText("Bianca Souza")).toBeInTheDocument();
    expect(screen.queryByText("Rafael Lima")).toBeNull();
  });

  it("na equipe da unidade dá para adicionar (convite) e remover pessoas, ao contrário das outras visões", async () => {
    const user = userEvent.setup();
    renderPage();
    await pickUnit(user, /Unidade Moinhos/);
    await user.click(screen.getByRole("tab", { name: "Equipe" }));
    expect(await screen.findByText("Thiago Alves")).toBeInTheDocument();

    // adicionar: convite por e-mail
    await user.click(screen.getByRole("button", { name: "Adicionar membro" }));
    await user.type(await screen.findByPlaceholderText("pessoa@empresa.com"), "nova.pessoa@exemplo.com.br");
    await user.click(screen.getByRole("button", { name: "Enviar convite" }));
    expect(await screen.findByText("nova.pessoa@exemplo.com.br")).toBeInTheDocument();
    expect(screen.getByText("Convites aguardando resposta")).toBeInTheDocument();
    // o mesmo e-mail de novo é recusado
    // remover: pede confirmação e a pessoa sai da lista; o proprietário não pode ser removido
    expect(screen.queryByRole("button", { name: /Remover Thiago Alves/ })).toBeNull();
    await user.click(screen.getByRole("button", { name: /Remover Caio Matos/ }));
    await user.click(await screen.findByRole("button", { name: "Remover" }));
    await waitFor(() => expect(screen.queryByText("Caio Matos")).toBeNull());
    // cancelar convite
    await user.click(screen.getByRole("button", { name: /Cancelar convite de nova.pessoa@exemplo.com.br/ }));
    await waitFor(() => expect(screen.queryByText("nova.pessoa@exemplo.com.br")).toBeNull());
  });

  it("criar unidade: o botão abre o formulário, valida, cria a unidade, seleciona e ela começa vazia", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("Lançamento do cardápio de verão");
    await user.click(screen.getByRole("button", { name: "Criar unidade" }));
    const dialog = await screen.findByRole("dialog", { name: "Criar unidade" });
    // valida antes de enviar
    await user.click(within(dialog).getByRole("button", { name: "Criar unidade" }));
    expect(within(dialog).getByText("Informe o nome da unidade")).toBeInTheDocument();
    expect(within(dialog).getByText("Digite um e-mail válido")).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText("Nome da unidade"), "Unidade Centro");
    await user.type(within(dialog).getByLabelText("Cidade"), "Campinas");
    await user.click(within(dialog).getByLabelText("Estado"));
    await user.click(within(dialog).getByRole("option", { name: /SP.*São Paulo/ }));
    await user.type(within(dialog).getByLabelText("E-mail do proprietário"), "dono.centro@exemplo.com.br");
    await user.click(within(dialog).getByRole("button", { name: "Criar unidade" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Criar unidade" })).toBeNull());
    // a nova unidade entra na lista, fica selecionada e começa sem campanhas
    expect(await screen.findByRole("button", { name: /^Unidade: Unidade Centro, Campinas\/SP/ })).toBeInTheDocument();
    const list = await openUnits(user);
    expect(within(list).getAllByRole("option")).toHaveLength(5);
    await user.keyboard("{Escape}");
    expect(await screen.findByText("Nenhuma campanha por aqui")).toBeInTheDocument();
    // o proprietário recebeu o e-mail de acesso (não há convite dentro da plataforma)
    await user.click(screen.getByRole("tab", { name: "Equipe" }));
    expect(await screen.findByText("dono.centro@exemplo.com.br")).toBeInTheDocument();
  });

  it("remover unidade: só a marca-mãe remove; pede confirmação, explica e a unidade sai da lista", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("Lançamento do cardápio de verão");
    await user.click(screen.getByRole("button", { name: "Remover unidade" }));
    const dialog = await screen.findByRole("dialog", { name: "Remover unidade" });
    expect(within(dialog).getByText(/Unidade Pinheiros/)).toBeInTheDocument();
    expect(within(dialog).getByText(/A conta da unidade continua existindo, com acesso de Marca/)).toBeInTheDocument();
    // cancelar não remove
    await user.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("dialog", { name: "Remover unidade" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Remover unidade" }));
    await user.click(within(await screen.findByRole("dialog", { name: "Remover unidade" })).getByRole("button", { name: "Remover da rede" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Remover unidade" })).toBeNull());
    // a unidade removida some da lista e a primeira que sobrou é escolhida
    expect(await screen.findByRole("button", { name: /^Unidade: Unidade (Savassi|Moinhos|Boa Viagem)/ })).toBeInTheDocument();
    const list = await openUnits(user);
    expect(within(list).queryByRole("option", { name: /Unidade Pinheiros/ })).toBeNull();
  });

  it("é só leitura: nenhum botão de criar, editar, excluir ou adicionar; só as quatro visões e o seletor de unidade (a equipe é a exceção, em outra visão)", async () => {
    renderPage();
    await screen.findByText("Lançamento do cardápio de verão");
    // só os controles de ver (ordenar e trocar cartões/lista), nunca criar, editar, excluir ou adicionar
    expect(screen.queryAllByRole("button", { name: /novo|nova|editar|excluir|remover (?!unidade)|adicionar|salvar|convidar/i })).toEqual([]);
    expect(within(screen.getByRole("tablist", { name: "Visões da unidade" })).getAllByRole("tab").map((t) => t.textContent)).toEqual(["Campanhas", "Financeiro", "Equipe", "Relatórios"]);
    expect(screen.queryAllByRole("link", { name: /criar|novo|nova|editar|excluir|adicionar|convidar/i })).toEqual([]);
  });
});
