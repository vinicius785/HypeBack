/**
 * Hype Points › Resumo. O que estes testes seguram, e por que cada um:
 *  - número que o servidor não apurou nunca vira "0" na tela (a regra da casa, e a razão do PR #121);
 *  - o que é posição de agora não muda quando a pessoa troca o período;
 *  - o rótulo da origem vem da API, inclusive para uma origem que esta tela não conhece;
 *  - as duas consultas são independentes: a que falha não derruba a outra;
 *  - sem as rotas no servidor, a tela diz isso em vez de mostrar zeros.
 */
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const client = vi.hoisted(() => ({ adminGet: vi.fn(), adminList: vi.fn() }));

vi.mock("@/lib/admin/admin-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/admin/admin-client")>();
  return { ...actual, adminGet: client.adminGet, adminList: client.adminList };
});

import { AdminApiError } from "@/lib/admin/admin-client";
import { renderAdminRoute, stubRoute, type TestRoute } from "@/test/render-admin-route";
import type { AdminFigure, AdminHypePointsSummary } from "@/shared/admin-platform.types";

import { AdminHypePointsSummaryPage } from "./summary-page";
import { validateHypePointsSearch } from "./summary-search";

/** São Paulo: 31/10/2026 12:00 (UTC-3). "Hoje" nos testes é sempre 2026-10-31. */
const NOW = new Date("2026-10-31T15:00:00.000Z");

const ROUTES: TestRoute[] = [
  { path: "/admin/hype-points", component: AdminHypePointsSummaryPage, validateSearch: validateHypePointsSearch },
  stubRoute("/admin/users/$userId"),
];

const renderPage = (url = "/admin/hype-points") => renderAdminRoute(ROUTES, url);

const count = (value: number | null, definition = "regra do servidor", kind: AdminFigure["kind"] = "realized"): AdminFigure => ({
  value,
  unit: "count",
  kind,
  definition,
});

const stock = (value: number | null, definition = "Posição de agora, não depende do período"): AdminFigure =>
  count(value, definition, "stock");

function makeSummary(over: Partial<AdminHypePointsSummary> = {}): AdminHypePointsSummary {
  return {
    period: { from: "2026-10-01", to: "2026-10-31" },
    generated_at: "2026-10-31T15:00:00.000Z",
    figures: {
      in_circulation: stock(1_234_567),
      in_circulation_suspended: stock(4_000),
      holders: stock(820),
      issued: count(50_000, "Soma dos ganhos no período"),
      reversed: count(300, "Soma dos estornos no período"),
      spent: count(12_500, "Extrato mais desbloqueio de aula, no período"),
    },
    reconciliation: {
      issued_all_time: count(900_000, "Tudo que já foi emitido"),
      reversed_all_time: count(5_000, "Tudo que já foi estornado"),
      spent_all_time: count(120_000, "Tudo que já foi gasto"),
    },
    by_source: [
      { action: "like", label: "Curtida na Comunidade", issued: 20_000, spent: 0 },
      { action: "post", label: "Publicação na Comunidade", issued: 15_000, spent: 0 },
      { action: "comment", label: "Comentário na Comunidade", issued: 9_000, spent: 0 },
      { action: "check_in", label: "Check-in diário", issued: 4_000, spent: 0 },
      { action: "referral", label: "Indicação de amigo", issued: 1_500, spent: 0 },
      { action: "popup", label: "Bônus de pop-up", issued: 500, spent: 0 },
      { action: "group_join", label: "Entrada em grupo da Comunidade", issued: 0, spent: 2_500 },
      { action: "lesson_unlock", label: "Aula desbloqueada", issued: 0, spent: 10_000 },
    ],
    ...over,
  };
}

const ROWS = [
  { user_id: 7, name: "Ana Prado", username: "anaprado", photo: null, status: "active" as const, hype_points: 9_800 },
  { user_id: 9, name: "Bruno Lima", username: null, photo: null, status: "suspended" as const, hype_points: 4_200 },
];

const listPage = (data: typeof ROWS, over: Partial<{ page: number; per_page: number; total: number }> = {}) => ({
  data,
  meta: { page: 1, per_page: 20, total: data.length, ...over },
});

/** O cartão de um número, pelo rótulo. */
/** Abre a folha que a seta da ilha mostra e devolve por onde ler dentro dela. */
async function folhaDaIlha(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: "Abrir o resumo dos Hype Points" }));
  return within(await screen.findByRole("region", { name: "Resumo dos Hype Points" }));
}

/** O número ao lado de um rótulo, dentro da folha. */
function valorNaFolha(folha: ReturnType<typeof within>, rotulo: string) {
  return folha.getByText(rotulo).parentElement?.querySelector("b")?.textContent ?? "";
}

function figureOf(label: string) {
  const card = screen.getByText(label, { selector: ".adm-fig-label" }).closest<HTMLElement>(".adm-fig");
  if (!card) throw new Error(`cartão "${label}" não encontrado`);
  return {
    value: card.querySelector(".adm-fig-value")?.textContent ?? "",
    kind: (card.querySelector(".adm-fig-kindline")?.textContent ?? "").replace(/^Tipo: /, ""),
  };
}

const rowsOf = (name: string) => within(screen.getByRole("table", { name })).getAllByRole("row").slice(1);

const summaryCalls = () => client.adminGet.mock.calls.filter(([path]) => path === "/admin/hype-points/summary");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  client.adminGet.mockReset();
  client.adminList.mockReset();
  client.adminGet.mockImplementation(async (path: string) => {
    if (path === "/admin/hype-points/summary") return makeSummary();
    throw new Error(`consulta inesperada: ${path}`);
  });
  client.adminList.mockImplementation(async () => listPage(ROWS));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/**
 * `findAllByText` e não `findByText` nas esperas de carregamento: o mesmo número aparece na ilha e na seção,
 * de propósito (o Financeiro faz igual com a custódia). Quem afirma o valor é `figureOf`, que procura pelo
 * cartão da seção (`.adm-fig-label`) e não enxerga a ilha.
 */
describe("Hype Points: resumo", () => {
  it("mostra os seis números, separando pelo rótulo a posição de agora do movimento do período", async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderPage();
    await screen.findAllByText("1.234.567");

    // Os dois que se olha de relance ficam na ilha, sempre à vista.
    expect(screen.getByRole("status", { name: "Em circulação: 1.234.567" })).toBeInTheDocument();
    expect(screen.getByRole("status", { name: "Emitidos no período: 50.000" })).toBeInTheDocument();

    // Os outros quatro ficam na folha que a seta abre.
    const folha = await folhaDaIlha(user);
    expect(valorNaFolha(folha, "Em contas suspensas")).toBe("4.000");
    expect(valorNaFolha(folha, "Pessoas com saldo")).toBe("820");
    expect(valorNaFolha(folha, "Gastos no período")).toBe("12.500");
    expect(valorNaFolha(folha, "Estornados no período")).toBe("300");

    // Com os cartões das seções fora, o selo "Posição atual"/"Realizado" não existe mais: quem separa as duas
    // naturezas agora é o RÓTULO — "no período" em cada número do período, ausente nos de posição de agora.
    expect(folha.queryByText("Pessoas com saldo no período")).not.toBeInTheDocument();
  });

  it("número que o servidor não apurou vira 'Não apurado', nunca 0", async () => {
    const summary = makeSummary();
    summary.figures.spent = { value: null, unit: "count", kind: "unavailable", definition: "As duas fontes não puderam ser somadas" };
    client.adminGet.mockImplementation(async () => summary);

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderPage();
    await screen.findAllByText("1.234.567");

    const folha = await folhaDaIlha(user);
    expect(valorNaFolha(folha, "Gastos no período")).toBe("Não apurado");
    expect(valorNaFolha(folha, "Gastos no período")).not.toBe("0");
  });

  it("não mostra dinheiro: os nove números são quantidade de pontos", async () => {
    renderPage();
    await screen.findAllByText("1.234.567");
    expect(document.body.textContent).not.toMatch(/R\$/);
  });

  it("a tabela de origens usa o rótulo que a API manda, inclusive para uma origem que a tela não conhece", async () => {
    const summary = makeSummary();
    summary.by_source = [
      ...summary.by_source,
      { action: "roleta_da_sorte", label: "Hype Points", issued: 777, spent: 0 },
    ];
    client.adminGet.mockImplementation(async () => summary);

    renderPage();
    await screen.findByText("Curtida na Comunidade");

    const linhas = rowsOf("Origens de Hype Points no período");
    expect(linhas).toHaveLength(9);
    expect(linhas[8]).toHaveTextContent("Hype Points");
    expect(linhas[8]).toHaveTextContent("777");
    // a origem desconhecida não some da tabela: se sumisse, a soma das partes ficaria menor que o total sem ninguém ver
    expect(screen.queryByText("roleta_da_sorte")).not.toBeInTheDocument();
  });

  it("a soma das origens fecha com Emitidos e Gastos do período", async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderPage();
    await screen.findByText("Curtida na Comunidade");

    const somaEmitidos = makeSummary().by_source.reduce((total, origem) => total + origem.issued, 0);
    const somaGastos = makeSummary().by_source.reduce((total, origem) => total + origem.spent, 0);
    expect(
      screen.getByRole("status", { name: `Emitidos no período: ${somaEmitidos.toLocaleString("pt-BR")}` }),
    ).toBeInTheDocument();
    const folha = await folhaDaIlha(user);
    expect(valorNaFolha(folha, "Gastos no período")).toBe(somaGastos.toLocaleString("pt-BR"));
  });

  it("trocar o período consulta o novo intervalo e mantém na tela o que é posição de agora", async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderPage("/admin/hype-points?from=2026-10-01&to=2026-10-31");
    await screen.findAllByText("1.234.567");

    await user.click(within(screen.getByRole("group", { name: "Período" })).getByRole("button", { name: "7 dias" }));

    await waitFor(() => expect(summaryCalls().length).toBeGreaterThan(1));
    const ultima = summaryCalls().at(-1);
    expect(ultima?.[1]).toMatchObject({ from: "2026-10-25", to: "2026-10-31" });
    // o total em circulação não depende do período: segue na ilha durante a troca
    expect(screen.getByRole("status", { name: "Em circulação: 1.234.567" })).toBeInTheDocument();
  });

  it("a lista traz nome, usuário e saldo, e marca a conta suspensa", async () => {
    renderPage();
    await screen.findByText("Ana Prado");
    const linhas = rowsOf("Pessoas com mais Hype Points");

    expect(linhas).toHaveLength(2);
    expect(linhas[0]).toHaveTextContent("Ana Prado");
    expect(linhas[0]).toHaveTextContent("@anaprado");
    expect(linhas[0]).toHaveTextContent("9.800");
    expect(linhas[1]).toHaveTextContent("Bruno Lima");
    expect(within(linhas[1]).getByText("Suspenso")).toBeInTheDocument();
  });

  it("buscar manda `search` para o servidor, com o nome do contrato", async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderPage();
    await screen.findByText("Ana Prado");

    await user.type(screen.getByRole("searchbox", { name: "Buscar pessoas" }), "ana{Enter}");

    await waitFor(() => {
      const ultima = client.adminList.mock.calls.at(-1);
      expect(ultima?.[1]).toMatchObject({ search: "ana" });
    });
  });

  it("um erro no resumo não derruba a lista: cada bloco mostra o seu estado", async () => {
    client.adminGet.mockRejectedValue(new AdminApiError({ status: 500, code: "SERVER_ERROR", message: "falhou" }));

    renderPage();

    expect(await screen.findByText("Não foi possível carregar")).toBeInTheDocument();
    expect(await screen.findByText("Ana Prado")).toBeInTheDocument();
  });

  it("sem as rotas no servidor, diz que o recurso não está disponível e não inventa número", async () => {
    const semRota = new AdminApiError({ status: 404, code: "ENDPOINT_UNAVAILABLE", message: "rota ausente" });
    client.adminGet.mockRejectedValue(semRota);
    client.adminList.mockRejectedValue(semRota);

    renderPage();

    expect(await screen.findAllByText("Recurso indisponível")).not.toHaveLength(0);
    expect(screen.queryByText("Total em circulação")).not.toBeInTheDocument();
    expect(screen.queryByText("0")).not.toBeInTheDocument();
  });

  it("enquanto o novo período é apurado, o carimbo não mostra o período anterior", async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderPage("/admin/hype-points?from=2026-10-01&to=2026-10-31");
    expect(await screen.findByText(/Período apurado:/)).toBeInTheDocument();

    // a consulta do novo período não responde: o controle já mostra os dias novos, o carimbo não pode
    // continuar carimbando os velhos
    client.adminGet.mockImplementation(() => new Promise(() => {}));
    await user.click(within(screen.getByRole("group", { name: "Período" })).getByRole("button", { name: "7 dias" }));

    expect(await screen.findByText("Apurando o novo período…")).toBeInTheDocument();
    expect(screen.queryByText(/Período apurado:/)).not.toBeInTheDocument();
  });

  it("se a consulta do novo período falha, o número do período anterior sai da tela em vez de passar por atual", async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderPage("/admin/hype-points?from=2026-10-01&to=2026-10-31");
    await screen.findAllByText("1.234.567");

    // a próxima consulta (outro período) falha; o resultado anterior segue na tela por `keepPreviousData`
    client.adminGet.mockRejectedValue(new AdminApiError({ status: 500, code: "SERVER_ERROR", message: "falhou" }));
    await user.click(within(screen.getByRole("group", { name: "Período" })).getByRole("button", { name: "7 dias" }));

    expect(await screen.findByText("Não foi possível carregar")).toBeInTheDocument();
    // o número do período anterior SAI da tela: nada de um valor velho parecendo o do período pedido
    expect(screen.queryByText("1.234.567")).not.toBeInTheDocument();
    expect(screen.queryByText(/Período apurado:/)).not.toBeInTheDocument();
  });

  it("o erro da lista traz 'Tentar de novo', e tentar de novo consulta outra vez", async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    client.adminList.mockRejectedValue(new AdminApiError({ status: 500, code: "SERVER_ERROR", message: "falhou" }));

    renderPage();
    const tabela = await screen.findByRole("table", { name: "Pessoas com mais Hype Points" });
    const tentar = await within(tabela).findByRole("button", { name: /Tentar de novo/i });

    client.adminList.mockImplementation(async () => listPage(ROWS));
    await user.click(tentar);

    expect(await screen.findByText("Ana Prado")).toBeInTheDocument();
  });

  it("a conferência mostra os três números do histórico e avisa que não fecham, sem calcular a diferença", async () => {
    renderPage();
    await screen.findAllByText("1.234.567");

    expect(figureOf("Emitidos desde o início").value).toBe("900.000");
    expect(figureOf("Gastos desde o início").value).toBe("120.000");
    expect(figureOf("Estornados desde o início").value).toBe("5.000");

    const conferencia = screen.getByRole("region", { name: "Conferência" });
    expect(conferencia).toHaveTextContent(/não fecham com o total em circulação/i);
    // 900.000 − 5.000 − 120.000 = 775.000: a tela NÃO mostra essa conta
    expect(screen.queryByText("775.000")).not.toBeInTheDocument();
  });
  it("a ilha traz, de relance, o que existe em circulação e o que entrou no período", async () => {
    renderPage();
    // A ilha é a casca que todas as outras áreas do Admin já tinham; aqui ela carrega os dois números-chave.
    expect(await screen.findByRole("status", { name: "Em circulação: 1.234.567" })).toBeInTheDocument();
    expect(screen.getByRole("status", { name: "Emitidos no período: 50.000" })).toBeInTheDocument();
  });

  it("a seta da ilha abre o resto dos números, e eles saem do servidor, não de conta feita aqui", async () => {
    renderPage();
    await screen.findAllByText("1.234.567");
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Abrir o resumo dos Hype Points" }));
    const folha = within(await screen.findByRole("region", { name: "Resumo dos Hype Points" }));
    expect(folha.getByText("820")).toBeInTheDocument();
    expect(folha.getByText("12.500")).toBeInTheDocument();
    // 4.000 em contas suspensas é PARTE do 1.234.567 em circulação: a folha mostra os dois sem somar nem
    // subtrair nada, porque qualquer conta feita aqui seria número que o servidor não mandou.
    expect(folha.getByText("4.000")).toBeInTheDocument();
  });


});
