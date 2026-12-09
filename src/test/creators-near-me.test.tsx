import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { Route } from "@/screens/(private)/(app)/creators";
import type { CatalogItem } from "@/shared/services/creators-catalog";

const catalog = vi.hoisted(() => ({ items: [] as CatalogItem[], cached: null as unknown }));
// Elenco da agência (marca = sem elenco): o catálogo de marca nunca mostra nada disso.
const agency = vi.hoisted(() => ({ is: false, roster: new Map<number, "invited" | "active">(), canInvite: true, catalogWrite: false, invite: vi.fn(), toast: { success: vi.fn(), error: vi.fn() } }));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options }),
  useSearch: () => ({}),
  useNavigate: () => vi.fn(),
}));
vi.mock("@/contexts/workspace-context", () => ({
  useWorkspaceContext: () => ({ selectedWorkspace: { id: "w1", name: "Marca" } }),
  useWorkspacePermissions: () => ({ catalog_read: true, catalog_write: agency.catalogWrite, influencers_invite: agency.canInvite }),
}));
vi.mock("sonner", () => ({ toast: agency.toast }));
vi.mock("@/hooks/use-agency-brands", () => ({ useIsAgencyWorkspace: () => agency.is }));
vi.mock("@/hooks/use-agency-roster", () => ({
  useRosterStatusMap: () => agency.roster,
  useAgencyRoster: () => ({ data: [...agency.roster].map(([id, status]) => ({ id: String(id), status })), isLoading: false }),
  useInviteToRoster: () => ({ mutate: agency.invite, isPending: false }),
  rosterErrorMessage: (_e: unknown, fallback: string) => fallback,
  isInvalidCommission: () => false,
}));
vi.mock("@/styles/agency-roster.css", () => ({}));
vi.mock("@/hooks/use-niches", () => ({ useNiches: () => ({ data: [] }) }));
vi.mock("@/hooks/use-influencer-lists", () => ({
  useInfluencerLists: () => ({ data: [], isLoading: false }),
  useInfluencerList: () => ({ data: undefined, isLoading: false }),
  useInfluencerMembershipMap: () => new Map(),
}));
vi.mock("@/hooks/use-influencer-accounts", () => ({ useInfluencerAccounts: () => ({}) }));
vi.mock("@/hooks/use-creators-catalog", () => {
  const mutation = () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false });
  return {
    // Resultado estável entre renders (como o do React Query), para a tela não entrar em laço.
    useCreatorsCatalog: () => {
      const cached = catalog.cached as { items: CatalogItem[]; result: unknown } | null;
      if (cached && cached.items === catalog.items) return cached.result;
      const result = {
        data: { pages: [{ items: catalog.items, hasMore: false, page: 1 }] },
        isLoading: false,
        isFetchingNextPage: false,
        hasNextPage: false,
        fetchNextPage: vi.fn(),
      };
      catalog.cached = { items: catalog.items, result };
      return result;
    },
    useCreateInfluencerList: mutation,
    useUpdateInfluencerList: mutation,
    useDeleteInfluencerList: mutation,
    useAddToInfluencerList: mutation,
    useRemoveFromInfluencerList: mutation,
  };
});
// Leaflet fica de fora: aqui só importa se o mapa está ou não na tela.
vi.mock("@/components/creators/near-me-map", async () => {
  const React = await import("react");
  return { NearMeMap: () => React.createElement("div", { "data-testid": "near-me-map" }) };
});
// Busca de cidade: devolve uma cidade pronta ao digitar (sem rede).
vi.mock("@/components/creators/city-picker", async () => {
  const React = await import("react");
  return {
    // O placeholder é desenhado porque é por ele que a tela diz qual lugar está valendo e com que raio.
    CityPicker: ({ onPick, placeholder }: { onPick: (c: unknown) => void; placeholder?: string }) =>
      React.createElement(React.Fragment, null, [
        React.createElement(
          "button",
          { key: "b", type: "button", onClick: () => onPick({ label: "Ribeirão Preto, São Paulo", name: "Ribeirão Preto", state: "São Paulo", lat: -21.17, lng: -47.81, radiusKm: 25 }) },
          "Escolher Ribeirão Preto",
        ),
        placeholder ? React.createElement("span", { key: "p" }, placeholder) : null,
      ]),
  };
});
vi.mock("@/components/influencer-profile/profile-drawer", () => ({ InfluencerProfileDrawer: () => null }));
vi.mock("@/components/influencer-lists/campaign-picker-modal", () => ({ CampaignPickerModal: () => null }));
vi.mock("@/components/influencer-lists/list-membership-modal", () => ({ ListMembershipModal: () => null }));
vi.mock("@/components/influencer-lists/invite-networks-modal", () => ({ InviteNetworksModal: () => null }));

const Page = (Route as unknown as { options: { component: () => React.ReactElement } }).options.component;

const creator = (id: number): CatalogItem => ({
  social_network: { id: 100 + id, type: "instagram", name: `Criador ${id}`, username: `criador${id}`, members: 1000, photo: null, engagement_percent: 3 },
  user: { id, name: `Criador ${id}`, photo: null, gender: null },
  niches: [],
  distance_km: id,
  approx_location: { lat: -23.55, lng: -46.63, precision_km: 1 },
});

beforeEach(() => {
  agency.is = false;
  agency.catalogWrite = false;
  agency.roster = new Map();
  agency.canInvite = true;
  agency.invite.mockReset();
  agency.toast.success.mockReset();
  agency.toast.error.mockReset();
  catalog.items = [creator(1), creator(2)];
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: {
      getCurrentPosition: (ok: (p: unknown) => void) => ok({ coords: { latitude: -23.55, longitude: -46.63 } }),
    },
  });
});

const mapButton = () => screen.getByRole("button", { name: "Mapa" });
const cardsButton = () => screen.getByRole("button", { name: "Cartões" });
const nearChip = () => screen.getByRole("button", { name: "Remover filtro Perto de mim" });

/** Abre o mapa e liga "Perto de mim" pelo botão do próprio mapa. */
async function openMapWithLocation() {
  render(<Page />);
  fireEvent.click(mapButton());
  fireEvent.click(screen.getByRole("button", { name: /Usar minha localização/ }));
  await screen.findByTestId("near-me-map");
}

function expectBackToCards() {
  expect(screen.queryByTestId("near-me-map")).toBeNull();
  expect(screen.queryByText("Descubra criadores por região")).toBeNull();
  expect(cardsButton()).toHaveAttribute("aria-pressed", "true");
  expect(screen.queryByRole("button", { name: "Remover filtro Perto de mim" })).toBeNull();
}

describe("Criadores · tirar 'Perto de mim' estando no mapa", () => {
  /**
   * Dentro do mapa não há chip de "Perto de mim": o commit 80c65a4 (#100) escondeu de propósito
   * (`nearOn && view !== "map"`), porque o mapa JÁ é a visão desse filtro. Quem está no mapa tira o
   * lugar pelo × da busca, que limpa e CONTINUA no mapa, mostrando o convite de novo — é o que o
   * `clearMapPlace` faz. Sair do mapa é outro caminho, e está nos dois testes abaixo.
   *
   * Até aqui este teste clicava num chip que a tela não desenha mais, e morria sem checar nada.
   */
  it("no mapa não há chip do filtro; o × limpa o lugar sem sair do mapa", async () => {
    await openMapWithLocation();
    expect(screen.queryByRole("button", { name: "Remover filtro Perto de mim" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Remover localização" }));
    expect(screen.queryByTestId("near-me-map")).toBeNull();
    expect(screen.getByText("Descubra criadores por região")).toBeInTheDocument();
    expect(mapButton()).toHaveAttribute("aria-pressed", "true");
  });

  /** O "Limpar filtros" vive no painel de filtros — na fileira de chips ele só aparece com chips, e no mapa não há. */
  it("'Limpar filtros' no painel também sai do mapa", async () => {
    await openMapWithLocation();
    fireEvent.click(screen.getByRole("button", { name: /^Filtros/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Limpar filtros" }));
    fireEvent.click(screen.getByRole("button", { name: "Aplicar filtros" }));
    expectBackToCards();
  });

  it("remover 'Perto de mim' no painel de filtros também sai do mapa", async () => {
    await openMapWithLocation();
    fireEvent.click(screen.getByRole("button", { name: /^Filtros/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Remover" }));
    fireEvent.click(screen.getByRole("button", { name: "Aplicar filtros" }));
    expectBackToCards();
  });

  it("nos cartões, tirar o filtro mantém os cartões", async () => {
    await openMapWithLocation();
    fireEvent.click(cardsButton());
    fireEvent.click(nearChip());
    expect(cardsButton()).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("button", { name: "Remover filtro Perto de mim" })).toBeNull();
  });
});

describe("Criadores · entrar no mapa sem localização", () => {
  it("continua oferecendo usar a localização (é o caminho de entrada do mapa)", () => {
    render(<Page />);
    fireEvent.click(mapButton());
    expect(screen.getByText("Descubra criadores por região")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Usar minha localização/ })).toBeInTheDocument();
    expect(mapButton()).toHaveAttribute("aria-pressed", "true");
  });
});

describe("Criadores · elenco da agência", () => {
  it("workspace de marca: nada de elenco (sem 'Meu elenco', sem selo, sem botão)", () => {
    render(<Page />);
    expect(screen.queryByRole("button", { name: "Meu elenco" })).toBeNull();
    expect(screen.queryByRole("button", { name: /para o elenco/ })).toBeNull();
    expect(screen.queryByText("No elenco", { selector: ".ccd-roster" })).toBeNull();
  });

  it("agência: os cartões marcam quem está no elenco ou foi convidado e convidar usa o id do criador", () => {
    agency.is = true;
    agency.roster = new Map([[1, "active"], [2, "invited"]]);
    catalog.items = [creator(1), creator(2), creator(3)];
    render(<Page />);
    // O recorte "No elenco" substitui o antigo botão "Meu elenco": não há controle duplicado na barra.
    expect(screen.queryByRole("button", { name: "Meu elenco" })).toBeNull();
    expect(screen.getByText("No elenco", { selector: ".ccd-roster" })).toBeInTheDocument();
    expect(screen.getByText("Convite enviado", { selector: ".ccd-roster" })).toBeInTheDocument();
    // Só quem ainda não tem vínculo ganha o botão de convidar.
    expect(screen.queryByRole("button", { name: "Convidar Criador 1 para o elenco" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Convidar Criador 2 para o elenco" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Convidar Criador 3 para o elenco" }));
    // O convite pede a comissão da agência (obrigatória) antes de sair.
    const dialog = within(screen.getByRole("dialog", { name: "Convidar para o elenco" }));
    fireEvent.click(dialog.getByRole("button", { name: "Enviar convite" }));
    expect(dialog.getByText("Informe a comissão.")).toBeInTheDocument();
    expect(agency.invite).not.toHaveBeenCalled();
    fireEvent.change(dialog.getByLabelText("Comissão da agência"), { target: { value: "12,5" } });
    fireEvent.click(dialog.getByRole("button", { name: "Enviar convite" }));
    expect(agency.invite).toHaveBeenCalledWith({ userId: 3, commissionPercent: 12.5 }, expect.any(Object));
  });

  it("agência: as abas são Todos, Favoritos e Meu elenco (com a contagem do elenco)", () => {
    agency.is = true;
    agency.catalogWrite = true;
    agency.roster = new Map([[1, "active"], [2, "invited"], [3, "active"]]);
    render(<Page />);
    const tabs = within(screen.getByRole("tablist", { name: "Recortes de criadores" }));
    expect(tabs.getAllByRole("tab").map((t) => t.textContent?.replace(/\d+$/, "").trim())).toEqual(["Todos", "Favoritos", "Meu elenco"]);
    // contagem = aceitos + convites pendentes; as subabas Ativos e Pendentes só abrem com Meu elenco ativo
    expect(tabs.getByRole("tab", { name: /Meu elenco/ })).toHaveTextContent("3");
  });

  it("marca: só Todos e Favoritos (sem elenco nem convites); sem permissão de escrita, só Todos", () => {
    agency.catalogWrite = true;
    const { unmount } = render(<Page />);
    const tabs = within(screen.getByRole("tablist", { name: "Recortes de criadores" }));
    expect(tabs.getAllByRole("tab").map((t) => t.textContent?.replace(/\d+$/, "").trim())).toEqual(["Todos", "Favoritos"]);
    unmount();
    agency.catalogWrite = false;
    render(<Page />);
    expect(within(screen.getByRole("tablist", { name: "Recortes de criadores" })).getAllByRole("tab")).toHaveLength(1);
  });

  it("convite aceito pela API avisa que o criador entra quando aceitar", () => {
    agency.is = true;
    agency.invite.mockImplementation((_id: number, opts: { onSuccess: () => void }) => opts.onSuccess());
    render(<Page />);
    fireEvent.click(screen.getByRole("button", { name: "Convidar Criador 1 para o elenco" }));
    fireEvent.change(screen.getByLabelText("Comissão da agência"), { target: { value: "15" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar convite" }));
    expect(agency.toast.success).toHaveBeenCalledWith(expect.stringContaining("entra no elenco quando aceitar"));
  });

  it("sem permissão de convidar, a agência vê o selo mas não o botão", () => {
    agency.is = true;
    agency.canInvite = false;
    agency.roster = new Map([[1, "active"]]);
    render(<Page />);
    expect(screen.getByText("No elenco", { selector: ".ccd-roster" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /para o elenco/ })).toBeNull();
  });

  /**
   * O commit 14b297c (#99) trocou o botão "Buscar outra cidade ou região" por um campo de busca
   * sempre presente na barra do mapa, então não há mais um passo antes de escolher o lugar. E o
   * lugar escolhido aparece no próprio campo, não num chip — que no mapa não existe (ver acima).
   */
  it("também oferece escolher outra região, sem passar pelo painel de filtros", async () => {
    render(<Page />);
    fireEvent.click(mapButton());
    fireEvent.click(screen.getByRole("button", { name: "Escolher Ribeirão Preto" }));
    await screen.findByTestId("near-me-map");
    expect(screen.getByText("Ribeirão Preto, São Paulo · 25 km")).toBeInTheDocument();
  });
});
