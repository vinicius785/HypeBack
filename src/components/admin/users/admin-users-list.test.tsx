import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const client = vi.hoisted(() => ({ adminList: vi.fn(), adminGet: vi.fn() }));

// A ilha de Pessoas tem os testes dela (e faz consultas próprias de 1 item): aqui só interessa a lista.
vi.mock("@/contexts/auth-context", () => ({ useAuth: () => ({ user: { id: 1, platform_role: "admin", is_platform_admin: true }, setUser: vi.fn() }) }));
vi.mock("@/components/admin/people/people-island", () => ({ PeopleIsland: ({ children }: { children?: React.ReactNode }) => <>{children}</> }));
vi.mock("@/lib/admin/admin-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/admin/admin-client")>();
  return { ...actual, adminList: client.adminList, adminGet: client.adminGet };
});

import { toAdminApiError } from "@/lib/admin/admin-client";
import { createAdminListSearchValidator } from "@/lib/admin/list-query";

import { forgetListSearch, recalledListSearch } from "@/lib/admin/list-memory";

import { ADMIN_USERS_LIST_CONFIG } from "./admin-users-config";
import { AdminUsersList } from "./admin-users-list";
import {
  DAY,
  HOUR,
  NOW_ISO,
  WS_AURORA,
  WS_BELA,
  WS_CAFE,
  WS_LUME,
  ago,
  listResult,
  makeLink,
  makeUserListItem,
  makeWorkspaceItem,
  pageMeta,
} from "./admin-users-test-data";
import { currentSearch, renderRoutes, stubRoute, type TestRoute } from "./admin-users-test-utils";

const ROUTES: TestRoute[] = [
  { path: "/admin/users", component: AdminUsersList, validateSearch: createAdminListSearchValidator(ADMIN_USERS_LIST_CONFIG) },
  stubRoute("/admin/users/$userId"),
  stubRoute("/admin/workspaces/$workspaceId"),
];

const BERNARDO = makeUserListItem({
  id: 9,
  name: "Bernardo Medeiros Moraes",
  email: "bernardo@cafeserraverde.com.br",
  workspaces_count: 5,
  workspaces: [
    makeLink({ workspace: { id: WS_CAFE, name: "Café Serra Verde" }, role: "owner" }),
    makeLink({ workspace: { id: WS_LUME, name: "Studio Lume Fotografia" }, role: "admin" }),
    makeLink({ workspace: { id: WS_AURORA, name: "Aurora Beauty Studio" }, role: "member" }),
  ],
  created_at: "2025-03-10T12:00:00.000Z",
  last_session_at: ago(3 * HOUR),
});
const LARISSA = makeUserListItem({
  id: 3,
  name: "Larissa Ribeiro",
  email: "larissa@hype.com",
  kind: "agency",
  status: "suspended",
  workspaces_count: 1,
  workspaces: [makeLink({ workspace: { id: WS_BELA, name: "Boutique Bela Moda" }, role: "observador" })],
  created_at: "2024-08-01T12:00:00.000Z",
  last_session_at: null,
});
const RAFAEL = makeUserListItem({
  id: 2,
  name: "Rafael Teixeira",
  email: "rafael@hype.com",
  kind: "admin",
  is_platform_admin: true,
  workspaces_count: 0,
  workspaces: [],
  created_at: "2024-01-15T12:00:00.000Z",
  last_session_at: ago(5 * DAY),
});
const USERS = [BERNARDO, LARISSA, RAFAEL];

function usersCalls() {
  return client.adminList.mock.calls.filter((call) => call[0] === "/admin/users");
}
function lastUsersParams() {
  return usersCalls().at(-1)?.[1] as Record<string, unknown>;
}

/** Servidor de mentira: devolve os usuários de teste com a paginação pedida (ou o que o teste fixar em `total`). */
function serve(options: { rows?: typeof USERS; total?: number; definitions?: Record<string, string> } = {}) {
  const rows = options.rows ?? USERS;
  client.adminList.mockImplementation(async (path: string, params?: Record<string, unknown>) => {
    if (path === "/admin/users") {
      const perPage = Number(params?.per_page ?? 25);
      const page = Number(params?.page ?? 1);
      const result = listResult(rows, options.total ?? rows.length, { page, per_page: perPage });
      return options.definitions ? { ...result, meta: { ...result.meta, definitions: options.definitions } } : result;
    }
    if (path === "/admin/workspaces") {
      const term = String(params?.search ?? "").toLowerCase();
      const all = [
        makeWorkspaceItem({ id: WS_CAFE, name: "Café Serra Verde" }),
        makeWorkspaceItem({ id: WS_LUME, name: "Studio Lume Fotografia" }),
      ].filter((w) => w.name.toLowerCase().includes(term));
      return listResult(all, all.length, { per_page: 10 });
    }
    throw new Error(`rota inesperada: ${path}`);
  });
}

function table() {
  return screen.getByRole("table", { name: "Usuários" });
}
function dataRows() {
  return within(table())
    .getAllByRole("row")
    .filter((row) => !row.querySelector('[role="columnheader"]'));
}
function cellsOf(row: HTMLElement) {
  return within(row).getAllByRole("cell");
}

async function renderList(url = "/admin/users") {
  const view = renderRoutes(ROUTES, url);
  await screen.findByRole("heading", { name: "Pessoas", level: 1 });
  return { ...view, user: userEvent.setup() };
}

beforeEach(() => {
  // Só a data é falsa: as esperas dos testes e o atraso da busca seguem reais.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW_ISO));
  forgetListSearch("users");
  client.adminList.mockReset();
  client.adminGet.mockReset();
  // O seletor busca o nome do workspace quando só há o id (URL): por padrão, não existe.
  client.adminGet.mockRejectedValue(toAdminApiError(404, { message: "Workspace não encontrado." }));
  serve();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("lista de usuários: conteúdo", () => {
  it("'Nova conta' está no topo de Pessoas, também nas abas Usuários e Criadores, e abre o diálogo", async () => {
    const { user } = await renderList();
    await user.click(screen.getByRole("button", { name: "Nova conta" }));
    expect(screen.getByRole("dialog", { name: "Nova conta" })).toBeInTheDocument();
  });

  it("cabeçalho da página e a primeira consulta, sem filtro nenhum enviado (o padrão é o da API)", async () => {
    await renderList();
    expect(screen.getByText(/Quem acessa a plataforma: usuários, criadores e os workspaces/)).toBeInTheDocument();
    await screen.findByText("Bernardo Medeiros Moraes");
    expect(usersCalls()).toHaveLength(1);
    expect(lastUsersParams()).toEqual({ page: 1, per_page: 25, sort_by: "created_at", order: "desc", status: "active,suspended,pending" });
  });

  it("as colunas: usuário, confiança, workspaces, status, cadastro e última sessão (sem coluna 'Tipo': o tipo não é filtro)", async () => {
    await renderList();
    await screen.findByText("Bernardo Medeiros Moraes");
    const headers = within(table()).getAllByRole("columnheader").map((h) => h.textContent ?? "");
    // "Confiança" leva o "i" da definição junto
    expect(headers[0]).toBe("Usuário");
    expect(headers[1]).toMatch(/^Confiança/);
    expect(headers.slice(2, 5)).toEqual(["Workspaces", "Status", "Cadastrado em"]);
    // "Última sessão" leva o "i" da definição junto
    expect(headers[5]).toMatch(/^Última sessão/);
    expect(headers[6]).toBe("Celular");
    expect(headers).toHaveLength(7);
  });

  it("linha de uma conta de marca ativa com sessão", async () => {
    await renderList();
    await screen.findByText("Bernardo Medeiros Moraes");
    const [user, , workspaces, status, created, session] = cellsOf(dataRows()[0]);

    expect(user).toHaveTextContent("Bernardo Medeiros Moraes");
    expect(user).toHaveTextContent("bernardo@cafeserraverde.com.br");
    // conta de marca no filtro "Marca": nenhuma etiqueta de tipo junto do nome
    expect(user).not.toHaveTextContent("Marca");
    expect(status).toHaveTextContent("Ativo");
    expect(created).toHaveTextContent("10/03/2025");

    // os dois primeiros vínculos, com o papel, e "+N" para o resto
    expect(within(workspaces).getByRole("link", { name: "Café Serra Verde" })).toHaveAttribute("href", `/admin/workspaces/${WS_CAFE}`);
    expect(workspaces).toHaveTextContent("Proprietário");
    expect(within(workspaces).getByRole("link", { name: "Studio Lume Fotografia" })).toHaveAttribute("href", `/admin/workspaces/${WS_LUME}`);
    expect(workspaces).toHaveTextContent("Administrador");
    expect(within(workspaces).queryByText("Aurora Beauty Studio")).not.toBeInTheDocument();
    // "+3" é texto visível; o "i" ao lado (teclado e toque) traz os outros, com o papel de cada um
    expect(within(workspaces).getByText("+3")).toBeInTheDocument();
    const more = within(workspaces).getByRole("button", { name: "Outros workspaces de Bernardo Medeiros Moraes" });
    expect(more).toHaveAccessibleDescription("Aurora Beauty Studio (Membro) e mais 2 no detalhe");

    // "aprox.", com a hora exata à vista (a explicação da aproximação está no "i" da coluna)
    expect(within(session).getByText("aprox. há 3 horas")).toBeInTheDocument();
    expect(within(session).getByText("31/10/2026 09:00")).toBeInTheDocument();
  });

  it("conta suspensa de agência sem sessão: status, a etiqueta do tipo junto do nome e o texto visível sem sessão", async () => {
    await renderList();
    await screen.findByText("Larissa Ribeiro");
    const [user, , workspaces, status, , session] = cellsOf(dataRows()[1]);
    // o filtro é "Marca": agência destoa e ganha etiqueta junto do nome
    expect(within(user).getByText("Agência")).toBeInTheDocument();
    // o selo é o `badge` do AdminEntityCell: fica na linha do nome, não numa caixa solta ao lado da célula
    expect(within(user).getByText("Agência").closest(".adm-entity-badge")).not.toBeNull();
    expect(workspaces).toHaveTextContent("Boutique Bela Moda");
    expect(workspaces).toHaveTextContent("Observador");
    expect(workspaces).not.toHaveTextContent("+");
    expect(status).toHaveTextContent("Suspenso");
    expect(session).toHaveTextContent("Sem sessão aberta");
    expect(session).not.toHaveTextContent("aprox.");
  });

  it("administrador da plataforma leva a etiqueta junto do nome; sem vínculo, '—' em Workspaces", async () => {
    await renderList();
    await screen.findByText("Rafael Teixeira");
    const [user, , workspaces, , , session] = cellsOf(dataRows()[2]);
    expect(within(user).getByText("Administrador da plataforma")).toBeInTheDocument();
    expect(within(user).getByText("Admin da plataforma")).toBeInTheDocument();
    expect(workspaces).toHaveTextContent("—");
    expect(session).toHaveTextContent("aprox. há 5 dias");
    // quem não é administrador da plataforma não leva a etiqueta
    expect(cellsOf(dataRows()[0])[0]).not.toHaveTextContent("Admin da plataforma");
  });

  it("a linha inteira abre o detalhe do usuário", async () => {
    const { router, user } = await renderList();
    await screen.findByText("Bernardo Medeiros Moraes");
    const link = screen.getByRole("link", { name: /Bernardo Medeiros Moraes/ });
    expect(link).toHaveAttribute("href", "/admin/users/9");
    await user.click(link);
    await waitFor(() => expect(router.state.location.pathname).toBe("/admin/users/9"));
  });

  it("'Atualizar' é um ícone no fim da barra de filtros (e não um botão do cabeçalho) e busca a lista de novo", async () => {
    const { user } = await renderList();
    await screen.findByText("Bernardo Medeiros Moraes");
    const refresh = screen.getByRole("button", { name: "Atualizar" });
    expect(within(screen.getAllByRole("banner")[0]).queryByRole("button", { name: /Atualizar/ })).not.toBeInTheDocument();
    const before = usersCalls().length;
    await user.click(refresh);
    await waitFor(() => expect(usersCalls().length).toBe(before + 1));
  });

  it("a última sessão mostra o instante exato à vista, sem depender de dica de mouse", async () => {
    await renderList();
    await screen.findByText("Bernardo Medeiros Moraes");
    // nem a última sessão nem o "+N" dos workspaces dependem de `title` (o nome da pessoa tem o seu, que é do kit)
    const [, , workspaces, , , session] = cellsOf(dataRows()[0]);
    expect(session.querySelector("[title]")).toBeNull();
    expect(workspaces.querySelector("[title]")).toBeNull();
  });

  it("a coluna de última sessão explica que é aproximação (definição do servidor quando vem)", async () => {
    serve({ definitions: { last_session_at: "Texto do servidor sobre a sessão." } });
    await renderList();
    await screen.findByText("Bernardo Medeiros Moraes");
    expect(screen.getByRole("button", { name: "Como é calculado: Última sessão" })).toHaveAccessibleDescription("Texto do servidor sobre a sessão.");
  });

  it("sem definição do servidor, o texto local explica a aproximação", async () => {
    await renderList();
    await screen.findByText("Bernardo Medeiros Moraes");
    const description = screen.getByRole("button", { name: "Como é calculado: Última sessão" });
    expect(description).toHaveAccessibleDescription(/±5 minutos/);
    expect(description).toHaveAccessibleDescription(/Quando a pessoa sai do app, a sessão é apagada/);
  });
});

describe("lista de usuários: estados", () => {
  it("primeira carga: esqueleto e aviso para leitor de tela", async () => {
    client.adminList.mockReturnValue(new Promise(() => undefined));
    const { container } = await renderList();
    expect(screen.getAllByRole("status").some((status) => status.textContent === "Carregando…")).toBe(true);
    expect(container.querySelectorAll(".adm-row .adm-sk").length).toBeGreaterThan(0);
    expect(screen.queryByText("Bernardo Medeiros Moraes")).not.toBeInTheDocument();
  });

  it("sem usuário e sem filtro: diz que não há ninguém", async () => {
    serve({ rows: [] });
    await renderList();
    expect(await screen.findByText("Nenhum usuário ainda")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Limpar busca e filtros" })).not.toBeInTheDocument();
  });

  it("sem resultado para a busca: explica e 'Limpar busca e filtros' volta ao começo", async () => {
    serve({ rows: [] });
    const { router, user } = await renderList("/admin/users?search=zzz&status=suspended&sort_by=name");
    expect(await screen.findByText("Nenhum usuário encontrado")).toBeInTheDocument();
    expect(screen.getByText("Nenhum usuário corresponde à busca e aos filtros atuais.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Limpar busca e filtros" }));
    await waitFor(() => expect(currentSearch(router)).toEqual({}));
    await waitFor(() => expect(lastUsersParams()).toEqual({ page: 1, per_page: 25, sort_by: "created_at", order: "desc", status: "active,suspended,pending" }));
    expect(screen.getByRole("searchbox")).toHaveValue("");
  });

  it("erro de servidor: motivo em português e 'Tentar de novo' busca outra vez", async () => {
    client.adminList.mockRejectedValue(toAdminApiError(500, { message: "Internal server error" }));
    const { user } = await renderList();
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("O servidor teve um problema. Tente novamente em instantes.");

    serve();
    await user.click(within(alert).getByRole("button", { name: /Tentar de novo/ }));
    expect(await screen.findByText("Bernardo Medeiros Moraes")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("rota que o servidor ainda não tem: 'recurso indisponível'", async () => {
    client.adminList.mockRejectedValue(toAdminApiError(404, { message: "Cannot GET /api/backoffice/admin/users" }));
    await renderList();
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Recurso indisponível");
    expect(alert).toHaveTextContent("Este recurso ainda não está disponível no servidor.");
  });

  it("filtro inválido na URL (o servidor responde 400): mostra a mensagem do servidor", async () => {
    client.adminList.mockRejectedValue(toAdminApiError(400, { message: ["workspace_id deve ser um UUID"] }));
    await renderList("/admin/users?workspace_id=abc");
    expect(await screen.findByRole("alert")).toHaveTextContent("workspace_id deve ser um UUID");
  });
});

describe("lista de usuários: filtros na URL e na API", () => {
  it("estado da conta: cada opção vai para a URL e para a consulta; o padrão sai de ambos", async () => {
    const { router, user } = await renderList();
    await screen.findByText("Bernardo Medeiros Moraes");
    const status = screen.getByRole("combobox", { name: "Status da conta" });
    expect(status).toHaveValue("active,suspended,pending");

    for (const [label, value] of [
      ["Ativos e suspensos", "active,suspended"],
      ["Suspensos", "suspended"],
      ["Ativos", "active"],
      ["Em cadastro", "pending"],
      ["Excluídos", "deleted"],
      ["Todos", "all"],
    ] as const) {
      await user.selectOptions(status, label);
      await waitFor(() => expect(currentSearch(router)).toEqual({ status: value }));
      await waitFor(() => expect(lastUsersParams()).toMatchObject({ status: value, page: 1 }));
      expect(status).toHaveValue(value);
    }

    await user.selectOptions(status, "Ativos, suspensos e em cadastro");
    await waitFor(() => expect(currentSearch(router)).toEqual({}));
    await waitFor(() => expect(lastUsersParams()).toMatchObject({ status: "active,suspended,pending" }));
  });

  it("estado fora do padrão conta como filtro: vira chip e 'Limpar filtros' o devolve a 'Ativos, suspensos e em cadastro'", async () => {
    const { router, user } = await renderList();
    await screen.findByText("Bernardo Medeiros Moraes");
    expect(screen.queryByRole("button", { name: "Limpar filtros" })).not.toBeInTheDocument();

    await user.selectOptions(screen.getByRole("combobox", { name: "Status da conta" }), "Suspensos");
    await waitFor(() => expect(currentSearch(router)).toEqual({ status: "suspended" }));
    expect(screen.getByRole("button", { name: "Remover filtro Status da conta: Suspensos" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Limpar filtros" }));
    await waitFor(() => expect(currentSearch(router)).toEqual({}));
    expect(screen.getByRole("combobox", { name: "Status da conta" })).toHaveValue("active,suspended,pending");
    expect(screen.queryByRole("button", { name: "Limpar filtros" })).not.toBeInTheDocument();
  });

  it("busca por nome ou e-mail: Enter busca na hora, vai para a URL e volta à página 1", async () => {
    const { router, user } = await renderList("/admin/users?page=2");
    await screen.findByText("Bernardo Medeiros Moraes");
    await user.type(screen.getByRole("searchbox", { name: "Buscar usuários" }), "bernardo@{Enter}");
    await waitFor(() => expect(currentSearch(router)).toEqual({ search: "bernardo@" }));
    await waitFor(() => expect(lastUsersParams()).toMatchObject({ search: "bernardo@", page: 1 }));
  });

  it("período de cadastro: as duas datas vão para a URL e para a consulta", async () => {
    const { router } = await renderList();
    await screen.findByText("Bernardo Medeiros Moraes");
    fireEvent.change(screen.getByLabelText("Cadastrado em: a partir de"), { target: { value: "2026-10-01" } });
    await waitFor(() => expect(currentSearch(router)).toEqual({ created_from: "2026-10-01" }));
    fireEvent.change(screen.getByLabelText("Cadastrado em: até"), { target: { value: "2026-10-31" } });
    await waitFor(() => expect(currentSearch(router)).toEqual({ created_from: "2026-10-01", created_to: "2026-10-31" }));
    await waitFor(() => expect(lastUsersParams()).toMatchObject({ created_from: "2026-10-01", created_to: "2026-10-31" }));
    expect(screen.getByRole("button", { name: /Remover filtro Cadastrado em: 01\/10\/2026 – 31\/10\/2026/ })).toBeInTheDocument();
  });

  it("workspace: escolher no seletor filtra a lista, conta em 'Filtros', vira chip e o chip tira o filtro", async () => {
    const { router, user } = await renderList();
    await screen.findByText("Bernardo Medeiros Moraes");
    await user.click(screen.getByRole("button", { name: /^Workspace:/ }));
    await user.click(await screen.findByRole("option", { name: /Studio Lume Fotografia/ }));

    await waitFor(() => expect(currentSearch(router)).toEqual({ workspace_id: WS_LUME }));
    await waitFor(() => expect(lastUsersParams()).toMatchObject({ workspace_id: WS_LUME, page: 1 }));
    expect(screen.getByRole("button", { name: /^Workspace:/ })).toHaveTextContent("Studio Lume Fotografia");
    // a busca do seletor só traz clientes
    expect(client.adminList).toHaveBeenCalledWith("/admin/workspaces", expect.objectContaining({ kind: "brand" }), expect.anything());
    // o nome escolhido já é o do chip, sem buscar o detalhe do workspace
    expect(client.adminGet).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Remover filtro Workspace: Studio Lume Fotografia" }));
    await waitFor(() => expect(currentSearch(router)).toEqual({}));
    await waitFor(() => expect(lastUsersParams()).not.toHaveProperty("workspace_id"));
    expect(screen.queryByRole("button", { name: /^Remover filtro Workspace/ })).not.toBeInTheDocument();
  });

  it("o seletor de workspace é um filtro da barra: 'Limpar filtros' o limpa", async () => {
    const { router, user } = await renderList();
    await screen.findByText("Bernardo Medeiros Moraes");
    await user.click(screen.getByRole("button", { name: /^Workspace:/ }));
    await user.click(await screen.findByRole("option", { name: /Studio Lume Fotografia/ }));
    await waitFor(() => expect(currentSearch(router)).toEqual({ workspace_id: WS_LUME }));
    expect(screen.getByRole("button", { name: /^Filtros/ })).toHaveTextContent("1");

    await user.click(screen.getByRole("button", { name: "Limpar filtros" }));
    await waitFor(() => expect(currentSearch(router)).toEqual({}));
    await waitFor(() => expect(lastUsersParams()).toEqual({ page: 1, per_page: 25, sort_by: "created_at", order: "desc", status: "active,suspended,pending" }));
  });

  it("'Limpar filtros' volta período, estado e workspace ao padrão, mas mantém a busca", async () => {
    client.adminGet.mockResolvedValue(makeWorkspaceItem({ id: WS_LUME, name: "Studio Lume Fotografia" }));
    const { router, user } = await renderList(
      `/admin/users?status=suspended&workspace_id=${WS_LUME}&created_from=2026-10-01&search=ana`,
    );
    await screen.findByText("Bernardo Medeiros Moraes");
    await user.click(screen.getByRole("button", { name: "Limpar filtros" }));
    await waitFor(() => expect(currentSearch(router)).toEqual({ search: "ana" }));
    await waitFor(() => expect(lastUsersParams()).toEqual({ page: 1, per_page: 25, sort_by: "created_at", order: "desc", search: "ana", status: "active,suspended,pending" }));
  });

  it("todo o estado vem da URL: recarregar a página (ou abrir um link) reproduz a tela e a consulta", async () => {
    client.adminGet.mockResolvedValue(makeWorkspaceItem({ id: WS_CAFE, name: "Café Serra Verde" }));
    serve({ total: 400 });
    await renderList(
      `/admin/users?status=suspended&search=ana&sort_by=name&order=asc&page=2&per_page=50&workspace_id=${WS_CAFE}&created_from=2026-10-01&created_to=2026-10-31`,
    );
    await screen.findByText("Bernardo Medeiros Moraes");

    expect(lastUsersParams()).toEqual({
      page: 2,
      per_page: 50,
      search: "ana",
      sort_by: "name",
      order: "asc",
      status: "suspended",
      workspace_id: WS_CAFE,
      created_from: "2026-10-01",
      created_to: "2026-10-31",
    });
    expect(screen.getByRole("combobox", { name: "Status da conta" })).toHaveValue("suspended");
    expect(screen.getByRole("searchbox")).toHaveValue("ana");
    expect(screen.getByLabelText("Cadastrado em: a partir de")).toHaveValue("2026-10-01");
    expect(screen.getByLabelText("Cadastrado em: até")).toHaveValue("2026-10-31");
    await waitFor(() => expect(screen.getByRole("button", { name: /^Workspace:/ })).toHaveTextContent("Café Serra Verde"));
    expect(client.adminGet).toHaveBeenCalledWith(`/admin/workspaces/${WS_CAFE}`, undefined, expect.anything());
  });

  it("valores inválidos na URL caem no padrão (a barra de endereço é entrada de usuário)", async () => {
    await renderList("/admin/users?page=abc&per_page=7&sort_by=password&order=sideways");
    await screen.findByText("Bernardo Medeiros Moraes");
    expect(lastUsersParams()).toEqual({ page: 1, per_page: 25, sort_by: "created_at", order: "desc", status: "active,suspended,pending" });
  });
});

describe("lista de usuários: ordenação", () => {
  it("o padrão é cadastro, do mais novo para o mais velho", async () => {
    await renderList();
    await screen.findByText("Bernardo Medeiros Moraes");
    const headers = within(table()).getAllByRole("columnheader");
    expect(headers[4]).toHaveAttribute("aria-sort", "descending");
    expect(headers[0]).toHaveAttribute("aria-sort", "none");
    expect(headers[5]).toHaveAttribute("aria-sort", "none");
    // as outras colunas não são ordenáveis (a confiança é: o servidor ordena por ela)
    expect(headers[1]).toHaveAttribute("aria-sort", "none");
    expect(headers[2]).not.toHaveAttribute("aria-sort");
    expect(headers[3]).not.toHaveAttribute("aria-sort");
  });

  it("nome começa de A a Z e alterna; cadastro e última sessão começam do mais recente", async () => {
    const { router, user } = await renderList();
    await screen.findByText("Bernardo Medeiros Moraes");
    const header = (name: string) => within(table()).getByRole("button", { name });

    await user.click(header("Usuário"));
    await waitFor(() => expect(currentSearch(router)).toEqual({ sort_by: "name", order: "asc" }));
    await waitFor(() => expect(lastUsersParams()).toMatchObject({ sort_by: "name", order: "asc", page: 1 }));
    expect(within(table()).getAllByRole("columnheader")[0]).toHaveAttribute("aria-sort", "ascending");

    await user.click(header("Usuário"));
    await waitFor(() => expect(lastUsersParams()).toMatchObject({ sort_by: "name", order: "desc", status: "active,suspended,pending" }));

    await user.click(header("Última sessão"));
    await waitFor(() => expect(currentSearch(router)).toEqual({ sort_by: "last_session" }));
    await waitFor(() => expect(lastUsersParams()).toMatchObject({ sort_by: "last_session", order: "desc", status: "active,suspended,pending" }));

    await user.click(header("Cadastrado em"));
    await waitFor(() => expect(currentSearch(router)).toEqual({}));
    await waitFor(() => expect(lastUsersParams()).toMatchObject({ sort_by: "created_at", order: "desc", status: "active,suspended,pending" }));

    // a mesma coluna do padrão inverte
    await user.click(header("Cadastrado em"));
    await waitFor(() => expect(currentSearch(router)).toEqual({ order: "asc" }));
    await waitFor(() => expect(lastUsersParams()).toMatchObject({ sort_by: "created_at", order: "asc" }));
  });
});

describe("lista de usuários: paginação", () => {
  it("mostra 'X–Y de Z' e troca de página (na URL e na consulta)", async () => {
    serve({ total: 60 });
    const { router, user } = await renderList();
    await screen.findByText("Bernardo Medeiros Moraes");
    const pager = screen.getByRole("navigation", { name: "Paginação" });
    expect(pager).toHaveTextContent("1–25 de 60");

    await user.click(within(pager).getByRole("button", { name: "Próxima página" }));
    await waitFor(() => expect(currentSearch(router)).toEqual({ page: 2 }));
    await waitFor(() => expect(lastUsersParams()).toMatchObject({ page: 2 }));
    await waitFor(() => expect(screen.getByRole("navigation", { name: "Paginação" })).toHaveTextContent("26–50 de 60"));

    await user.click(within(screen.getByRole("navigation", { name: "Paginação" })).getByRole("button", { name: "Página 3" }));
    await waitFor(() => expect(currentSearch(router)).toEqual({ page: 3 }));
  });

  it("itens por página: troca o tamanho e volta à página 1", async () => {
    serve({ total: 120 });
    const { router, user } = await renderList("/admin/users?page=3");
    await screen.findByText("Bernardo Medeiros Moraes");
    await user.selectOptions(screen.getByRole("combobox", { name: "Itens por página" }), "50");
    await waitFor(() => expect(currentSearch(router)).toEqual({ per_page: 50 }));
    await waitFor(() => expect(lastUsersParams()).toMatchObject({ per_page: 50, page: 1 }));
  });

  it("página além do fim (filtro encolheu a lista): volta para a última", async () => {
    client.adminList.mockImplementation(async (path: string, params?: Record<string, unknown>) => {
      if (path !== "/admin/users") throw new Error(path);
      return { data: [], meta: pageMeta(30, { page: Number(params?.page ?? 1), per_page: 25 }) };
    });
    const { router } = await renderList("/admin/users?page=9");
    await waitFor(() => expect(currentSearch(router)).toEqual({ page: 2 }));
  });

  it("lista que cabe numa página: só o resumo, sem botões de página", async () => {
    await renderList();
    await screen.findByText("Bernardo Medeiros Moraes");
    const pager = screen.getByRole("navigation", { name: "Paginação" });
    expect(pager).toHaveTextContent("1–3 de 3");
    expect(within(pager).queryByRole("button", { name: "Próxima página" })).not.toBeInTheDocument();
  });
});

describe("lista de usuários: confiança", () => {
  const trustOf = (level: 1 | 2 | 3 | 4 | 5) => ({ level, score: level * 20 - 10, reasons: [{ code: "x", label: "Motivo", effect: "negative" as const, points: -10 }] });
  const SUSPECT = makeUserListItem({ id: 31, name: "Conta Suspeita Um", email: "um@x.com", trust: trustOf(1) });
  const SUSPECT_2 = makeUserListItem({ id: 32, name: "Conta Suspeita Dois", email: "dois@x.com", trust: trustOf(2) });
  const UNSURE = makeUserListItem({ id: 33, name: "Conta Incerta", email: "tres@x.com", trust: trustOf(3) });
  const REAL = makeUserListItem({ id: 34, name: "Conta Real", email: "cinco@x.com", trust: trustOf(5) });
  const NO_TRUST = makeUserListItem({ id: 35, name: "Conta Sem Nivel", email: "nulo@x.com", trust: null });

  it("a coluna mostra o selo certo de cada nível e '—' quando trust é nulo", async () => {
    serve({ rows: [SUSPECT, SUSPECT_2, UNSURE, REAL, NO_TRUST] as typeof USERS });
    await renderList();
    await screen.findByText("Conta Suspeita Um");
    const trustCell = (i: number) => cellsOf(dataRows()[i])[1];
    expect(within(trustCell(0)).getByRole("button", { name: "Confiança 1 de 5: muito provável bot" })).toHaveTextContent("1");
    expect(within(trustCell(1)).getByRole("button", { name: "Confiança 2 de 5: suspeito" })).toHaveTextContent("2");
    expect(within(trustCell(2)).getByRole("button", { name: "Confiança 3 de 5: incerto" })).toHaveTextContent("3");
    expect(within(trustCell(3)).getByRole("button", { name: "Confiança 5 de 5: perfil real" })).toHaveTextContent("5");
    expect(trustCell(4)).toHaveTextContent("—");
    expect(within(trustCell(4)).queryByRole("button")).not.toBeInTheDocument();
  });

  const sortMenu = () => screen.getByRole("button", { name: "Ordenar" });
  const pickSort = async (user: ReturnType<typeof userEvent.setup>, name: string | RegExp) => {
    await user.click(sortMenu());
    await user.click(await screen.findByRole("menuitem", { name }));
  };

  it("confiança é um jeito de ORDENAR (menu de ordenar), não um filtro, e vale para TODA a lista: vai ao servidor (sort_by=trust) em vez de reordenar a página", async () => {
    serve({ rows: [REAL, SUSPECT_2, NO_TRUST, SUSPECT, UNSURE] as typeof USERS });
    const { user, router } = await renderList();
    await screen.findByText("Conta Real");
    // nada de filtro de confiança na barra nem no painel
    expect(screen.queryByRole("button", { name: /Confiança 1–2/ })).not.toBeInTheDocument();
    const before = usersCalls().length;

    await pickSort(user, "Confiança: suspeitos primeiro");
    await waitFor(() => expect(lastUsersParams()).toMatchObject({ sort_by: "trust", order: "asc", page: 1 }));
    expect(usersCalls().length).toBeGreaterThan(before);
    await waitFor(() => expect(currentSearch(router)).toEqual({ sort_by: "trust", order: "asc" }));
    // a ordem das linhas é a que o servidor devolveu (a tela não reordena a página por conta própria)
    expect(dataRows().map((row) => row.textContent?.match(/Conta (Suspeita Um|Suspeita Dois|Incerta|Real|Sem Nivel)/)?.[0])).toEqual([
      "Conta Real",
      "Conta Suspeita Dois",
      "Conta Sem Nivel",
      "Conta Suspeita Um",
      "Conta Incerta",
    ]);
    expect(screen.queryByText(/só nesta página/)).not.toBeInTheDocument();

    // a opção escolhida leva o ✓
    await user.click(sortMenu());
    expect(await screen.findByRole("menuitem", { name: "Confiança: suspeitos primeiro" })).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("menuitem", { name: "Cadastro: mais recentes" })).not.toHaveAttribute("aria-current");
    await user.keyboard("{Escape}");
  });

  it("'perfil real primeiro' manda order=desc, e o cabeçalho da coluna Confiança também ordena (começa pelos suspeitos)", async () => {
    const { user } = await renderList();
    await screen.findByText("Bernardo Medeiros Moraes");
    await pickSort(user, "Confiança: perfil real primeiro");
    await waitFor(() => expect(lastUsersParams()).toMatchObject({ sort_by: "trust", order: "desc", status: "active,suspended,pending" }));

    await user.click(within(table()).getByRole("button", { name: "Confiança" }));
    await waitFor(() => expect(lastUsersParams()).toMatchObject({ sort_by: "trust", order: "asc" }));
  });

  it("o menu de ordenar tem as opções do servidor (com ✓ na atual) e, separadas, as de confiança", async () => {
    const { user } = await renderList();
    await screen.findByText("Bernardo Medeiros Moraes");
    await user.click(sortMenu());
    const items = (await screen.findAllByRole("menuitem")).map((el) => el.getAttribute("aria-label") ?? el.textContent);
    expect(items).toEqual([
      "Cadastro: mais recentes",
      "Cadastro: mais antigos",
      "Nome: A–Z",
      "Nome: Z–A",
      "Última sessão: mais recente",
      "Última sessão: mais antiga",
      "Confiança: suspeitos primeiro",
      "Confiança: perfil real primeiro",
    ]);
    expect(screen.getByRole("menuitem", { name: "Cadastro: mais recentes" })).toHaveAttribute("aria-current", "true");
    // o que se vê: um título por grupo e o texto curto de cada opção
    const groups = Array.from(document.querySelectorAll(".adm-actmenu-group")).map((el) => el.textContent);
    expect(groups).toEqual(["Cadastro", "Nome", "Última sessão", "Confiança"]);
    expect(screen.getByRole("menuitem", { name: "Cadastro: mais recentes" })).toHaveTextContent("Mais recentes");
    expect(screen.getByRole("menuitem", { name: "Confiança: perfil real primeiro" })).toHaveTextContent("Perfil real primeiro");
  });

  it("a barra mora na ilha de Pessoas: busca e ícones (ordenar e filtros), e o estado da conta fica no painel de filtros", async () => {
    const { user } = await renderList();
    await screen.findByText("Bernardo Medeiros Moraes");
    const bar = screen.getByRole("button", { name: "Ordenar" }).closest(".adm-filters") as HTMLElement;
    expect(bar).toHaveAttribute("data-compact", "true");
    // sem segmento de estado na barra: o estado é um filtro do painel
    expect(bar.querySelector(".seg")).toBeNull();
    expect(bar.querySelector(".adm-filters-row")).not.toBeNull();
    const filters = screen.getByRole("button", { name: "Filtros" });
    expect(filters).toHaveAttribute("aria-expanded", "false");
    await user.click(filters);
    expect(filters).toHaveAttribute("aria-expanded", "true");
    const panel = screen.getByRole("group", { name: "Filtros" });
    expect(within(panel).getByLabelText("Status da conta")).toBeInTheDocument();
    expect(within(panel).queryByLabelText("Tipo")).not.toBeInTheDocument();
    expect(within(panel).getByRole("group", { name: "Cadastrado em" })).toBeInTheDocument();
    expect(within(panel).queryByText(/Confiança/)).not.toBeInTheDocument();
  });

  it("a coluna é ordenável (pelo servidor) e a definição do cabeçalho explica a estimativa", async () => {
    serve({ rows: [SUSPECT] as typeof USERS });
    await renderList();
    await screen.findByText("Conta Suspeita Um");
    const header = within(table()).getAllByRole("columnheader")[1];
    expect(header).toHaveAttribute("aria-sort", "none");
    expect(within(header).getByRole("button", { name: /Como é calculado: Confiança/ })).toHaveAccessibleDescription(/não suspende a conta/);
  });

});

describe("lista de usuários: desmarcar a ordenação e lembrar o que ficou", () => {
  const pickSort = async (user: ReturnType<typeof userEvent.setup>, name: string) => {
    await user.click(screen.getByRole("button", { name: "Ordenar" }));
    await user.click(await screen.findByRole("menuitem", { name }));
  };

  it("tocar na ordenação já escolhida a desmarca e volta ao padrão (cadastro, mais recentes)", async () => {
    const { user, router } = await renderList();
    await screen.findByText("Bernardo Medeiros Moraes");
    await pickSort(user, "Nome: A–Z");
    await waitFor(() => expect(currentSearch(router)).toEqual({ sort_by: "name", order: "asc" }));

    await pickSort(user, "Nome: A–Z");
    await waitFor(() => expect(currentSearch(router)).toEqual({}));
    await waitFor(() => expect(lastUsersParams()).toMatchObject({ sort_by: "created_at", order: "desc", page: 1 }));
    await user.click(screen.getByRole("button", { name: "Ordenar" }));
    expect(await screen.findByRole("menuitem", { name: "Cadastro: mais recentes" })).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("menuitem", { name: "Nome: A–Z" })).not.toHaveAttribute("aria-current");
  });

  it("a ordenação padrão continua marcada ao tocar nela (não há o que desmarcar)", async () => {
    const { user, router } = await renderList();
    await screen.findByText("Bernardo Medeiros Moraes");
    await pickSort(user, "Cadastro: mais recentes");
    expect(currentSearch(router)).toEqual({});
    await user.click(screen.getByRole("button", { name: "Ordenar" }));
    expect(await screen.findByRole("menuitem", { name: "Cadastro: mais recentes" })).toHaveAttribute("aria-current", "true");
  });

  it("guarda filtros, ordenação, busca e página para a volta do detalhe, e apaga quando tudo volta ao padrão", async () => {
    serve({ total: 80 });
    const { user } = await renderList("/admin/users?status=active&sort_by=name&order=asc&page=2");
    await screen.findByText("Bernardo Medeiros Moraes");
    await waitFor(() => expect(recalledListSearch("users")).toEqual({ page: 2, sort_by: "name", order: "asc", status: "active" }));

    await pickSort(user, "Nome: A–Z");
    await waitFor(() => expect(recalledListSearch("users")).toMatchObject({ status: "active" }));
    expect(recalledListSearch("users")).not.toHaveProperty("sort_by");
  });
});

describe("lista de usuários: conta pendente (em cadastro)", () => {
  it("mostra 'Em cadastro' (e não 'pending') no status, com a etapa em que a conta parou na dica", async () => {
    const PENDING = makeUserListItem({
      id: 61,
      name: "Conta Em Cadastro",
      email: "cadastro@x.com",
      status: "pending",
      pending_step: { code: "email_unconfirmed", label: "E-mail ainda não confirmado" },
    });
    serve({ rows: [BERNARDO, PENDING] as typeof USERS });
    await renderList();
    await screen.findByText("Conta Em Cadastro");
    const row = dataRows()[1];
    const status = within(row).getByText("Em cadastro");
    expect(status).toBeInTheDocument();
    expect(status.closest(".adm-badge")).toHaveAttribute("title", "E-mail ainda não confirmado");
    expect(within(row).queryByText("pending")).not.toBeInTheDocument();
  });
});

describe("lista de usuários: confiança em toda a lista, celular e status novo", () => {
  it("'Em cadastro' manda status=pending", async () => {
    const { user } = await renderList();
    await screen.findByText("Bernardo Medeiros Moraes");
    await user.selectOptions(screen.getByRole("combobox", { name: "Status da conta" }), "Em cadastro");
    await waitFor(() => expect(lastUsersParams()).toMatchObject({ status: "pending" }));
  });

  it("'Ativos' manda status=active e o padrão manda active,suspended (sem contas em cadastro)", async () => {
    const { user } = await renderList();
    await screen.findByText("Bernardo Medeiros Moraes");
    expect(lastUsersParams()).toMatchObject({ status: "active,suspended,pending" });
    await user.selectOptions(screen.getByRole("combobox", { name: "Status da conta" }), "Ativos");
    await waitFor(() => expect(lastUsersParams()).toMatchObject({ status: "active" }));
  });

  it("celular: iOS, Android, os dois (o último usado primeiro) e '—' quando não se sabe", async () => {
    serve({
      rows: [
        makeUserListItem({ id: 71, name: "Ios Pessoa", email: "i@x.com", platforms: ["ios"] }),
        makeUserListItem({ id: 72, name: "Android Pessoa", email: "a@x.com", platforms: ["android"] }),
        makeUserListItem({ id: 73, name: "Duas Pessoa", email: "d@x.com", platforms: ["android", "ios"] }),
        makeUserListItem({ id: 74, name: "Sem Pessoa", email: "s@x.com", platforms: [] }),
      ] as typeof USERS,
    });
    await renderList();
    await screen.findByText("Ios Pessoa");
    const phone = (i: number) => cellsOf(dataRows()[i])[6];
    expect(phone(0)).toHaveTextContent("iOS");
    expect(phone(1)).toHaveTextContent("Android");
    expect(phone(2)).toHaveTextContent("Android e iOS");
    expect(phone(3)).toHaveTextContent("—");
    expect(phone(3)).not.toHaveTextContent("Android");
  });

  it("status e etapa desconhecidos não quebram a tela", async () => {
    serve({
      rows: [
        makeUserListItem({ id: 75, name: "Futuro", email: "f@x.com", status: "novo_status" as never, pending_step: { code: "outra", label: "Etapa nova" } }),
      ] as unknown as typeof USERS,
    });
    await renderList();
    expect(await screen.findByText("Futuro")).toBeInTheDocument();
  });
});

describe("lista de usuários: aba Criadores (a mesma lista, só com criadores)", () => {
  async function renderCreators() {
    const view = renderRoutes([{ path: "/admin/creators", component: () => <AdminUsersList kind="creator" /> }, stubRoute("/admin/users/$userId")], "/admin/creators");
    await screen.findByRole("heading", { name: "Pessoas", level: 1 });
    return { ...view, user: userEvent.setup() };
  }

  it("consulta só criadores, com a mesma tabela, e o tipo não é um filtro", async () => {
    const { user } = await renderCreators();
    await screen.findByText("Bernardo Medeiros Moraes");
    expect(lastUsersParams()).toMatchObject({ kind: "creator", status: "active,suspended,pending" });
    // as mesmas colunas da lista de usuários (sem a coluna de tipo, que seria sempre a mesma)
    expect(within(table()).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(
      expect.arrayContaining([expect.stringMatching(/^Usuário/), expect.stringMatching(/^Confiança/), "Status"]),
    );
    expect(within(table()).queryByRole("columnheader", { name: "Tipo" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Filtros" }));
    expect(screen.queryByRole("combobox", { name: "Tipo" })).not.toBeInTheDocument();
    // Criadores não têm workspace de marca para filtrar
    expect(screen.queryByRole("button", { name: /^Workspace/ })).not.toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Status da conta" })).toBeInTheDocument();
  });

  it("o personagem fica marcado: sem a etiqueta ele se passa por criador na lista", async () => {
    // Personagem tem conta ATIVA e selo de conta oficial, então nem o status nem o selo o separam
    // de um criador de verdade. A etiqueta é a única coisa que separa.
    const persona = { ...USERS[0], id: 9001, name: "Equipe Hype", kind: "creator" as const, is_persona: true };
    serve({ rows: [persona, { ...USERS[0], id: 9002, name: "Bernardo Medeiros Moraes", kind: "creator" as const }] });
    await renderCreators();
    const linhaPersona = (await screen.findByText("Equipe Hype")).closest('[role="row"]') as HTMLElement;
    expect(within(linhaPersona).getByText("Personagem")).toBeInTheDocument();
    const linhaPessoa = screen.getByText("Bernardo Medeiros Moraes").closest('[role="row"]') as HTMLElement;
    expect(within(linhaPessoa).queryByText("Personagem")).toBeNull();
  });

  it("guarda a própria memória de volta, sem misturar com a de Usuários", async () => {
    forgetListSearch("creators");
    forgetListSearch("users");
    const { user } = await renderCreators();
    await screen.findByText("Bernardo Medeiros Moraes");
    await user.selectOptions(screen.getByRole("combobox", { name: "Status da conta" }), "Suspensos");
    await waitFor(() => expect(recalledListSearch("creators")).toMatchObject({ status: "suspended" }));
    expect(recalledListSearch("users")).toBeUndefined();
  });
});
