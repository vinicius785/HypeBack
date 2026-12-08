import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ adminGetStamped: vi.fn() }));

vi.mock("@/lib/admin/admin-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/admin/admin-client")>();
  return { ...actual, adminGetStamped: api.adminGetStamped };
});

import { toAdminApiError } from "@/lib/admin/admin-client";

import { ActiveSection } from "./active-tab";
import { ProfileSection } from "./creators-tab";
import { ACTIVE, ACTIVE_WITH_HISTORY, PROFILE, TIMELINE_MONTH, TIMELINE_WEEK } from "./growth-fixtures";
import { TimelineSection, timelineWindow } from "./growth-tab";

/** Um ano quase inteiro (330 dias): o gráfico agrupa por mês, 12 meses. */
const YEAR = { from: "2026-01-04", to: "2026-11-29" };
/** O mês corrente (29 dias): o gráfico agrupa por semana, 12 semanas. */
const MONTH = { from: "2026-11-01", to: "2026-11-29" };
const GENERATED = "2026-11-25T17:20:00.000Z";
type Source = Record<string, unknown | (() => unknown)>;

/** Responde por endpoint (`timeline`, `profile`); um valor que é função é chamado a cada consulta e pode rejeitar. */
function serve(overrides: Source = {}) {
  const table: Source = {
    timeline: (params: { granularity: string }) => (params.granularity === "week" ? TIMELINE_WEEK : TIMELINE_MONTH),
    profile: PROFILE,
    active: ACTIVE,
    ...overrides,
  };
  api.adminGetStamped.mockImplementation(async (path: string, params?: unknown) => {
    const name = path.split("/").pop() as string;
    const entry = table[name];
    const data = typeof entry === "function" ? (entry as (p?: unknown) => unknown)(params) : entry;
    return { data, generated_at: GENERATED, cached: false };
  });
}

function renderTab(node: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
}

const calls = (name: string) => api.adminGetStamped.mock.calls.filter(([path]) => String(path).endsWith(`/${name}`));

const withDeleted = (timeline: typeof TIMELINE_MONTH, deleted: number[]) => ({
  ...timeline,
  periods: timeline.periods.map((p, i) => ({ ...p, accounts_deleted: deleted[i] })),
});

beforeEach(() => {
  api.adminGetStamped.mockReset();
  serve();
});

describe("Ao longo do tempo", () => {
  it("uma linha verde de contas novas; sem o campo de excluídas, não há linha vermelha", async () => {
    renderTab(<TimelineSection period={YEAR} />);
    const section = (await screen.findByRole("heading", { name: "Ao longo do tempo" })).closest("section")!;
    const table = await within(section).findByRole("table", { name: "Contas novas e excluídas por período" });
    expect(within(table).getByRole("columnheader", { name: "Contas novas" })).toBeInTheDocument();
    expect(within(table).queryByRole("columnheader", { name: "Contas excluídas" })).toBeNull();
    expect(within(table).getByText("300")).toBeInTheDocument();
    expect(section.querySelectorAll("g.adm-gr-line")).toHaveLength(1);
    expect(section.querySelector('g.adm-gr-line[data-tone="good"]')).not.toBeNull();
    expect(section.querySelector('g.adm-gr-line[data-tone="bad"]')).toBeNull();
    expect(calls("timeline")[0][0]).toBe("/admin/dashboard/growth/timeline");
    expect(calls("timeline")[0][1]).toEqual({ granularity: "month", periods: 12 });
    // só a linha de contas novas: os outros gráficos antigos não existem mais
    expect(screen.queryByRole("table", { name: "Contas novas por período" })).toBeNull();
  });

  it("com contas excluídas, entra a linha vermelha ao lado da verde (período sem valor conta 0)", async () => {
    serve({ timeline: () => withDeleted(TIMELINE_MONTH, [5, 8, undefined as unknown as number]) });
    renderTab(<TimelineSection period={YEAR} />);
    const section = (await screen.findByRole("heading", { name: "Ao longo do tempo" })).closest("section")!;
    const table = await within(section).findByRole("table", { name: "Contas novas e excluídas por período" });
    expect(within(table).getByRole("columnheader", { name: "Contas excluídas" })).toBeInTheDocument();
    expect(section.querySelectorAll("g.adm-gr-line")).toHaveLength(2);
    expect(section.querySelector('g.adm-gr-line[data-tone="good"]')).not.toBeNull();
    expect(section.querySelector('g.adm-gr-line[data-tone="bad"]')).not.toBeNull();
    const rows = within(table).getAllByRole("row");
    expect(within(rows[1]).getAllByRole("cell").map((c) => c.textContent)).toEqual(["300", "5"]);
    expect(within(rows[3]).getAllByRole("cell").map((c) => c.textContent)).toEqual(["150", "0"]);
    const legend = section.querySelector(".adm-gr-legend")!;
    expect(within(legend as HTMLElement).getByText("Contas novas")).toBeInTheDocument();
    expect(within(legend as HTMLElement).getByText("Contas excluídas")).toBeInTheDocument();
  });

  it("a tabela lista os períodos e a nota diz que o último está em andamento", async () => {
    renderTab(<TimelineSection period={YEAR} />);
    const section = (await screen.findByRole("heading", { name: "Ao longo do tempo" })).closest("section")!;
    const table = await within(section).findByRole("table", { name: "Contas novas e excluídas por período" });
    expect(within(table).getByText("nov/2026")).toBeInTheDocument();
    expect(within(table).getByText("out/2026")).toBeInTheDocument();
    expect(within(section).getByText("Últimos 12 meses. O último período está em andamento.")).toBeInTheDocument();
    // sem filtro próprio: o gráfico segue o período do topo
    expect(within(section).queryByRole("group", { name: "Agrupar por" })).toBeNull();
    expect(within(section).queryByRole("group", { name: "Quantos períodos" })).toBeNull();
  });

  it("um período curto do topo (o mês) mostra as últimas 12 semanas", async () => {
    renderTab(<TimelineSection period={MONTH} />);
    const section = (await screen.findByRole("heading", { name: "Ao longo do tempo" })).closest("section")!;
    const weekTable = await within(section).findByRole("table", { name: "Contas novas e excluídas por período" });
    await within(weekTable).findByText("Semana de 23/11/2026");
    expect(calls("timeline").at(-1)![1]).toEqual({ granularity: "week", periods: 12 });
    expect(within(section).getByText("Últimas 12 semanas. O último período está em andamento.")).toBeInTheDocument();
  });

  it("timelineWindow: até 31 dias, 12 semanas; até 120, semanas que cobrem o intervalo; acima, meses (no máximo 36)", () => {
    expect(timelineWindow({ from: "2026-11-29", to: "2026-11-29" })).toEqual({ granularity: "week", periods: 12 });
    expect(timelineWindow({ from: "2026-11-23", to: "2026-11-29" })).toEqual({ granularity: "week", periods: 12 });
    expect(timelineWindow({ from: "2026-10-30", to: "2026-11-29" })).toEqual({ granularity: "week", periods: 12 });
    expect(timelineWindow({ from: "2026-09-01", to: "2026-11-29" })).toEqual({ granularity: "week", periods: 14 });
    expect(timelineWindow(YEAR)).toEqual({ granularity: "month", periods: 12 });
    expect(timelineWindow({ from: "2020-01-01", to: "2026-11-29" })).toEqual({ granularity: "month", periods: 36 });
    expect(timelineWindow({ from: "invalido", to: "2026-11-29" })).toEqual({ granularity: "week", periods: 12 });
  });

  it("sem períodos, avisa que não há o que mostrar", async () => {
    serve({ timeline: () => ({ granularity: "month", periods: [] }) });
    renderTab(<TimelineSection period={YEAR} />);
    expect(await screen.findByText("Sem períodos para mostrar")).toBeInTheDocument();
  });

  it("uma consulta que falha mostra o próprio erro", async () => {
    serve({
      timeline: () => {
        throw toAdminApiError(403, { error: "FORBIDDEN" });
      },
    });
    renderTab(<TimelineSection period={YEAR} />);
    const section = (await screen.findByRole("heading", { name: "Ao longo do tempo" })).closest("section")!;
    expect(await within(section).findByText("Sem permissão")).toBeInTheDocument();
  });
});

describe("Perfil dos criadores", () => {
  it("gênero em pizza: nomes traduzidos (chave nova como veio) com a porcentagem de cada fatia", async () => {
    renderTab(<ProfileSection />);
    const section = (await screen.findByRole("heading", { name: "Perfil dos criadores" })).closest("section")!;
    await within(section).findByText("Feminino");
    expect(within(section).getByRole("img", { name: "Criadores por gênero" })).toBeInTheDocument();
    const legend = section.querySelector(".adm-gr-pie-legend") as HTMLElement;
    const items = within(legend).getAllByRole("listitem").map((li) => li.textContent);
    // 6000 / 2500 / 40 / 1260 de 9800: quem informou do maior para o menor, "não informado" por último; menos de 1% vira "<1%"
    expect(items).toEqual(["Feminino6.00061%", "Masculino2.50026%", "nao-binario40<1%", "Não informado1.26013%"]);
    // o total fica no centro da pizza
    expect(section.querySelector(".adm-gr-pie-total")?.textContent).toBe("9.800");
    expect(section.querySelectorAll("circle.adm-gr-pie-slice")).toHaveLength(4);
    expect(calls("profile")[0][0]).toBe("/admin/dashboard/growth/profile");
  });

  it("região: o mapa traz um rótulo por estado, com a contagem de criadores", async () => {
    renderTab(<ProfileSection />);
    const section = (await screen.findByRole("heading", { name: "Região" })).closest("section")!;
    const map = await within(section).findByRole("group", { name: "Criadores por estado" });
    const states = within(map).getAllByRole("img");
    expect(states).toHaveLength(27);
    expect(within(map).getByRole("img", { name: "São Paulo: 3.000 criadores" })).toBeInTheDocument();
    expect(within(map).getByRole("img", { name: "Rio de Janeiro: 1.200 criadores" })).toBeInTheDocument();
    expect(within(map).getByRole("img", { name: "Acre: 0 criadores" })).toBeInTheDocument();
  });

  it("região: sem estado escolhido a legenda orienta; focar um estado mostra nome, quantidade e fatia; sair limpa", async () => {
    renderTab(<ProfileSection />);
    const section = (await screen.findByRole("heading", { name: "Região" })).closest("section")!;
    const map = await within(section).findByRole("group", { name: "Criadores por estado" });
    const info = section.querySelector(".adm-gr-map-info") as HTMLElement;
    expect(info).toHaveTextContent("Passe o mouse sobre um estado.");

    const sp = within(map).getByRole("img", { name: "São Paulo: 3.000 criadores" });
    fireEvent.focus(sp);
    expect(info).toHaveTextContent("São Paulo");
    expect(info).toHaveTextContent("3.000 criadores · 30,6%");
    expect(sp).toHaveAttribute("data-active", "true");

    fireEvent.blur(sp);
    expect(info).toHaveTextContent("Passe o mouse sobre um estado.");

    // com o mouse também; estado sem dado mostra 0 e 0,0%
    const ac = within(map).getByRole("img", { name: "Acre: 0 criadores" });
    fireEvent.mouseEnter(ac);
    expect(info).toHaveTextContent("Acre");
    expect(info).toHaveTextContent("0 criadores · 0,0%");
    fireEvent.mouseLeave(map);
    expect(info).toHaveTextContent("Passe o mouse sobre um estado.");
  });

  it("nichos: os 5 mais comuns (subnicho com o pai) e 'Sem nicho informado'", async () => {
    renderTab(<ProfileSection />);
    const section = (await screen.findByRole("heading", { name: "Perfil dos criadores" })).closest("section")!;
    const list = await within(section).findByRole("list", { name: /criadores por nicho/i });
    expect(within(list).getByText("Beleza")).toBeInTheDocument();
    expect(within(list).getByText("Subnicho · Maquiagem")).toBeInTheDocument();
    expect(within(list).getByText("Sem nicho informado")).toBeInTheDocument();
  });

  it("não mostra mais estado/cidade, seguidores por rede nem 'Sem endereço'", async () => {
    renderTab(<ProfileSection />);
    const section = (await screen.findByRole("heading", { name: "Perfil dos criadores" })).closest("section")!;
    await within(section).findByText("Feminino");
    expect(within(section).queryByText("Sem endereço")).toBeNull();
    expect(within(section).queryByRole("list", { name: /faixa de seguidores/i })).toBeNull();
  });

  it("uma consulta que falha mostra o próprio erro", async () => {
    serve({
      profile: () => {
        throw toAdminApiError(403, { error: "FORBIDDEN" });
      },
    });
    renderTab(<ProfileSection />);
    const section = (await screen.findByRole("heading", { name: "Perfil dos criadores" })).closest("section")!;
    expect(await within(section).findByText("Sem permissão")).toBeInTheDocument();
  });
});

describe("Base ativa", () => {
  it("as cinco janelas com a fatia da base, mais quem sumiu, e a base no rodapé", async () => {
    renderTab(<ActiveSection />);
    const section = (await screen.findByRole("heading", { name: "Base ativa" })).closest("section")!;
    await within(section).findByText("24 horas");
    // o rótulo de 1 dia é "24 horas", não "1 dia"
    expect(within(section).queryByText("1 dia")).toBeNull();
    for (const label of ["24 horas", "7 dias", "15 dias", "30 dias", "90 dias"]) {
      expect(within(section).getByText(label)).toBeInTheDocument();
    }
    expect(within(section).getByText("410")).toBeInTheDocument();
    expect(within(section).getByText("4,2% da base")).toBeInTheDocument();
    expect(within(section).getByText("49% da base")).toBeInTheDocument();
    // o rótulo não pode prometer mais do que o número é: churned_30_90 é só a faixa de 30 a 90 dias
    expect(within(section).getByText("Deixaram de usar")).toBeInTheDocument();
    expect(within(section).getByText("Usaram em 90 dias, não nos últimos 30")).toBeInTheDocument();
    expect(within(section).getByText("1.700")).toBeInTheDocument();
    expect(section.querySelector(".adm-gr-note")).toHaveTextContent("Base de 9.800 contas de criador.");
    expect(section.querySelector(".adm-gr-note")).toHaveTextContent("acesso ao Backoffice ou ao site não entra");
    // a grade é `quiet`, como as outras 5 do app: sem isso cada um dos 6 cartões ganha um selo "Posição atual"
    expect(section.querySelector(".adm-kind")).toBeNull();
    expect(calls("active")[0][0]).toBe("/admin/dashboard/growth/active");
  });

  it("histórico vazio não é falha: avisa que o registro diário ainda não começou, e os números ficam", async () => {
    renderTab(<ActiveSection />);
    const section = (await screen.findByRole("heading", { name: "Base ativa" })).closest("section")!;
    expect(await within(section).findByText("O histórico diário ainda não começou")).toBeInTheDocument();
    expect(within(section).getByText(/Os números acima não dependem dele/)).toBeInTheDocument();
    expect(section.querySelector("g.adm-gr-line")).toBeNull();
    // os números das janelas continuam lá
    expect(within(section).getByText("410")).toBeInTheDocument();
  });

  it("com histórico, o gráfico traz TRÊS das cinco janelas e a nota diz desde quando a série existe", async () => {
    serve({ active: ACTIVE_WITH_HISTORY });
    renderTab(<ActiveSection />);
    const section = (await screen.findByRole("heading", { name: "Base ativa" })).closest("section")!;
    const table = await within(section).findByRole("table", { name: "Criadores ativos por dia, em três janelas" });
    expect(within(table).getByRole("columnheader", { name: "24 horas" })).toBeInTheDocument();
    expect(within(table).getByRole("columnheader", { name: "7 dias" })).toBeInTheDocument();
    expect(within(table).getByRole("columnheader", { name: "30 dias" })).toBeInTheDocument();
    // 15 e 90 dias ficam de fora do gráfico: o desenho do projeto só distingue três linhas
    expect(within(table).queryByRole("columnheader", { name: "15 dias" })).toBeNull();
    expect(within(table).queryByRole("columnheader", { name: "90 dias" })).toBeNull();
    expect(section.querySelectorAll("g.adm-gr-line")).toHaveLength(3);
    expect(within(table).getByText("23/11/2026")).toBeInTheDocument();
    // o subtítulo é h3: a seção já abre com o h2 do AdminSection, e pular nível quebra a leitura por cabeçalhos
    expect(within(section).getByRole("heading", { level: 3, name: "Dia a dia" })).toBeInTheDocument();

    const notes = [...section.querySelectorAll(".adm-gr-note")].map((n) => n.textContent ?? "");
    expect(notes.some((t) => t.includes("A série começa em 23/11/2026"))).toBe(true);
    expect(notes.some((t) => t.includes("a foto de cada dia"))).toBe(true);
  });

  it("uma consulta que falha mostra o próprio erro", async () => {
    serve({
      active: () => {
        throw toAdminApiError(403, { error: "FORBIDDEN" });
      },
    });
    renderTab(<ActiveSection />);
    const section = (await screen.findByRole("heading", { name: "Base ativa" })).closest("section")!;
    expect(await within(section).findByText("Sem permissão")).toBeInTheDocument();
  });
});
