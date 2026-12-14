/**
 * Suporte no Admin.
 *
 * O QUE PRECISA FUNCIONAR:
 *   - lista os pedidos ativos (nº, assunto, solicitante, origem, prioridade, status, responsável) com as contagens do `meta.counts`;
 *   - filtros (origem, prioridade, responsável) e busca viram parâmetros da chamada;
 *   - quem tem `support.manage` muda status/prioridade/responsável e responde (com Idempotency-Key) ou deixa nota interna;
 *   - pedido do site (sem conta) avisa que a resposta não chega e oferece o e-mail.
 *
 * O QUE NÃO PODE ACONTECER:
 *   - suporte sem a permissão ou somente leitura ver campos de edição ou o campo de resposta;
 *   - enviar mensagem vazia.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  adminGet: vi.fn(),
  adminList: vi.fn(),
  adminPost: vi.fn(),
  adminPatch: vi.fn(),
  auth: { user: null as Record<string, unknown> | null },
}));

vi.mock("@/lib/admin/admin-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/admin/admin-client")>();
  return { ...actual, adminGet: mocks.adminGet, adminList: mocks.adminList, adminPost: mocks.adminPost, adminPatch: mocks.adminPatch };
});
vi.mock("@/contexts/auth-context", () => ({ useAuth: () => ({ user: mocks.auth.user, setUser: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import type { SupportTicket, SupportTicketDetail } from "@/shared/services/admin-support";

import { listResult } from "../users/admin-users-test-data";
import { renderRoutes, stubRoute } from "../users/admin-users-test-utils";
import { AdminServicePage } from "../service/service-page";
import { validateServiceSearch } from "../service/service-search";

const ticket = (over: Partial<SupportTicket> = {}): SupportTicket => ({
  id: "t1",
  number: 1042,
  source: "app",
  status: "open",
  priority: "high",
  category: "bug",
  subject: "Não consigo sacar meu saldo",
  preview: "Ao tocar em sacar o app trava",
  requester: { user_id: 10, name: "Lúcia Prado", email: "lucia@casa.com", phone: null },
  workspace: null,
  context: { platform: "iOS", app_version: "2.4.1" },
  assignee: null,
  messages_count: 1,
  last_message_at: "2026-11-05T10:00:00Z",
  created_at: "2026-11-05T10:00:00Z",
  updated_at: "2026-11-05T10:00:00Z",
  resolved_at: null,
  ...over,
});

const detail = (over: Partial<SupportTicketDetail> = {}): SupportTicketDetail => ({
  ...ticket(),
  messages: [
    { id: "m1", author_type: "requester", author: { id: 10, name: "Lúcia Prado", avatar: null }, body: "Ao tocar em sacar o app trava", created_at: "2026-11-05T10:00:00Z" },
    { id: "m2", author_type: "note", author: { id: 1, name: "Marina", avatar: null }, body: "Parece o bug do saque", created_at: "2026-11-05T10:05:00Z" },
  ],
  ...over,
});

const COUNTS = { by_status: { open: 3, in_progress: 1, waiting: 0, resolved: 5, closed: 2 }, by_source: { platform: 1, app: 3, site: 0 }, unassigned: 4, mine: 1 };
const ADMIN = { id: 1, name: "Marina", is_platform_admin: true, platform_role: "admin" };
const ROUTES = [{ path: "/admin/support", component: AdminServicePage, validateSearch: validateServiceSearch }, stubRoute("/admin/workspaces/$workspaceId")];

function serve(rows: SupportTicket[], d: SupportTicketDetail = detail(), permissions: string[] = ["read", "support.manage"]) {
  mocks.adminList.mockImplementation(async () => ({ ...listResult(rows as never, rows.length), meta: { ...listResult(rows as never, rows.length).meta, counts: COUNTS } }));
  mocks.adminGet.mockImplementation(async (path: string) => {
    if (path.startsWith("/admin/support/tickets/")) return d;
    if (path === "/admin/platform-team") return { roles: [], members: [{ user_id: 1, name: "Marina", email: "m@h.com", role: "admin", status: "active" }, { user_id: 7, name: "Caio", email: "c@h.com", role: "support", status: "active" }] };
    return { user_id: 7, role: "support", permissions };
  });
  mocks.adminPost.mockResolvedValue({ id: "m3" });
  mocks.adminPatch.mockResolvedValue(ticket());
}

async function renderPage() {
  const view = renderRoutes(ROUTES, "/admin/support");
  await screen.findByRole("heading", { level: 1, name: "Atendimento" });
  return { ...view, user: userEvent.setup() };
}

beforeEach(() => {
  for (const m of [mocks.adminGet, mocks.adminList, mocks.adminPost, mocks.adminPatch]) m.mockReset();
  mocks.auth.user = ADMIN;
});

describe("Suporte (Admin)", () => {
  it("lista os ativos com nº, assunto, solicitante, origem, prioridade e status, e mostra as contagens", async () => {
    serve([ticket()]);
    await renderPage();
    const row = (await screen.findByText("Não consigo sacar meu saldo")).closest('[role="row"]') as HTMLElement;
    expect(within(row).getByText("#1042")).toBeInTheDocument();
    expect(within(row).getByText("Lúcia Prado")).toBeInTheDocument();
    expect(within(row).getByText("App")).toBeInTheDocument();
    expect(within(row).getByText("Alta")).toBeInTheDocument();
    expect(within(row).getByText("Aberto")).toBeInTheDocument();
    expect(within(row).getByText("Sem responsável")).toBeInTheDocument();
    expect(mocks.adminList).toHaveBeenCalledWith("/admin/support/tickets", expect.objectContaining({ status: "active", page: 1 }), expect.anything());
    expect(await screen.findByRole("button", { name: /^Ativos/ })).toHaveTextContent("4");
    expect(screen.getByRole("button", { name: /^Resolvidos/ })).toHaveTextContent("7");
  });

  it("a fila dos ativos estreita para só os abertos, e cada opção traz a contagem da fila", async () => {
    serve([ticket()]);
    const { user } = await renderPage();
    await screen.findByText("Não consigo sacar meu saldo");

    // Só os status que existem nesta fila, e as três contagens somam o total dela: 3 + 1 + 0 = 4.
    const status = screen.getByLabelText("Status");
    expect([...status.querySelectorAll("option")].map((o) => o.textContent)).toEqual([
      "Todos (4)",
      "Aberto (3)",
      "Em andamento (1)",
      "Aguardando cliente (0)",
    ]);

    await user.selectOptions(status, "open");
    await waitFor(() =>
      expect(mocks.adminList).toHaveBeenLastCalledWith(
        "/admin/support/tickets",
        expect.objectContaining({ status: "open", page: 1 }),
        expect.anything(),
      ),
    );
  });

  it("cada fila oferece só os status que existem nela", async () => {
    serve([ticket()]);
    const { user } = await renderPage();
    await screen.findByText("Não consigo sacar meu saldo");
    await user.click(screen.getByRole("button", { name: /^Resolvidos/ }));

    // Nada de "Aberto" aqui: a lista é a da fila, e as contagens são as dela — 5 + 2 = 7.
    const status = await screen.findByLabelText("Status");
    expect([...status.querySelectorAll("option")].map((o) => o.textContent)).toEqual(["Todos (7)", "Resolvido (5)", "Fechado (2)"]);
    await waitFor(() =>
      expect(mocks.adminList).toHaveBeenLastCalledWith(
        "/admin/support/tickets",
        expect.objectContaining({ status: "resolved_all" }),
        expect.anything(),
      ),
    );
  });

  it("filtros e busca viram parâmetros da chamada", async () => {
    serve([ticket()]);
    const { user } = await renderPage();
    await screen.findByText("Não consigo sacar meu saldo");
    await user.selectOptions(screen.getByLabelText("Origem"), "site");
    await user.selectOptions(screen.getByLabelText("Prioridade"), "urgent");
    await user.selectOptions(screen.getByLabelText("Responsável"), "none");
    await waitFor(() =>
      expect(mocks.adminList).toHaveBeenLastCalledWith("/admin/support/tickets", expect.objectContaining({ source: "site", priority: "urgent", assigned: "none" }), expect.anything()),
    );
    await user.click(screen.getByRole("button", { name: /^Resolvidos/ }));
    await waitFor(() => expect(mocks.adminList).toHaveBeenLastCalledWith("/admin/support/tickets", expect.objectContaining({ status: "resolved_all" }), expect.anything()));
  });

  it("estado vazio explica de onde vêm os pedidos", async () => {
    serve([]);
    await renderPage();
    expect(await screen.findByText("Nenhum pedido em aberto")).toBeInTheDocument();
  });

  it("abre o pedido, muda o status e assume o responsável", async () => {
    serve([ticket()]);
    const { user } = await renderPage();
    await user.click(await screen.findByRole("button", { name: /Não consigo sacar/ }));
    const drawer = within(await screen.findByRole("dialog"));
    expect(await drawer.findByText("Ao tocar em sacar o app trava")).toBeInTheDocument();
    // notas internas não aparecem: a conversa é só entre a equipe e quem pediu
    expect(drawer.queryByText("Parece o bug do saque")).not.toBeInTheDocument();
    await user.click(drawer.getByRole("button", { name: /^Status:/ }));
    await user.click(await screen.findByRole("menuitemradio", { name: "Em andamento" }));
    await waitFor(() => expect(mocks.adminPatch).toHaveBeenCalledTimes(1));
    expect(mocks.adminPatch.mock.calls[0][0]).toBe("/admin/support/tickets/t1");
    expect(mocks.adminPatch.mock.calls[0][1]).toEqual({ status: "in_progress" });
    expect(mocks.adminPatch.mock.calls[0][2].idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
    await user.click(drawer.getByRole("button", { name: "Assumir" }));
    await waitFor(() => expect(mocks.adminPatch).toHaveBeenCalledTimes(2));
    expect(mocks.adminPatch.mock.calls[1][1]).toEqual({ assignee_id: 1 });
  });

  it("responde pelo chat: Enter envia, sem texto não envia e não há opção de status nem de nota", async () => {
    serve([ticket()]);
    const { user } = await renderPage();
    await user.click(await screen.findByRole("button", { name: /Não consigo sacar/ }));
    const drawer = within(await screen.findByRole("dialog"));
    const field = await drawer.findByLabelText("Mensagem");
    // sem texto, o botão fica desabilitado e Enter não envia nada
    expect(drawer.getByRole("button", { name: "Enviar mensagem" })).toBeDisabled();
    await user.type(field, "{Enter}");
    expect(mocks.adminPost).not.toHaveBeenCalled();
    // sem "manter status" e sem nota interna
    expect(drawer.queryByRole("button", { name: /^Depois de enviar:/ })).not.toBeInTheDocument();
    expect(drawer.queryByRole("radio", { name: "Nota interna" })).not.toBeInTheDocument();
    await user.type(field, "Já corrigimos, atualize o app.{Enter}");
    await waitFor(() => expect(mocks.adminPost).toHaveBeenCalledTimes(1));
    expect(mocks.adminPost.mock.calls[0][0]).toBe("/admin/support/tickets/t1/messages");
    expect(mocks.adminPost.mock.calls[0][1]).toEqual({ body: "Já corrigimos, atualize o app.", kind: "reply" });
    expect(mocks.adminPost.mock.calls[0][2].idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("pedido do site (sem conta) avisa que a resposta não chega e oferece o e-mail", async () => {
    const site = ticket({ id: "t2", source: "site", requester: { user_id: null, name: "Visitante", email: "v@x.com", phone: null } });
    serve([site], detail({ ...site, messages: [] }));
    const { user } = await renderPage();
    await user.click(await screen.findByRole("button", { name: /Não consigo sacar/ }));
    const drawer = within(await screen.findByRole("dialog"));
    expect(await drawer.findByText(/não tem conta na plataforma/)).toBeInTheDocument();
    expect(drawer.getByRole("link", { name: "v@x.com" })).toHaveAttribute("href", expect.stringContaining("mailto:v@x.com"));
  });

  it("pedido fechado bloqueia o campo e manda reabrir pelo status", async () => {
    const closed = ticket({ status: "closed" });
    serve([closed], detail({ ...closed }));
    const { user } = await renderPage();
    await user.click(await screen.findByRole("button", { name: /Não consigo sacar/ }));
    const drawer = within(await screen.findByRole("dialog"));
    expect(await drawer.findByText(/Reabra pelo status para responder/)).toBeInTheDocument();
    expect(drawer.getByLabelText("Mensagem")).toBeDisabled();
  });

  it("sem a permissão `support.manage` (somente leitura) não há edição nem resposta", async () => {
    mocks.auth.user = { id: 9, name: "Visitante", platform_role: "viewer" };
    serve([ticket()], detail(), ["read"]);
    const { user } = await renderPage();
    await user.click(await screen.findByRole("button", { name: /Não consigo sacar/ }));
    const drawer = within(await screen.findByRole("dialog"));
    expect(await drawer.findByText("Ao tocar em sacar o app trava")).toBeInTheDocument();
    // sem permissão de gerenciar, as propriedades só mostram o valor (sem botão que abre menu)
    expect(drawer.queryByRole("button", { name: /^Status:/ })).not.toBeInTheDocument();
    expect(drawer.queryByLabelText("Mensagem")).not.toBeInTheDocument();
    expect(drawer.queryByRole("button", { name: "Assumir" })).not.toBeInTheDocument();
    expect(drawer.queryByRole("button", { name: "Enviar Hype Points" })).not.toBeInTheDocument();
  });
  it("quem atende envia Hype Points de cortesia sem sair do chamado", async () => {
    serve([ticket()], detail());
    const { user } = await renderPage();
    await user.click(await screen.findByRole("button", { name: /Não consigo sacar/ }));
    const drawer = within(await screen.findByRole("dialog"));
    await user.click(await drawer.findByRole("button", { name: "Enviar Hype Points" }));
    // Abre o diálogo com os três valores e o motivo obrigatório.
    const grupo = within(await screen.findByRole("radiogroup", { name: "Quantidade de Hype Points" }));
    expect(grupo.getAllByRole("radio").map((b) => b.textContent)).toEqual(["25", "50", "100"]);
  });

  it("o chamado se apresenta uma vez só: número e assunto no cabeçalho, não repetidos no corpo", async () => {
    serve([ticket()], detail());
    const { user } = await renderPage();
    await user.click(await screen.findByRole("button", { name: /Não consigo sacar/ }));
    const drawer = within(await screen.findByRole("dialog"));

    // O painel tinha um cartão "Ticket" que repetia, palavra por palavra, o que o cabeçalho já dizia.
    await drawer.findByRole("heading", { name: /Não consigo sacar/ });
    expect(drawer.getAllByText(/Não consigo sacar/)).toHaveLength(1);
    expect(drawer.queryByText("Ticket")).not.toBeInTheDocument();
  });

  it("contato, aparelho e as datas exatas ficam no bloco dobrado, não no topo", async () => {
    serve([ticket()], detail());
    const { user } = await renderPage();
    await user.click(await screen.findByRole("button", { name: /Não consigo sacar/ }));
    const drawer = within(await screen.findByRole("dialog"));

    // Fechado, o bloco não ocupa o topo; aberto, entrega tudo o que saiu de lá — nada se perdeu da tela.
    const fecho = await drawer.findByText("Dados do pedido e do aparelho");
    await user.click(fecho);
    await drawer.findByText("Aberto em");
    expect(drawer.getByText("E-mail")).toBeInTheDocument();
    expect(drawer.getByText("Aparelho")).toBeInTheDocument();

    // O bloco vem ANTES da conversa de propósito: é o que mantém a caixa de escrever no pé do painel, no mesmo
    // lugar em todo chamado. Abrir o bloco tira altura da conversa em vez de empurrar a resposta para baixo.
    const conversa = drawer.getByRole("region", { name: "Conversa" });
    expect(fecho.compareDocumentPosition(conversa) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("pedido do site (sem conta) não oferece Hype Points: não há a quem creditar", async () => {
    const site = ticket({ id: "t2", source: "site", requester: { user_id: null, name: "Visitante", email: "v@x.com", phone: null } });
    serve([site], detail({ ...site, messages: [] }));
    const { user } = await renderPage();
    await user.click(await screen.findByRole("button", { name: /Não consigo sacar/ }));
    const drawer = within(await screen.findByRole("dialog"));
    await drawer.findByText(/não tem conta na plataforma/);
    expect(drawer.queryByRole("button", { name: "Enviar Hype Points" })).not.toBeInTheDocument();
  });


});
