import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ adminGetStamped: vi.fn() }));

vi.mock("@/lib/admin/admin-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/admin/admin-client")>();
  return { ...actual, adminGetStamped: api.adminGetStamped };
});

vi.mock("@/hooks/admin/use-admin-overview", () => ({
  useAdminOverview: () => ({ data: undefined }),
  useAdminDashboardAlerts: () => ({ data: undefined }),
  useAdminRecentActivity: () => ({ data: undefined }),
}));

vi.mock("./use-dashboard-period", () => ({
  useDashboardPeriod: () => ({
    period: { preset: "month", from: "2026-10-01", to: "2026-10-31" },
    today: "2026-10-31",
    selectPreset: vi.fn(),
    setCustomRange: vi.fn(),
  }),
}));

vi.mock("./dashboard-news-island", () => ({
  DashboardNewsIsland: ({ controls }: { controls?: React.ReactNode }) => <div data-testid="island">{controls}</div>,
}));
vi.mock("./dashboard-stat-areas", () => ({ DashboardStatAreas: () => <section aria-label="Resumo">áreas de números</section> }));
vi.mock("./dashboard-attention", () => ({ DashboardAttention: () => <div>atenção</div> }));
vi.mock("./dashboard-activity", () => ({ DashboardActivity: () => <div>atividade</div> }));

import { AdminDashboardPage } from "./admin-dashboard-page";
import { ACTIVE, PROFILE, TIMELINE_MONTH } from "./growth/growth-fixtures";

const BY_NAME: Record<string, unknown> = {
  timeline: TIMELINE_MONTH,
  active: ACTIVE,
  profile: PROFILE,
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <AdminDashboardPage />
    </QueryClientProvider>,
  );
}

const calledNames = () => api.adminGetStamped.mock.calls.map(([path]) => String(path).split("/").pop());

beforeEach(() => {
  api.adminGetStamped.mockReset();
  api.adminGetStamped.mockImplementation(async (path: string) => {
    const name = path.split("/").pop();
    return { data: BY_NAME[name as string], generated_at: "2026-11-25T17:20:00.000Z", cached: false };
  });
});

const GROWTH_CALLS = ["timeline", "active"];
const CREATORS_CALLS = ["profile"];

/** Instala um IntersectionObserver falso que nunca dispara sozinho; `reach()` simula o bloco chegando perto da tela. */
function fakeObserver() {
  const observers: Array<{ callback: IntersectionObserverCallback; disconnect: ReturnType<typeof vi.fn> }> = [];
  class FakeObserver {
    disconnect = vi.fn();
    constructor(callback: IntersectionObserverCallback) {
      observers.push({ callback, disconnect: this.disconnect });
    }
    observe = vi.fn();
    unobserve = vi.fn();
    takeRecords = () => [];
  }
  vi.stubGlobal("IntersectionObserver", FakeObserver);
  return {
    observers,
    reach: () =>
      act(() => {
        observers.forEach(({ callback }) => callback([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));
      }),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("uma página só, sem abas", () => {
  it("não tem lista de abas nem abas; as seções são Resumo, Precisa de atenção, Atividade recente, Ao longo do tempo, Base ativa e Perfil dos criadores", async () => {
    renderPage();
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.queryByRole("tab")).toBeNull();
    expect(screen.getByRole("region", { name: "Resumo" })).toHaveTextContent("áreas de números");
    expect(await screen.findByRole("heading", { name: "Ao longo do tempo" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Base ativa" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Perfil dos criadores" })).toBeInTheDocument();
    expect(screen.getByText("atenção")).toBeInTheDocument();
    expect(screen.getByText("atividade")).toBeInTheDocument();
  });

  it("o seletor de período fica sempre visível, junto das seções de baixo", async () => {
    renderPage();
    expect(screen.getByTestId("island")).not.toBeEmptyDOMElement();
    expect(screen.getByRole("button", { name: "Este mês", pressed: true })).toBeInTheDocument();
    await screen.findByRole("heading", { name: "Ao longo do tempo" });
    expect(screen.getByTestId("island")).not.toBeEmptyDOMElement();
    expect(screen.getByRole("button", { name: "Este mês", pressed: true })).toBeInTheDocument();
  });

  it("sem IntersectionObserver (jsdom), as seções de baixo montam na hora e pedem os seus dados", async () => {
    renderPage();
    expect(await screen.findByRole("heading", { name: "Ao longo do tempo" })).toBeInTheDocument();
    await waitFor(() => expect(calledNames()).toEqual(expect.arrayContaining([...GROWTH_CALLS, ...CREATORS_CALLS])));
  });
});

describe("crescimento sob demanda", () => {
  it("com um observador que nunca dispara, as seções de baixo não montam e nada de crescimento é pedido", () => {
    const { observers } = fakeObserver();
    renderPage();
    expect(observers).toHaveLength(1);
    expect(screen.queryByRole("heading", { name: "Ao longo do tempo" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Perfil dos criadores" })).toBeNull();
    // o resto da página está lá
    expect(screen.getByRole("region", { name: "Resumo" })).toBeInTheDocument();
    expect(screen.getByTestId("island")).not.toBeEmptyDOMElement();
    for (const name of [...GROWTH_CALLS, ...CREATORS_CALLS]) expect(calledNames()).not.toContain(name);
    expect(api.adminGetStamped).not.toHaveBeenCalled();
  });

  it("ao chegar perto da tela, monta as seções de baixo, pede os dados e solta o observador", async () => {
    const { observers, reach } = fakeObserver();
    renderPage();
    expect(api.adminGetStamped).not.toHaveBeenCalled();

    reach();
    expect(await screen.findByRole("heading", { name: "Ao longo do tempo" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Base ativa" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Perfil dos criadores" })).toBeInTheDocument();
    await waitFor(() => expect(calledNames()).toEqual(expect.arrayContaining([...GROWTH_CALLS, ...CREATORS_CALLS])));
    expect(observers[0].disconnect).toHaveBeenCalled();
    const growth = screen.getByRole("heading", { name: "Ao longo do tempo" }).closest("section")!;
    await waitFor(() => expect(within(growth).getByRole("table", { name: "Contas novas e excluídas por período" })).toBeInTheDocument());
  });

  it("um disparo sem cruzar a tela (isIntersecting falso) não monta nada", () => {
    const { observers } = fakeObserver();
    renderPage();
    act(() => observers[0].callback([{ isIntersecting: false } as IntersectionObserverEntry], {} as IntersectionObserver));
    expect(screen.queryByRole("heading", { name: "Ao longo do tempo" })).toBeNull();
    expect(api.adminGetStamped).not.toHaveBeenCalled();
  });
});
