/**
 * Tela "Equipe" do Admin: papéis, pessoas e troca de papel.
 *
 * O QUE PRECISA FUNCIONAR:
 *   - as pessoas vêm primeiro (a linha abre a conta); os três papéis ficam recolhidos em "O que cada papel pode fazer",
 *     com o que podem e quantas pessoas têm cada um;
 *   - o administrador convida pessoas por e-mail e altera papéis (motivo obrigatório, Idempotency-Key, erro em português);
 *   - o papel só habilita a confirmação quando difere do atual; "Tirar da equipe" é uma ação perigosa;
 *   - o último administrador não sai (erro do servidor traduzido);
 *   - suporte e somente leitura veem a lista, sem nenhum botão de mudar.
 *
 * O QUE NÃO PODE ACONTECER:
 *   - botão de mudar para quem não é administrador, ou para a própria conta ("Você");
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  adminGet: vi.fn(),
  adminPatch: vi.fn(),
  adminPost: vi.fn(),
  toastSuccess: vi.fn(),
  auth: { user: null as Record<string, unknown> | null },
}));

vi.mock("@/lib/admin/admin-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/admin/admin-client")>();
  return { ...actual, adminGet: mocks.adminGet, adminPatch: mocks.adminPatch, adminPost: mocks.adminPost };
});
vi.mock("@/contexts/auth-context", () => ({ useAuth: () => ({ user: mocks.auth.user, setUser: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: mocks.toastSuccess, error: vi.fn() } }));

import { toAdminApiError } from "@/lib/admin/admin-client";
import type { AdminPlatformTeam } from "@/shared/admin-platform.types";

import { renderRoutes, stubRoute } from "../users/admin-users-test-utils";
import { AdminTeamPage } from "./admin-team-page";

const TEAM: AdminPlatformTeam = {
  roles: [
    { role: "admin", label: "Administrador", description: "Acesso total ao Admin.", permissions: ["read", "users.moderate", "workspaces.moderate"] },
    { role: "support", label: "Suporte", description: "Lê tudo e suspende contas e workspaces.", permissions: ["read", "users.moderate", "workspaces.moderate"] },
    { role: "viewer", label: "Somente leitura", description: "Só visualiza.", permissions: ["read"] },
  ],
  members: [
    { user_id: 1, name: "Marina Alves", email: "marina@hype.com", role: "admin", status: "active" },
    { user_id: 7, name: "Caio Teodoro", email: "caio@hype.com", photo: "https://cdn.test/caio.jpg", role: "support", status: "active" },
    { user_id: 8, name: "Leo Ramos", email: "leo@hype.com", role: "viewer", status: "suspended" },
  ],
};

const ADMIN_USER = { id: 1, name: "Marina Alves", is_platform_admin: true, platform_role: "admin" };

function serve(team: AdminPlatformTeam = TEAM) {
  mocks.adminGet.mockImplementation(async (path: string) => {
    if (path === "/admin/platform-team") return team;
    if (path === "/admin/me") return { user_id: 7, role: "support", permissions: ["read", "users.moderate"] };
    throw toAdminApiError(404, { message: "x" });
  });
}

const ROUTES = [{ path: "/admin/team", component: AdminTeamPage }, stubRoute("/admin/users/$userId")];

async function renderPage() {
  const view = renderRoutes(ROUTES, "/admin/team");
  await screen.findByRole("heading", { level: 1, name: "Pessoas" });
  await screen.findByText("Caio Teodoro");
  return { ...view, user: userEvent.setup() };
}

/** Buscas de conta feitas pelo seletor (a ilha de Pessoas também chama a API, só para as contagens das abas). */

const rowOf = (name: string) => screen.getByText(name).closest('[role="row"]') as HTMLElement;

beforeEach(() => {
  for (const mock of [mocks.adminGet, mocks.adminPatch, mocks.adminPost, mocks.toastSuccess]) mock.mockReset();
  mocks.auth.user = ADMIN_USER;
  serve();
});

describe("Equipe: papéis e pessoas", () => {
  it("as pessoas vêm antes dos papéis, e os papéis ficam recolhidos", async () => {
    const { container } = await renderPage();
    const people = screen.getByRole("table", { name: "Equipe da plataforma" });
    const summary = screen.getByText("O que cada papel pode fazer");
    expect(people.compareDocumentPosition(summary) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect((summary.closest("details") as HTMLDetailsElement).open).toBe(false);
    expect(container.querySelectorAll("details[open]")).toHaveLength(0);
  });

  it("enquanto a equipe carrega, o bloco de papéis é um esqueleto e o erro da tabela não troca a página", async () => {
    mocks.adminGet.mockImplementation(() => new Promise(() => undefined));
    const { container } = renderRoutes(ROUTES, "/admin/team");
    await screen.findByRole("heading", { level: 1, name: "Pessoas" });
    expect(container.querySelector(".adm-team-roles-skel")).toBeInTheDocument();
    // uma só região de status para o carregamento (a da tabela)
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.queryByText("O que cada papel pode fazer")).not.toBeInTheDocument();
  });

  it("um cartão por papel, com o que pode, o que não pode e quantas pessoas", async () => {
    const { user } = await renderPage();
    await user.click(screen.getByText("O que cada papel pode fazer"));
    const cards = screen.getAllByRole("article");
    expect(cards).toHaveLength(3);
    expect(cards[0]).toHaveTextContent("Administrador");
    expect(cards[0]).toHaveTextContent("1 pessoa");
    expect(cards[0]).toHaveTextContent("Excluir contas e arquivar ou excluir workspaces");
    expect(cards[2]).toHaveTextContent("Somente leitura");
    expect(within(cards[2]).getByLabelText("O que Somente leitura pode")).toHaveTextContent("Ver todas as telas do Admin");
  });

  it("a coluna do estado se chama 'Status', a de ações tem nome para leitor de tela e a linha abre a conta", async () => {
    await renderPage();
    const headers = within(screen.getByRole("table", { name: "Equipe da plataforma" })).getAllByRole("columnheader");
    expect(headers.map((h) => h.getAttribute("aria-label") ?? h.textContent)).toEqual(["Pessoa", "Papel", "Status", "Ações"]);
    expect(screen.getByRole("link", { name: /Caio Teodoro/ })).toHaveAttribute("href", "/admin/users/7");
  });

  it("lista as pessoas com papel e status; a própria conta diz 'Você' e não tem botão", async () => {
    await renderPage();
    expect(within(rowOf("Caio Teodoro")).getByText("Suporte")).toBeInTheDocument();
    expect(within(rowOf("Leo Ramos")).getByText("Suspenso")).toBeInTheDocument();
    expect(within(rowOf("Marina Alves")).getByText("Você")).toBeInTheDocument();
    // as ações (alterar papel e gerar código de recuperação) ficam num menu "Ações" por pessoa: só para o administrador,
    // em quem é da equipe e nunca na própria linha
    expect(within(rowOf("Marina Alves")).queryByRole("button", { name: /^Ações de/ })).not.toBeInTheDocument();
    expect(within(rowOf("Caio Teodoro")).getByRole("button", { name: "Ações de Caio Teodoro" })).toBeInTheDocument();
    expect(within(rowOf("Leo Ramos")).getByRole("button", { name: "Ações de Leo Ramos" })).toBeInTheDocument();
  });

  it("mostra a foto de quem tem; sem foto ficam as iniciais", async () => {
    await renderPage();
    expect(rowOf("Caio Teodoro").querySelector("img")).toHaveAttribute("src", "https://cdn.test/caio.jpg");
    expect(rowOf("Leo Ramos").querySelector("img")).toBeNull();
    expect(within(rowOf("Leo Ramos")).getByText("LR")).toBeInTheDocument();
  });
});

describe("Equipe: alterar papel (administrador)", () => {
  async function openEdit(name = "Caio Teodoro") {
    const ctx = await renderPage();
    await ctx.user.click(within(rowOf(name)).getByRole("button", { name: `Ações de ${name}` }));
    await ctx.user.click(await screen.findByRole("menuitem", { name: "Alterar papel" }));
    const dialog = await screen.findByRole("dialog", { name: `Papel de ${name}` });
    return { ...ctx, dialog };
  }
  const save = () => screen.getByRole("button", { name: "Salvar papel" });

  it("mostra o papel atual e só habilita com um papel diferente e o motivo", async () => {
    const { user, dialog } = await openEdit();
    expect(within(dialog).getByText(/papel atual/)).toBeInTheDocument();
    expect(save()).toBeDisabled();
    await user.type(within(dialog).getByLabelText(/Motivo/), "Mudança de função na equipe");
    expect(save()).toBeDisabled();
    await user.click(within(dialog).getByRole("radio", { name: /Somente leitura/ }));
    expect(save()).toBeEnabled();
    await user.click(within(dialog).getByRole("radio", { name: /Suporte/ }));
    expect(save()).toBeDisabled();
  });

  it("confirma: PATCH com role e motivo, Idempotency-Key, aviso e a lista atualizada", async () => {
    mocks.adminPatch.mockResolvedValue({ user_id: 7, role: "viewer", previous_role: "support" });
    const { user, dialog } = await openEdit();
    await user.click(within(dialog).getByRole("radio", { name: /Somente leitura/ }));
    await user.type(within(dialog).getByLabelText(/Motivo/), "Mudança de função na equipe");
    await user.click(save());

    await waitFor(() => expect(mocks.adminPatch).toHaveBeenCalledTimes(1));
    const [path, body, options] = mocks.adminPatch.mock.calls[0];
    expect(path).toBe("/admin/users/7/platform-role");
    expect(body).toEqual({ role: "viewer", reason: "Mudança de função na equipe" });
    expect(options.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/i);
    expect(mocks.toastSuccess).toHaveBeenCalledWith("Papel definido: Somente leitura.", expect.anything());
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("'Tirar da equipe' é perigoso: botão próprio e envia role null", async () => {
    mocks.adminPatch.mockResolvedValue({ user_id: 7, role: null, previous_role: "support" });
    const { user, dialog } = await openEdit();
    await user.click(within(dialog).getByRole("radio", { name: /Tirar da equipe/ }));
    await user.type(within(dialog).getByLabelText(/Motivo/), "Saiu da empresa");
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Tirar da equipe" }));
    await waitFor(() => expect(mocks.adminPatch).toHaveBeenCalled());
    expect(mocks.adminPatch.mock.calls[0][1]).toEqual({ role: null, reason: "Saiu da empresa" });
    expect(mocks.toastSuccess).toHaveBeenCalledWith("Pessoa tirada da equipe.", expect.anything());
  });

  it("LAST_PLATFORM_ADMIN: explica que precisa promover outra conta e deixa o diálogo aberto", async () => {
    mocks.adminPatch.mockRejectedValue(
      toAdminApiError(409, { message: "x", error: "LAST_PLATFORM_ADMIN" }),
    );
    const { user, dialog } = await openEdit("Caio Teodoro");
    await user.click(within(dialog).getByRole("radio", { name: /Somente leitura/ }));
    await user.type(within(dialog).getByLabelText(/Motivo/), "Teste do último administrador");
    await user.click(save());
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("única conta administradora ativa");
    expect(mocks.toastSuccess).not.toHaveBeenCalled();
  });

  it("validação do servidor em inglês vira frase em português", async () => {
    mocks.adminPatch.mockRejectedValue(
      toAdminApiError(400, { message: ["reason must be longer than or equal to 5 characters"], error: "Bad Request" }),
    );
    const { user, dialog } = await openEdit();
    await user.click(within(dialog).getByRole("radio", { name: /Somente leitura/ }));
    await user.type(within(dialog).getByLabelText(/Motivo/), "Mudança de função na equipe");
    await user.click(save());
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("O motivo precisa ter pelo menos 5 caracteres.");
  });
});

describe("Equipe: convidar por e-mail", () => {
  const INVITE = { id: "inv-3", email: "novo@hype.com", role: "support", role_label: "Suporte", has_account: false, invited_by: { user_id: 1, name: "Marina Alves" }, expires_at: "2099-01-01T00:00:00Z", created_at: "2026-12-01T00:00:00Z" };

  function serveInvites(invites: unknown[] = []) {
    const base = mocks.adminGet.getMockImplementation();
    mocks.adminGet.mockImplementation(async (path: string, ...rest: unknown[]) => {
      if (path === "/admin/platform-team/invites") return invites;
      return base ? base(path, ...rest) : undefined;
    });
  }

  it("o botão abre o convite por e-mail: só habilita com e-mail válido, papel e motivo, e envia o contrato da API", async () => {
    serveInvites();
    mocks.adminPost.mockResolvedValue({ invite: INVITE, email_sent: true });
    const { user } = await renderPage();
    await user.click(screen.getByRole("button", { name: "Adicionar pessoa" }));
    const dialog = await screen.findByRole("dialog", { name: "Convidar pessoa para a equipe" });

    const send = screen.getByRole("button", { name: "Enviar convite" });
    expect(send).toBeDisabled();
    await user.type(within(dialog).getByLabelText("E-mail"), "novo@hype");
    await user.click(within(dialog).getByRole("radio", { name: /Suporte/ }));
    await user.type(within(dialog).getByLabelText(/Motivo/), "Novo atendente de suporte");
    expect(send).toBeDisabled(); // e-mail incompleto
    await user.type(within(dialog).getByLabelText("E-mail"), ".com");
    expect(send).toBeEnabled();
    await user.click(send);

    await waitFor(() => expect(mocks.adminPost).toHaveBeenCalled());
    expect(mocks.adminPost.mock.calls[0][0]).toBe("/admin/platform-team/invites");
    expect(mocks.adminPost.mock.calls[0][1]).toEqual({ email: "novo@hype.com", role: "support", reason: "Novo atendente de suporte" });
    expect(mocks.adminPost.mock.calls[0][2]).toEqual({ idempotencyKey: expect.any(String) });
  });

  it("erro 409 do convite aparece em português dentro do diálogo", async () => {
    serveInvites();
    mocks.adminPost.mockRejectedValue(toAdminApiError(409, { error: "PLATFORM_INVITE_CREATOR", message: "x" }));
    const { user } = await renderPage();
    await user.click(screen.getByRole("button", { name: "Adicionar pessoa" }));
    const dialog = await screen.findByRole("dialog", { name: "Convidar pessoa para a equipe" });
    await user.type(within(dialog).getByLabelText("E-mail"), "criador@hype.com");
    await user.click(within(dialog).getByRole("radio", { name: /Somente leitura/ }));
    await user.type(within(dialog).getByLabelText(/Motivo/), "Teste de convite");
    await user.click(screen.getByRole("button", { name: "Enviar convite" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("conta de criador");
  });

  it("lista os convites pendentes, reenvia e cancela com motivo", async () => {
    serveInvites([INVITE]);
    mocks.adminPost.mockResolvedValue({ invite: INVITE, email_sent: true });
    const { user } = await renderPage();
    expect(await screen.findByText("novo@hype.com")).toBeInTheDocument();
    expect(screen.getByText("Sem conta ainda")).toBeInTheDocument();
    expect(screen.getByText("Convidado por Marina Alves")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Ações do convite de novo@hype.com" }));
    await user.click(await screen.findByRole("menuitem", { name: "Reenviar convite" }));
    await waitFor(() => expect(mocks.adminPost).toHaveBeenCalledWith("/admin/platform-team/invites/inv-3/resend", {}, expect.anything()));

    await user.click(screen.getByRole("button", { name: "Ações do convite de novo@hype.com" }));
    await user.click(await screen.findByRole("menuitem", { name: "Cancelar convite" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Cancelar convite" });
    await user.type(within(dialog).getByLabelText(/Motivo/), "Convite enviado por engano");
    await user.click(within(dialog).getByRole("button", { name: "Cancelar convite" }));
    await waitFor(() =>
      expect(mocks.adminPost).toHaveBeenCalledWith("/admin/platform-team/invites/inv-3/cancel", { reason: "Convite enviado por engano" }, expect.anything()),
    );
  });

  it("suporte não vê convites pendentes", async () => {
    serveInvites([INVITE]);
    mocks.auth.user = { id: 7, name: "Caio Teodoro", is_platform_admin: false, platform_role: "support" };
    await renderPage();
    expect(screen.queryByText("novo@hype.com")).not.toBeInTheDocument();
  });
});
