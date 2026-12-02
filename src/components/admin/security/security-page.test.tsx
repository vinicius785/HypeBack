/**
 * Tela "Segurança" (sentinela): alertas, vigiados e permissão.
 *
 * O QUE PRECISA FUNCIONAR:
 *   - lista de alertas com gravidade, título, nome e e-mail, canal (App/Painel), data no fuso de Brasília e anotação;
 *   - "Marcar como visto" com anotação opcional e "Marcar todos como vistos" com confirmação;
 *   - lista vazia: "Nenhum alerta novo. A sentinela está de olho.";
 *   - 403 da API: "Sem permissão", sem quebrar a tela; quem não é administrador nem pede os dados;
 *   - vigiados: ativos primeiro, nome da conta ou "Ainda sem conta"; 409 ao cadastrar mostra o texto fixo; "Parar de vigiar" com confirmação.
 *
 * O QUE NÃO PODE ACONTECER:
 *   - mandar Idempotency-Key (estas rotas não usam);
 *   - escrever o e-mail em console.
 */
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  adminGet: vi.fn(),
  adminGetEnvelope: vi.fn(),
  adminPostPlain: vi.fn(),
  adminPatchPlain: vi.fn(),
  adminDelete: vi.fn(),
  toastSuccess: vi.fn(),
  auth: { user: null as Record<string, unknown> | null },
}));

vi.mock("@/lib/admin/admin-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/admin/admin-client")>();
  return {
    ...actual,
    adminGet: mocks.adminGet,
    adminGetEnvelope: mocks.adminGetEnvelope,
    adminPostPlain: mocks.adminPostPlain,
    adminPatchPlain: mocks.adminPatchPlain,
    adminDelete: mocks.adminDelete,
  };
});
vi.mock("@/contexts/auth-context", () => ({ useAuth: () => ({ user: mocks.auth.user, setUser: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: mocks.toastSuccess, error: vi.fn() } }));

import { toAdminApiError } from "@/lib/admin/admin-client";
import type {
  AdminActionAlert,
  AttackAnonymizerWaveAlert,
  AttackCodeGuessingAlert,
  AttackEnumerationAlert,
  AttackIpDeniedAlert,
  AttackUserProbingAlert,
  AttackVolumeAlert,
  SecurityAlert,
  SecurityWatch,
  SignupDomainClusterAlert,
  SecurityWatchActivityRow,
  SignupWaveAlert,
  StaffResetAttemptAlert,
  WatchedActiveAlert,
} from "@/shared/admin-platform.types";

import { renderRoutes, stubRoute } from "../users/admin-users-test-utils";
import { SecurityPage } from "./security-page";

const ADMIN = { id: 1, name: "Marina", is_platform_admin: true, platform_role: "admin" };

const ALERT: SecurityAlert = {
  id: 5,
  kind: "watched_login",
  severity: "high",
  title: "Conta conta vigiada abriu sessão".replace("Conta conta", "Conta"),
  details: { channel: "mobile-app" },
  created_at: "2026-11-10T01:30:00Z", // 22:30 de 09/11 em Brasília
  seen_at: null,
  note: null,
  user: { id: 42, name: "Bia Santos", email: "bia@marca.com" },
};

const WATCHES: SecurityWatch[] = [
  { id: 1, email: "antigo@marca.com", reason: "Caso encerrado", active: false, created_at: "2026-10-01T12:00:00Z", deactivated_at: "2026-10-20T12:00:00Z", registered_user: null },
  { id: 2, email: "novo@marca.com", reason: "Suspeita de fraude", active: true, created_at: "2026-11-01T12:00:00Z", deactivated_at: null, registered_user: { id: 9, name: "Caio Teodoro" } },
  { id: 3, email: "sem-conta@marca.com", reason: "Pedido do jurídico", active: true, created_at: "2026-11-02T12:00:00Z", deactivated_at: null, registered_user: null },
];

function alertsPage(data: SecurityAlert[], unseen = data.filter((a) => !a.seen_at).length) {
  return { data, meta: { total: data.length, unseen, limit: 50, offset: 0 } };
}

const SHIELD_OFF = { configured: true, active: false, id: null, activated_at: null, expires_at: null, reason: null, activated_by: null };
const HELD_NONE = { accounts: 0, withdrawals: 0, withdrawals_list: [] };

function serve(
  options: {
    alerts?: SecurityAlert[];
    watches?: SecurityWatch[];
    activity?: SecurityWatchActivityRow[] | "forbidden";
    shield?: Record<string, unknown>;
    held?: Record<string, unknown>;
    summary?: Record<string, unknown>;
    ips?: Record<string, unknown>[];
    ipActivity?: Record<string, unknown>[];
  } = {},
) {
  mocks.adminGetEnvelope.mockImplementation(async (path: string) => {
    if (path.includes("/watch-ips/") && path.includes("/activity")) {
      const rows = options.ipActivity ?? [];
      return { data: rows, meta: { total: rows.length, limit: 100, offset: 0 } };
    }
    if (path.includes("/activity")) {
      if (options.activity === "forbidden") throw toAdminApiError(403, { message: "Forbidden resource" });
      const rows = options.activity ?? [];
      return { data: rows, meta: { total: rows.length, limit: 100, offset: 0 } };
    }
    return alertsPage(options.alerts ?? [ALERT]);
  });
  mocks.adminGet.mockImplementation(async (path: string) => {
    if (path === "/admin/security/alerts/summary")
      return { unseen: (options.alerts ?? [ALERT]).filter((a) => !a.seen_at).length, ...(options.summary ?? {}) };
    if (path === "/admin/security/watch-ips") return options.ips ?? [];
    if (path === "/admin/security/watchlist") return options.watches ?? WATCHES;
    if (path === "/admin/security/shield") return options.shield ?? SHIELD_OFF;
    if (path === "/admin/security/shield/held") return options.held ?? HELD_NONE;
    throw toAdminApiError(404, { message: "x" });
  });
}

/** Escolhe uma opção no painel do botão de filtro da ilha (um botão só, com os filtros "Mostrar", "Tipo" e "Estado"). */
async function chooseFilter(user: ReturnType<typeof userEvent.setup>, filter: "Mostrar" | "Tipo" | "Estado", value: string) {
  await user.click(screen.getByRole("button", { name: /^Filtros/ }));
  await user.selectOptions(screen.getByRole("combobox", { name: filter }), value);
}

const ROUTES = [
  {
    path: "/admin/security",
    component: SecurityPage,
    validateSearch: (raw: Record<string, unknown>) => ({ tab: raw.tab, status: raw.status, sub: raw.sub }),
  },
  stubRoute("/admin/users/$userId"),
  stubRoute("/admin/users"),
];

async function renderPage(url = "/admin/security") {
  const view = renderRoutes(ROUTES, url);
  await screen.findByRole("heading", { level: 1, name: "Segurança" });
  return { ...view, user: userEvent.setup() };
}

/** Fecha a gaveta aberta (se houver) e espera ela sair, para a tabela de trás voltar a ser acessível. */
async function closeDrawer(user: ReturnType<typeof userEvent.setup>) {
  if (!screen.queryByRole("dialog")) return;
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
}

/** Aba Alertas: a tabela da plataforma (alerta, gravidade, situação, quando); o detalhe abre numa gaveta ao clicar no título. */
const findAlertTable = () => screen.findByRole("table", { name: "Alertas de segurança" });
const alertTable = () => within(screen.getByRole("table", { name: "Alertas de segurança" }));
const bodyRows = (table: ReturnType<typeof within>) => table.getAllByRole("row").filter((row: HTMLElement) => within(row).queryAllByRole("cell").length > 0);
const alertRows = () => bodyRows(alertTable());

/** Abre na tabela o alerta de título `title` (o nome do botão é título + quem) e devolve o detalhe na gaveta. */
async function openAlert(user: ReturnType<typeof userEvent.setup>, title: string) {
  await closeDrawer(user);
  await findAlertTable();
  await user.click(alertTable().getByRole("button", { name: (name) => name.startsWith(title) }));
  return within(await screen.findByRole("article", { name: `Alerta: ${title}` }));
}

/** A gaveta aberta (título, descrição e rodapé com as ações). */
const drawer = () => within(screen.getByRole("dialog"));

/** Abre o primeiro alerta da tabela. */
async function openFirstAlert(user: ReturnType<typeof userEvent.setup>) {
  await findAlertTable();
  const row = alertRows()[0];
  await user.click(within(row).getAllByRole("button")[0]);
  return within(await screen.findByRole("article", { name: /^Alerta:/ }));
}

/** Aba Vigiados: abre na tabela o e-mail (ou IP) e devolve o detalhe dele (motivo, prazo, ações e atividade inline). */
const findWatchTable = () => screen.findByRole("table", { name: "Vigiados" });
const watchTable = () => within(screen.getByRole("table", { name: "Vigiados" }));
async function openWatch(user: ReturnType<typeof userEvent.setup>, label: string) {
  await closeDrawer(user);
  await findWatchTable();
  await user.click(watchTable().getByRole("button", { name: (name) => name.startsWith(label) }));
  return within(await screen.findByRole("article", { name: `Vigiado: ${label}` }));
}

beforeEach(() => {
  for (const mock of [mocks.adminGet, mocks.adminGetEnvelope, mocks.adminPostPlain, mocks.adminDelete, mocks.toastSuccess]) mock.mockReset();
  mocks.auth.user = ADMIN;
  serve();
});

describe("Segurança: alertas", () => {
  it("mostra o alerta com gravidade, conta, canal, data de Brasília e o aviso de privacidade", async () => {
    const { user } = await renderPage();
    await findAlertTable();
    const table = alertTable();
    // colunas da tabela da plataforma
    expect(table.getAllByRole("columnheader").map((header) => header.textContent)).toEqual(["Alerta", "Gravidade", "Situação", "Quando"]);
    // a tabela traz o essencial: título, quem, gravidade, situação e quando
    const row = alertRows()[0];
    expect(within(row).getByRole("button", { name: "Conta vigiada abriu sessão Bia Santos" })).toBeInTheDocument();
    expect(within(row).getByText("Alta")).toBeInTheDocument();
    expect(within(row).getByText("Novo")).toBeInTheDocument();
    expect(within(row).getByTitle("09/11/2026 22:30")).toBeInTheDocument();
    // clicar no título abre a gaveta com o detalhe
    await user.click(within(row).getByRole("button", { name: /^Conta vigiada abriu sessão/ }));
    const drawer = within(await screen.findByRole("dialog", { name: "Conta vigiada abriu sessão" }));
    expect(drawer.getByText(/bia@marca.com · Bia Santos · 22:30/)).toBeInTheDocument();
    const detail = within(screen.getByRole("article", { name: "Alerta: Conta vigiada abriu sessão" }));
    expect(detail.getByRole("img", { name: "Gravidade Alta, Conta vigiada" })).toBeInTheDocument();
    expect(detail.getByText("App")).toBeInTheDocument();
    // "Ver conta" é um link-botão da seção "Ir para"
    expect(detail.getByRole("heading", { level: 3, name: "Ir para" })).toBeInTheDocument();
    expect(detail.getByRole("button", { name: "Ver conta" })).toBeInTheDocument();
    expect(drawer.getByRole("button", { name: "Marcar como visto" })).toBeInTheDocument();
    expect(screen.getByText("Estas informações são visíveis apenas para administradores da plataforma.")).toBeInTheDocument();
    // o filtro padrão é "Novos", e a API é chamada com status=unseen, limit e offset
    expect(screen.getByRole("combobox", { name: "Mostrar" })).toHaveValue("unseen");
    expect(mocks.adminGetEnvelope).toHaveBeenCalledWith(
      "/admin/security/alerts",
      { status: "unseen", limit: 50, offset: 0 },
      expect.anything(),
    );
  });

  it("canal do painel aparece como Painel; alerta visto fica esmaecido, com a data da visualização e a anotação", async () => {
    serve({ alerts: [{ ...ALERT, id: 6, severity: "low", details: { channel: "backoffice" }, seen_at: "2026-11-10T13:00:00Z", note: "Era a própria pessoa" }] });
    const { user } = await renderPage("/admin/security?status=all");
    await findAlertTable();
    const row = alertRows()[0];
    expect(within(row).getByText("Baixa")).toBeInTheDocument();
    expect(within(row).getByText("Visto")).toBeInTheDocument();
    const detail = await openFirstAlert(user);
    expect(detail.getByText("Backoffice")).toBeInTheDocument();
    expect(detail.getByRole("img", { name: "Gravidade Baixa, Conta vigiada" })).toBeInTheDocument();
    expect(detail.getByText("Visto em 10/11/2026 10:00")).toBeInTheDocument();
    expect(detail.getByText("“Era a própria pessoa”")).toBeInTheDocument();
    expect(within(screen.getByRole("dialog")).queryByRole("button", { name: "Marcar como visto" })).toBeNull();
  });

  it("sem alertas novos mostra o estado vazio", async () => {
    serve({ alerts: [] });
    await renderPage();
    expect(await screen.findByText("Nenhum alerta novo. A sentinela está de olho.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Marcar todos como vistos" })).toBeDisabled();
  });

  it("403 da API mostra Sem permissão e a tela continua de pé", async () => {
    mocks.adminGetEnvelope.mockRejectedValue(toAdminApiError(403, { message: "Forbidden resource" }));
    await renderPage();
    expect(await screen.findByText("Sem permissão")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Segurança" })).toBeInTheDocument();
  });

  it("quem não é administrador vê Sem permissão e nenhuma chamada é feita", async () => {
    mocks.auth.user = { id: 7, name: "Caio", is_platform_admin: false, platform_role: "support" };
    await renderPage();
    expect(screen.getByText("Sem permissão")).toBeInTheDocument();
    expect(mocks.adminGet).not.toHaveBeenCalled();
    expect(mocks.adminGetEnvelope).not.toHaveBeenCalled();
  });

  it("marcar como visto: anotação opcional, sem Idempotency-Key", async () => {
    mocks.adminPostPlain.mockResolvedValue({ id: 5 });
    const { user } = await renderPage();
    await openFirstAlert(user);
    await user.click(within(screen.getByRole("dialog", { name: "Conta vigiada abriu sessão" })).getByRole("button", { name: "Marcar como visto" }));
    const dialog = await screen.findByRole("dialog", { name: "Marcar como visto" });
    await user.type(within(dialog).getByLabelText(/Anotação/), "  Conferido  ");
    await user.click(within(dialog).getByRole("button", { name: "Marcar como visto" }));
    await waitFor(() => expect(mocks.adminPostPlain).toHaveBeenCalledTimes(1));
    expect(mocks.adminPostPlain).toHaveBeenCalledWith("/admin/security/alerts/5/seen", { note: "Conferido" });
    expect(mocks.toastSuccess).toHaveBeenCalledWith("Alerta marcado como visto.", expect.anything());
  });

  it("marcar como visto sem anotação não manda corpo", async () => {
    mocks.adminPostPlain.mockResolvedValue({ id: 5 });
    const { user } = await renderPage();
    await openFirstAlert(user);
    await user.click(within(screen.getByRole("dialog", { name: "Conta vigiada abriu sessão" })).getByRole("button", { name: "Marcar como visto" }));
    const dialog = await screen.findByRole("dialog", { name: "Marcar como visto" });
    await user.click(within(dialog).getByRole("button", { name: "Marcar como visto" }));
    await waitFor(() => expect(mocks.adminPostPlain).toHaveBeenCalledWith("/admin/security/alerts/5/seen", undefined));
  });

  it("marcar todos como vistos pede confirmação e chama seen-all", async () => {
    mocks.adminPostPlain.mockResolvedValue({ marked: 3 });
    const { user } = await renderPage();
    await user.click(await screen.findByRole("button", { name: "Marcar todos como vistos" }));
    const dialog = await screen.findByRole("alertdialog", {}, { timeout: 100 }).catch(() => screen.findByRole("dialog"));
    expect(mocks.adminPostPlain).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Marcar todos" }));
    await waitFor(() => expect(mocks.adminPostPlain).toHaveBeenCalledWith("/admin/security/alerts/seen-all"));
    expect(mocks.toastSuccess).toHaveBeenCalledWith("3 alertas marcados como vistos.", expect.anything());
  });
});

const ADMIN_ACTION: AdminActionAlert = {
  id: 20,
  kind: "admin_action",
  severity: "high",
  title: "Papel na equipe da plataforma alterado — Fulano Alvo",
  details: {
    action_log_id: 99,
    action: "user.platform_role_change",
    action_label: "Alterou o papel de um usuário na equipe da plataforma",
    actor_name: "Marina Alves",
    actor_role: "platform_admin",
    target_type: "user",
    target_id: "7",
    target_label: "Fulano Alvo",
    reason: "Promoção aprovada pela diretoria",
    ip: "203.0.113.7",
  },
  created_at: "2026-11-10T01:30:00Z",
  seen_at: null,
  note: null,
  user: { id: 1, name: "Marina Alves", email: "marina@hype.com" },
};

describe("Segurança: alertas de ações no Admin (admin_action)", () => {
  it("mostra o selo do tipo, o título e quem fez; sem canal App/Painel", async () => {
    serve({ alerts: [ADMIN_ACTION] });
    const { user } = await renderPage();
    await findAlertTable();
    const row = alertRows()[0];
    expect(within(row).getByText("Papel na equipe da plataforma alterado — Fulano Alvo")).toBeInTheDocument();
    expect(within(row).getByText("Marina Alves")).toBeInTheDocument();
    const detail = await openFirstAlert(user);
    expect(detail.getByRole("img", { name: "Gravidade Alta, Ação no Admin" })).toBeInTheDocument();
    expect(detail.getByText("Ação no Admin")).toBeInTheDocument();
    expect(drawer().getByRole("heading", { level: 2, name: "Papel na equipe da plataforma alterado — Fulano Alvo" })).toBeInTheDocument();
    expect(drawer().getByText(/Feito por Marina Alves/)).toBeInTheDocument();
    expect(detail.queryByText("App")).toBeNull();
    expect(detail.queryByText("Backoffice")).toBeNull();
    expect(detail.queryByText("Conta vigiada")).toBeNull();
  });

  it("o detalhe mostra motivo, alvo traduzido, papel de quem fez e IP, sem precisar abrir nada", async () => {
    serve({ alerts: [ADMIN_ACTION] });
    const { user } = await renderPage();
    const detail = await openFirstAlert(user);
    // os detalhes técnicos ficam recolhidos num <details>, sem "Ver detalhes" nem o menu "⋯"
    expect((detail.getByText("Detalhes técnicos").closest("details") as HTMLDetailsElement).open).toBe(false);
    expect(detail.getByText("Motivo informado")).toBeInTheDocument();
    expect(detail.getByText("Promoção aprovada pela diretoria")).toBeInTheDocument();
    expect(detail.getByText("Fulano Alvo · Usuário")).toBeInTheDocument();
    expect(detail.getByText("Administrador da plataforma")).toBeInTheDocument();
    expect(detail.getByText("203.0.113.7")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Ações do alerta/ })).toBeNull();
  });

  it("sem IP o campo IP nem aparece; equipe e tipo desconhecido do alvo são traduzidos ou ficam como vieram", async () => {
    serve({
      alerts: [{ ...ADMIN_ACTION, details: { ...ADMIN_ACTION.details, ip: null, actor_role: "platform_staff", target_type: "workspace", target_label: "Acme" } }],
    });
    const { user } = await renderPage();
    const detail = await openFirstAlert(user);
    expect(detail.queryByText("IP")).toBeNull();
    expect(detail.getByText("Equipe")).toBeInTheDocument();
    expect(detail.getByText("Acme · Workspace")).toBeInTheDocument();
  });

  it("motivo e alvo com HTML aparecem como texto, nunca como HTML", async () => {
    const evil = '<img src=x onerror="alert(1)"><b>negrito</b>';
    serve({ alerts: [{ ...ADMIN_ACTION, details: { ...ADMIN_ACTION.details, reason: evil, target_label: "<script>x</script>" } }] });
    const { user } = await renderPage();
    await openFirstAlert(user);
    const article = screen.getByRole("article", { name: /^Alerta:/ });
    expect(within(article).getByText(evil)).toBeInTheDocument();
    expect(article.querySelector("img")).toBeNull();
    expect(article.querySelector("script")).toBeNull();
    expect(article.querySelector("b > b, b + b")).toBeNull();
  });

  it("watched_login continua igual: selo Conta vigiada, canal e sem botão de detalhes", async () => {
    serve({ alerts: [ALERT] });
    const { user } = await renderPage();
    const detail = await openFirstAlert(user);
    expect(detail.getByText("Conta vigiada")).toBeInTheDocument();
    expect(detail.getByText("App")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Ações do alerta/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /detalhes/i })).toBeNull();
  });

  it("tipo desconhecido não quebra: título e pessoa, sem selo nem detalhes", async () => {
    serve({ alerts: [{ id: 30, kind: "novo_tipo", severity: "medium", title: "Algo novo aconteceu", details: { x: 1 }, created_at: "2026-11-10T01:30:00Z", seen_at: null, note: null, user: { id: 3, name: "Bia", email: "bia@marca.com" } }] });
    const { user } = await renderPage();
    await findAlertTable();
    const row = alertRows()[0];
    expect(within(row).getByText("Algo novo aconteceu")).toBeInTheDocument();
    expect(within(row).getByText("Bia")).toBeInTheDocument();
    const detail = await openFirstAlert(user);
    expect(drawer().getByRole("heading", { level: 2, name: "Algo novo aconteceu" })).toBeInTheDocument();
    expect(detail.getByRole("img", { name: "Gravidade Média" })).toBeInTheDocument(); // sem tipo no rótulo
    expect(detail.queryByText("Ação no Admin")).toBeNull();
    expect(detail.queryByText("Conta vigiada")).toBeNull();
    expect(detail.queryByText("Detalhes técnicos")).toBeNull();
  });

  it("filtro por tipo (no cliente): ações no Admin escondem as contas vigiadas e vice-versa", async () => {
    serve({ alerts: [ALERT, ADMIN_ACTION] });
    const { user } = await renderPage();
    await findAlertTable();
    expect(alertRows()).toHaveLength(2);
    await chooseFilter(user, "Tipo", "admin_action");
    expect(alertRows()).toHaveLength(1);
    expect(alertTable().getByRole("button", { name: /^Papel na equipe da plataforma alterado/ })).toBeInTheDocument();
    await chooseFilter(user, "Tipo", "watched_login");
    expect(alertRows()).toHaveLength(1);
    expect(alertTable().getByRole("button", { name: /^Conta vigiada abriu sessão/ })).toBeInTheDocument();
    await chooseFilter(user, "Tipo", "all");
    expect(alertRows()).toHaveLength(2);
  });
});

const IP_DENIED: AttackIpDeniedAlert = {
  id: 40,
  kind: "attack_ip_denied",
  severity: "high",
  title: "IP com muitas tentativas negadas",
  details: { ip: "198.51.100.9", count: 5, window_minutes: 10, last_status: 403, last_path: "/api/backoffice/admin/users" },
  created_at: "2026-11-10T01:30:00Z",
  seen_at: null,
  note: null,
  user: null,
};

const PROBING: AttackUserProbingAlert = {
  id: 41,
  kind: "attack_user_probing",
  severity: "medium",
  title: "Conta recebendo muitos erros de acesso",
  details: { ip: "203.0.113.50", count: 12, window_minutes: 5, last_status: 404, last_path: "/api/campaigns/999/contracts" },
  created_at: "2026-11-10T01:30:00Z",
  seen_at: null,
  note: null,
  user: { id: 3, name: "Bia Santos", email: "bia@marca.com" },
};

const WAVE: SignupWaveAlert = {
  id: 42,
  kind: "signup_wave",
  severity: "medium",
  title: "Muitos cadastros em pouco tempo",
  details: { count: 40, window_minutes: 10 },
  created_at: "2026-11-10T01:30:00Z",
  seen_at: null,
  note: null,
  user: null,
};

describe("Segurança: alertas de ataque à API", () => {
  it("attack_ip_denied: selo, resumo com o IP, sem canal e sem Ver conta; o detalhe traz IP, rota e status", async () => {
    serve({ alerts: [IP_DENIED] });
    const { user } = await renderPage();
    await findAlertTable();
    expect(within(alertRows()[0]).getByText("198.51.100.9")).toBeInTheDocument();
    const detail = await openFirstAlert(user);
    expect(detail.getByRole("img", { name: "Gravidade Alta, IP suspeito" })).toBeInTheDocument();
    expect(detail.getByText("IP suspeito")).toBeInTheDocument();
    expect(detail.getByText(/5 tentativas negadas em 10 min vindas do IP/)).toBeInTheDocument();
    expect(detail.getAllByText("198.51.100.9").length).toBeGreaterThan(0);
    expect(detail.queryByText("App")).toBeNull();
    expect(detail.queryByText("Backoffice")).toBeNull();
    expect(drawer().queryByText(/Feito por|Conta suspeita:/)).toBeNull();
    expect(detail.queryByRole("button", { name: "Ver conta" })).toBeNull();
    // rota e status ficam em "Detalhes técnicos"
    expect(detail.getByText("/api/backoffice/admin/users")).toBeInTheDocument();
    expect(detail.getByText("403")).toBeInTheDocument();
    expect(detail.getByText("/api/backoffice/admin/users")).toHaveClass("adm-sec-mono");
  });

  it("attack_user_probing: 'Conta suspeita:' com nome e e-mail, resumo, Ver conta e detalhe com IP, rota e status", async () => {
    serve({ alerts: [PROBING] });
    const { user } = await renderPage();
    const detail = await openFirstAlert(user);
    expect(drawer().getByText(/^Conta suspeita: Bia Santos/)).toBeInTheDocument();
    expect(detail.getByText("12 erros de acesso (403/404) em 5 min")).toBeInTheDocument();
    expect(drawer().queryByText(/Feito por/)).toBeNull();
    expect(detail.queryByText("App")).toBeNull();
    expect(detail.getByRole("button", { name: "Ver conta" })).toBeInTheDocument();
    expect(detail.getByText("203.0.113.50")).toBeInTheDocument();
    expect(detail.getByText("/api/campaigns/999/contracts")).toBeInTheDocument();
    expect(detail.getByText("404")).toBeInTheDocument();
  });

  it("attack_user_probing sem conta e sem IP: não quebra, mostra 'não identificada' e um traço no IP", async () => {
    serve({ alerts: [{ ...PROBING, user: null, details: { ...PROBING.details, ip: null } }] });
    const { user } = await renderPage();
    const detail = await openFirstAlert(user);
    expect(drawer().getByText(/^Conta suspeita: não identificada/)).toBeInTheDocument();
    expect(detail.queryByRole("button", { name: "Ver conta" })).toBeNull();
    expect(detail.getByText("IP").nextElementSibling).toHaveTextContent("—");
  });

  it("attack_ip_denied com uma conta (não esperado): continua mostrando o IP e ganha Ver conta", async () => {
    serve({ alerts: [{ ...IP_DENIED, user: { id: 8, name: "Caio", email: "caio@marca.com" } }] });
    const { user } = await renderPage();
    const detail = await openFirstAlert(user);
    expect(detail.getByRole("button", { name: "Ver conta" })).toBeInTheDocument();
    expect(detail.getAllByText("198.51.100.9").length).toBeGreaterThan(0);
  });

  it("signup_wave: selo, resumo; sem canal, sem detalhes e sem menu (não há o que abrir)", async () => {
    serve({ alerts: [WAVE] });
    const { user } = await renderPage();
    const detail = await openFirstAlert(user);
    expect(detail.getByRole("img", { name: "Gravidade Média, Onda de cadastros" })).toBeInTheDocument();
    expect(detail.getByText("Onda de cadastros")).toBeInTheDocument();
    expect(detail.getByText("40 contas novas em 10 min")).toBeInTheDocument();
    expect(detail.queryByText("App")).toBeNull();
    expect(detail.queryByText("Detalhes técnicos")).toBeNull();
    expect(screen.queryByRole("button", { name: /Ações do alerta/ })).toBeNull();
  });

  it("IP e rota com HTML aparecem como texto, nunca como HTML", async () => {
    const evil = '<img src=x onerror="alert(1)">/admin';
    serve({ alerts: [{ ...IP_DENIED, details: { ...IP_DENIED.details, last_path: evil } }] });
    const { user } = await renderPage();
    await openFirstAlert(user);
    const article = screen.getByRole("article", { name: /^Alerta:/ });
    expect(within(article).getByText(evil)).toBeInTheDocument();
    expect(article.querySelector("img")).toBeNull();
  });

  it("filtro por tipo agrupa: Ataques reúne os de ataque e Cadastros reúne onda e domínio", async () => {
    serve({ alerts: [ALERT, IP_DENIED, PROBING, WAVE] });
    const { user } = await renderPage();
    await findAlertTable();
    expect(alertRows()).toHaveLength(4);
    await chooseFilter(user, "Tipo", "attacks");
    expect(alertRows()).toHaveLength(2);
    expect(alertTable().getByRole("button", { name: /^Conta recebendo muitos erros de acesso/ })).toBeInTheDocument();
    await chooseFilter(user, "Tipo", "signups");
    expect(alertRows()).toHaveLength(1);
    expect(alertTable().getByRole("button", { name: /^Muitos cadastros em pouco tempo/ })).toBeInTheDocument();
  });
});

const BASE = { created_at: "2026-11-10T01:30:00Z", seen_at: null, note: null } as const;

const CODE_GUESSING: AttackCodeGuessingAlert = {
  ...BASE,
  id: 50,
  kind: "attack_code_guessing",
  severity: "high",
  title: "Chute de código de verificação",
  details: { target: "b***@marca.com", count: 30, distinct_ips: 6, window_minutes: 10, last_status: 400, last_path: "/api/auth/first-access" },
  user: { id: 5, name: "Dani Lima", email: "dani@marca.com" },
};
const VOLUME: AttackVolumeAlert = {
  ...BASE,
  id: 51,
  kind: "attack_volume",
  severity: "medium",
  title: "Volume anormal de chamadas",
  details: { ip: "203.0.113.20", count: 900, window_minutes: 5, new_account: true, last_path: "/api/creators" },
  user: { id: 6, name: "Leo Ramos", email: "leo@marca.com" },
};
const ENUMERATION: AttackEnumerationAlert = {
  ...BASE,
  id: 52,
  kind: "attack_enumeration",
  severity: "high",
  title: "Varredura de dados",
  details: { ip: "203.0.113.21", distinct_ids: 250, window_minutes: 10, route: "/api/creators/:id" },
  user: { id: 7, name: "Ana Prado", email: "ana@marca.com" },
};
const ANONYMIZER: AttackAnonymizerWaveAlert = {
  ...BASE,
  id: 53,
  kind: "attack_anonymizer_wave",
  severity: "medium",
  title: "Onda de rede anônima",
  details: { count: 18, window_minutes: 15, last_path: "/api/auth/login" },
  user: null,
};
const STAFF_RESET: StaffResetAttemptAlert = {
  ...BASE,
  id: 54,
  kind: "staff_reset_attempt",
  severity: "high",
  title: "Tentativas de redefinir a senha de uma conta da equipe",
  details: { target: "m***@hype.com", staff: true, watched: false, attempts: 7, distinct_ips: 2, ips: ["198.51.100.1", "198.51.100.2"], paths: ["/api/auth/forgot-password", "/api/auth/reset-password"] },
  user: { id: 1, name: "Marina Alves", email: "marina@hype.com" },
};
const DOMAIN_CLUSTER: SignupDomainClusterAlert = {
  ...BASE,
  id: 55,
  kind: "signup_domain_cluster",
  severity: "medium",
  title: "Muitos cadastros do mesmo domínio",
  details: { domain: "mailbox.example", count: 25, window_minutes: 30 },
  user: null,
};

describe("Segurança: todos os tipos de alerta da sentinela", () => {
  it("attack_code_guessing: 'Conta alvo:', resumo com o alvo e os IPs, e o aviso de rede Tor com 5 IPs ou mais", async () => {
    serve({ alerts: [CODE_GUESSING] });
    const { user } = await renderPage();
    const detail = await openFirstAlert(user);
    expect(detail.getByRole("img", { name: "Gravidade Alta, Chute de código" })).toBeInTheDocument();
    expect(detail.getByText("Chute de código")).toBeInTheDocument();
    expect(drawer().getByText(/^Conta alvo: Dani Lima/)).toBeInTheDocument();
    expect(detail.getByText(/30 códigos errados em 10 min para/)).toHaveTextContent("30 códigos errados em 10 min para b***@marca.com, vindos de 6 IPs");
    // o alvo mascarado aparece no resumo e na linha do detalhe, sempre em monoespaçada
    const targets = detail.getAllByText("b***@marca.com");
    expect(targets.length).toBeGreaterThan(0);
    for (const node of targets) expect(node).toHaveClass("adm-sec-mono");
    expect(detail.getByText("IPs diferentes: possível rede Tor")).toBeInTheDocument();
    expect(detail.queryByText("App")).toBeNull();
    expect(detail.getByRole("button", { name: "Ver conta" })).toBeInTheDocument();
    expect(detail.getByText("/api/auth/first-access")).toBeInTheDocument();
  });

  it("attack_code_guessing com poucos IPs não tem o aviso; sem conta mostra o e-mail mascarado como alvo", async () => {
    serve({ alerts: [{ ...CODE_GUESSING, user: null, details: { ...CODE_GUESSING.details, distinct_ips: 1 } }] });
    const { user } = await renderPage();
    const detail = await openFirstAlert(user);
    expect(detail.queryByText(/possível rede Tor/)).toBeNull();
    expect(drawer().getByText(/Conta alvo:/)).toHaveTextContent(/Conta alvo: b\*\*\*@marca.com/);
    expect(detail.getByText(/vindo de 1 IP$/)).toBeInTheDocument();
    expect(detail.queryByRole("button", { name: "Ver conta" })).toBeNull();
  });

  it("attack_volume: resumo e a etiqueta de conta nova só quando new_account é verdadeiro", async () => {
    serve({ alerts: [VOLUME] });
    const first = await renderPage();
    const detail = await openFirstAlert(first.user);
    // a etiqueta fica sob o resumo; a linha "Conta nova" do detalhe (Sim/Não) é outra coisa
    const chip = { selector: ".adm-td-chips span" };
    expect(detail.getByRole("img", { name: "Gravidade Média, Volume anormal" })).toBeInTheDocument();
    expect(drawer().getByText(/^Conta suspeita: Leo Ramos/)).toBeInTheDocument();
    expect(detail.getByText("900 chamadas em 5 min")).toBeInTheDocument();
    expect(detail.getByText("Conta nova (menos de 48 h)", chip)).toBeInTheDocument();
    first.unmount();
    serve({ alerts: [{ ...VOLUME, details: { ...VOLUME.details, new_account: false } }] });
    const second = await renderPage();
    expect((await openFirstAlert(second.user)).queryByText("Conta nova (menos de 48 h)", chip)).toBeNull();
  });

  it("attack_enumeration: resumo com a rota em monoespaçada e 'Conta suspeita:'", async () => {
    serve({ alerts: [ENUMERATION] });
    const { user } = await renderPage();
    const detail = await openFirstAlert(user);
    expect(detail.getByRole("img", { name: "Gravidade Alta, Varredura de dados" })).toBeInTheDocument();
    expect(drawer().getByText(/^Conta suspeita: Ana Prado/)).toBeInTheDocument();
    expect(detail.getByText(/Leu 250 registros diferentes em 10 min na rota/)).toBeInTheDocument();
    // a rota aparece no resumo e na linha do detalhe, sempre em monoespaçada
    const routes = detail.getAllByText("/api/creators/:id");
    expect(routes.length).toBeGreaterThan(0);
    for (const node of routes) expect(node).toHaveClass("adm-sec-mono");
    expect(detail.getByText("Registros diferentes").nextElementSibling).toHaveTextContent("250");
  });

  it("attack_anonymizer_wave: selo e resumo, sem conta e sem canal", async () => {
    serve({ alerts: [ANONYMIZER] });
    const { user } = await renderPage();
    const detail = await openFirstAlert(user);
    expect(detail.getByRole("img", { name: "Gravidade Média, Rede anônima" })).toBeInTheDocument();
    expect(detail.getByText("Rede anônima")).toBeInTheDocument();
    expect(detail.getByText("18 tentativas bloqueadas de rede anônima (Tor/VPN) em 15 min")).toBeInTheDocument();
    expect(detail.queryByText("App")).toBeNull();
    expect(detail.queryByText("Backoffice")).toBeNull();
    expect(detail.queryByRole("button", { name: "Ver conta" })).toBeNull();
  });

  it("staff_reset_attempt com equipe: em vermelho, 'Conta visada:', etiqueta Equipe e a lista de IPs e rotas", async () => {
    serve({ alerts: [STAFF_RESET] });
    const { user } = await renderPage();
    await openFirstAlert(user);
    const article = screen.getByRole("article", { name: /^Alerta:/ });
    // o destaque em vermelho saiu: a gravidade Alta no selo da gaveta é o sinal
    expect(within(article).getByRole("img", { name: /^Gravidade Alta/ })).toBeInTheDocument();
    const detail = within(article);
    expect(detail.getByText("Conta da equipe visada")).toBeInTheDocument();
    expect(drawer().getByText(/^Conta visada: Marina Alves/)).toBeInTheDocument();
    expect(detail.getByText(/7 tentativas de redefinir a senha de/)).toHaveTextContent("7 tentativas de redefinir a senha de m***@hype.com");
    expect(detail.getByText("Equipe")).toBeInTheDocument();
    expect(detail.queryByText("Vigiado")).toBeNull();
    expect(drawer().getByRole("heading", { level: 2, name: "Tentativas de redefinir a senha de uma conta da equipe" })).toBeInTheDocument();
    expect(detail.getByRole("button", { name: "Ver conta" })).toBeInTheDocument();
    for (const text of ["198.51.100.1", "198.51.100.2", "/api/auth/forgot-password", "/api/auth/reset-password"]) {
      expect(detail.getByText(text)).toBeInTheDocument();
    }
  });

  it("staff_reset_attempt só vigiado e sem conta: etiqueta Vigiado, sem Equipe, alvo mascarado no lugar da conta", async () => {
    serve({ alerts: [{ ...STAFF_RESET, user: null, details: { ...STAFF_RESET.details, staff: false, watched: true, ips: [], paths: [] } }] });
    const { user } = await renderPage();
    const detail = await openFirstAlert(user);
    expect(detail.getByText("Vigiado")).toBeInTheDocument();
    expect(detail.queryByText("Equipe")).toBeNull();
    expect(drawer().getByText(/Conta visada:/)).toHaveTextContent(/Conta visada: m\*\*\*@hype.com/);
    expect(detail.queryByRole("button", { name: "Ver conta" })).toBeNull();
  });

  it("signup_domain_cluster: resumo com o domínio e o botão que leva a Pessoas com a busca por @domínio", async () => {
    serve({ alerts: [DOMAIN_CLUSTER] });
    const { user, router } = await renderPage();
    const detail = await openFirstAlert(user);
    expect(detail.getByText("Domínio repetido")).toBeInTheDocument();
    expect(drawer().getByText(/^@mailbox.example/)).toBeInTheDocument();
    expect(detail.getByText(/25 contas novas do domínio/)).toHaveTextContent("25 contas novas do domínio mailbox.example em 30 min");
    await user.click(detail.getByRole("button", { name: "Ver cadastros deste domínio" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/admin/users"));
    expect(router.state.location.search).toMatchObject({ search: "@mailbox.example" });
  });

  it("filtros Equipe visada e Cadastros mostram só os seus tipos", async () => {
    serve({ alerts: [ALERT, STAFF_RESET, WAVE, DOMAIN_CLUSTER] });
    const { user } = await renderPage();
    await findAlertTable();
    await chooseFilter(user, "Tipo", "staff");
    expect(alertRows()).toHaveLength(1);
    await chooseFilter(user, "Tipo", "signups");
    expect(alertRows()).toHaveLength(2);
  });
});

const ACCESS = { ip: "203.0.113.7", user_agent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)", device: "iPhone/iPad (iOS)", new_ip: true };

const WATCHED_ACTIVE: WatchedActiveAlert = {
  id: 60,
  kind: "watched_active",
  severity: "medium",
  title: "Conta vigiada está ativa",
  details: { ...ACCESS, first_path: "/api/campaigns" },
  created_at: "2026-11-10T01:30:00Z",
  seen_at: null,
  note: null,
  user: { id: 2, name: "Bia Santos", email: "bia@marca.com" },
};

describe("Segurança: conta vigiada com IP e aparelho", () => {
  it("watched_login com IP novo: canal, aparelho, IP, etiqueta IP novo e o User-Agent no detalhe", async () => {
    serve({ alerts: [{ ...ALERT, title: "Conta vigiada abriu sessão de um IP novo", details: { channel: "mobile-app", ...ACCESS } }] });
    const { user } = await renderPage();
    const detail = await openFirstAlert(user);
    expect(drawer().getByRole("heading", { level: 2, name: "Conta vigiada abriu sessão de um IP novo" })).toBeInTheDocument();
    expect(detail.getByText("App")).toBeInTheDocument();
    // o resumo (sob o título) traz aparelho e IP; a linha "Aparelho" do detalhe repete só o aparelho
    expect(detail.getByText(/iPhone\/iPad \(iOS\)/, { selector: ".adm-td-what" })).toHaveTextContent("iPhone/iPad (iOS) · IP 203.0.113.7");
    const ips = detail.getAllByText("203.0.113.7");
    expect(ips.length).toBeGreaterThan(0);
    for (const node of ips) expect(node).toHaveClass("adm-sec-mono");
    expect(detail.getByText("IP novo")).toBeInTheDocument();
    expect(detail.getByText(/Mozilla\/5.0/)).toHaveClass("adm-sec-mono");
  });

  it("watched_login sem IP novo (new_ip falso ou desconhecido) não tem a etiqueta; sem IP nem aparelho não tem resumo nem detalhes", async () => {
    serve({ alerts: [{ ...ALERT, details: { channel: "backoffice", ip: "203.0.113.8", device: "Windows", new_ip: false, user_agent: null } }] });
    const first = await renderPage();
    const detail = await openFirstAlert(first.user);
    expect(detail.getByText("Backoffice")).toBeInTheDocument();
    expect(detail.getByText(/Windows/, { selector: ".adm-td-what" })).toHaveTextContent("Windows · IP 203.0.113.8");
    expect(detail.queryByText("IP novo")).toBeNull();
    first.unmount();

    serve({ alerts: [{ ...ALERT, details: { channel: "mobile-app", ip: null, user_agent: null, device: null, new_ip: null } }] });
    const second = await renderPage();
    const bare = await openFirstAlert(second.user);
    expect(bare.queryByText("IP novo")).toBeNull();
    expect(bare.queryByText(/IP/)).toBeNull();
    expect(bare.queryByText("Detalhes técnicos")).toBeNull();
  });

  it("watched_active: selo Vigiado ativo, resumo com aparelho e IP, IP novo e a primeira rota no detalhe", async () => {
    serve({ alerts: [WATCHED_ACTIVE] });
    const { user } = await renderPage();
    const detail = await openFirstAlert(user);
    expect(detail.getByRole("img", { name: "Gravidade Média, Vigiado ativo" })).toBeInTheDocument();
    expect(detail.getByText("Vigiado ativo")).toBeInTheDocument();
    expect(detail.getByText(/Conta vigiada está ativa ·/, { selector: ".adm-td-what" })).toHaveTextContent("Conta vigiada está ativa · iPhone/iPad (iOS) · IP 203.0.113.7");
    expect(detail.getByText("IP novo")).toBeInTheDocument();
    expect(detail.queryByText("App")).toBeNull();
    expect(detail.getByText("/api/campaigns")).toHaveClass("adm-sec-mono");
    expect(detail.getByText("Primeira rota vista no minuto")).toBeInTheDocument();
  });

  it("User-Agent e rota com HTML aparecem como texto", async () => {
    const evil = '<img src=x onerror="alert(1)">';
    serve({ alerts: [{ ...WATCHED_ACTIVE, details: { ...ACCESS, user_agent: evil, first_path: evil } }] });
    const { user } = await renderPage();
    await openFirstAlert(user);
    const article = screen.getByRole("article", { name: /^Alerta:/ });
    expect(within(article).getAllByText(evil).length).toBe(2);
    expect(article.querySelector("img")).toBeNull();
  });

  it("o filtro Contas vigiadas inclui o vigiado ativo", async () => {
    serve({ alerts: [ALERT, WATCHED_ACTIVE, IP_DENIED] });
    const { user } = await renderPage();
    await findAlertTable();
    await chooseFilter(user, "Tipo", "watched_login");
    expect(alertRows()).toHaveLength(2);
  });
});

const ACTIVITY: SecurityWatchActivityRow[] = [
  { id: 3, created_at: "2026-11-10T13:05:00Z", method: "GET", path: "/api/campaigns", status: 200, ip: "203.0.113.7", user_agent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)", hits: 3, user: null },
  { id: 2, created_at: "2026-11-10T13:04:00Z", method: "POST", path: "/api/auth/login", status: 401, ip: "203.0.113.7", user_agent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)", hits: 1, user: null },
  { id: 1, created_at: "2026-11-10T13:00:00Z", method: "GET", path: "/api/me", status: 500, ip: "198.51.100.4", user_agent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)", hits: 1, user: null },
];

describe("Segurança: atividade dos vigiados", () => {
  it("cada vigiado mostra a última atividade (data, hora e há quanto tempo) ou 'Nenhuma atividade ainda'", async () => {
    serve({
      watches: [
        { ...WATCHES[1], last_activity_at: "2026-11-10T13:05:00Z" },
        { ...WATCHES[2], last_activity_at: null },
      ],
    });
    const { user } = await renderPage("/admin/security?tab=watchlist");
    const list = await screen.findByRole("table", { name: "Vigiados" });
    // sem atividade: a coluna "Última atividade" diz "Nenhuma" e o detalhe também
    const rows = bodyRows(within(list));
    expect(within(rows[0]).getByText("Nenhuma")).toBeInTheDocument();
    const without = await openWatch(user, "sem-conta@marca.com");
    expect(without.getByText("Última atividade").nextElementSibling).toHaveTextContent("Nenhuma");
    const withActivity = await openWatch(user, "novo@marca.com");
    expect(withActivity.getByText("Última atividade").nextElementSibling).not.toHaveTextContent("Nenhuma");
    expect(within(rows[1]).getByTitle("10/11/2026 10:05")).toBeInTheDocument();
  });

  it("variação do e-mail: mostra 'Conta: {e-mail da conta}' só quando difere do e-mail vigiado", async () => {
    serve({
      watches: [
        { ...WATCHES[1], email: "fulano@gmail.com", registered_user: { id: 9, name: "Fulano", email: "fu.lano+x@gmail.com" } },
        { ...WATCHES[2], email: "igual@marca.com", registered_user: { id: 10, name: "Igual", email: "IGUAL@marca.com" } },
      ],
    });
    const { user } = await renderPage("/admin/security?tab=watchlist");
    await screen.findByRole("table", { name: "Vigiados" });
    await openWatch(user, "igual@marca.com");
    expect(drawer().queryByText(/Conta:/)).toBeNull();
    await openWatch(user, "fulano@gmail.com");
    expect(drawer().getByText(/Conta: fu.lano\+x@gmail.com/)).toBeInTheDocument();
  });

  it("sem atividade: estado vazio e o aviso de 30 dias", async () => {
    serve({ activity: [] });
    const { user } = await renderPage("/admin/security?tab=watchlist");
    const detail = await openWatch(user, "novo@marca.com");
    expect(await detail.findByText("Sem atividade registrada nos últimos 30 dias.")).toBeInTheDocument();
    expect(detail.getByText("Registro de rotas e IPs, guardado por 30 dias, visível só para administradores. Não inclui o conteúdo das requisições.")).toBeInTheDocument();
    expect(mocks.adminGetEnvelope).toHaveBeenCalledWith("/admin/security/watchlist/2/activity", { limit: 100, offset: 0 }, expect.anything());
  });

  it("com dados: horário de Brasília, método, rota, status, ×hits, IP e aparelho", async () => {
    serve({ activity: ACTIVITY });
    const { user } = await renderPage("/admin/security?tab=watchlist");
    const detail = await openWatch(user, "novo@marca.com");
    expect(await detail.findByText("/api/campaigns")).toHaveClass("adm-sec-mono");
    expect(detail.getByText("10/11/2026 10:05")).toBeInTheDocument();
    expect(detail.getByText("×3")).toBeInTheDocument();
    expect(detail.getByText("200")).toBeInTheDocument();
    expect(detail.getByText("401")).toBeInTheDocument();
    expect(detail.getByText("500")).toBeInTheDocument();
    expect(detail.getAllByText("iPhone/iPad").length).toBe(2);
    expect(detail.getByText("Windows")).toBeInTheDocument();
    expect(detail.getByText("POST")).toBeInTheDocument();
  });

  it("filtros no cliente: por IP e só erros", async () => {
    serve({ activity: ACTIVITY });
    const { user } = await renderPage("/admin/security?tab=watchlist");
    const detail = await openWatch(user, "novo@marca.com");
    await detail.findByText("/api/campaigns");
    await user.selectOptions(detail.getByRole("combobox", { name: "Filtrar por IP" }), "198.51.100.4");
    expect(detail.queryByText("/api/campaigns")).toBeNull();
    expect(detail.getByText("/api/me")).toBeInTheDocument();
    await user.selectOptions(detail.getByRole("combobox", { name: "Filtrar por IP" }), "");
    await user.selectOptions(detail.getByRole("combobox", { name: "Filtrar por status" }), "errors");
    expect(detail.queryByText("/api/campaigns")).toBeNull();
    expect(detail.getByText("/api/auth/login")).toBeInTheDocument();
    expect(detail.getByText("/api/me")).toBeInTheDocument();
  });

  it("403 na atividade mostra Sem permissão; rota com HTML vira texto", async () => {
    serve({ activity: "forbidden" });
    const first = await renderPage("/admin/security?tab=watchlist");
    const detail = await openWatch(first.user, "novo@marca.com");
    expect(await detail.findByText("Sem permissão")).toBeInTheDocument();
    first.unmount();

    const evil = '<img src=x onerror="alert(1)">';
    serve({ activity: [{ ...ACTIVITY[0], path: evil }] });
    const second = await renderPage("/admin/security?tab=watchlist");
    const again = await openWatch(second.user, "novo@marca.com");
    expect(await again.findByText(evil)).toBeInTheDocument();
    expect(screen.getByRole("article", { name: "Vigiado: novo@marca.com" }).querySelector("img")).toBeNull();
  });
});

describe("Segurança: a ilha só esquenta quando aconteceu algo", () => {
  it("sem alertas novos: tranquila, sem o vermelho nem o alerta na sentinela", async () => {
    serve({ alerts: [] });
    const { container } = await renderPage();
    expect(await screen.findByText("Tudo tranquilo")).toBeInTheDocument();
    expect(container.querySelector(".adm-sec-isl")).not.toHaveClass("adm-sec-isl-alert");
    expect(container.querySelector(".adm-sentinel")).toHaveAttribute("data-state", "calm");
  });

  it("com alertas novos: a ilha, o título e a sentinela passam para o alerta", async () => {
    serve({ alerts: [ALERT, { ...ALERT, id: 6 }, { ...ALERT, id: 7 }] });
    const { container } = await renderPage();
    expect(await screen.findByRole("heading", { level: 2, name: /3 alertas novos/ })).toBeInTheDocument();
    expect(container.querySelector(".adm-sec-isl")).toHaveClass("adm-sec-isl-alert");
    expect(container.querySelector(".adm-sentinel")).toHaveAttribute("data-state", "alert");
  });

  it("alerta já visto não é vermelho (selo cinza)", async () => {
    serve({ alerts: [{ ...ALERT, id: 6, seen_at: "2026-11-10T13:00:00Z" }] });
    const { container } = await renderPage("/admin/security?status=all");
    const title = await screen.findByRole("button", { name: /^Conta vigiada abriu sessão/ });
    // visto: sem a marca de "novo" no título e Situação "Visto"
    // (a gravidade do alerta antigo segue colorida no selo: ver relatório)
    expect(title).not.toHaveAttribute("data-new");
    expect(within(alertRows()[0]).getByText("Visto")).toBeInTheDocument();
    expect(container.querySelector(".adm-sec-isl")).not.toHaveClass("adm-sec-isl-alert");
  });
});

describe("Segurança: vigiados", () => {
  it("abre mostrando só os ativos; o encerrado só aparece em Todos ou Inativos", async () => {
    const { user } = await renderPage("/admin/security?tab=watchlist");
    const list = await screen.findByRole("table", { name: "Vigiados" });
    expect(screen.getByRole("combobox", { name: "Estado" })).toHaveValue("active");
    expect(within(list).getAllByRole("columnheader").map((header) => header.textContent)).toEqual(["Vigiado", "Situação", "Prazo", "Última atividade"]);
    expect(bodyRows(within(list)).map((row: HTMLElement) => within(row).getByText(/@marca\.com$/).textContent)).toEqual(["sem-conta@marca.com", "novo@marca.com"]);
    await chooseFilter(user, "Estado", "inactive");
    expect(bodyRows(watchTable())).toHaveLength(1);
    await chooseFilter(user, "Estado", "all");
    expect(bodyRows(watchTable())).toHaveLength(3);
  });

  it("sem nenhum ativo, avisa e oferece 'Ver todos' (o histórico dos encerrados)", async () => {
    serve({ watches: [WATCHES[0]] });
    const { user } = await renderPage("/admin/security?tab=watchlist");
    expect(await screen.findByText("Nenhum vigiado ativo")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Ver todos" }));
    const list = await screen.findByRole("table", { name: "Vigiados" });
    expect(within(list).getByText("antigo@marca.com")).toBeInTheDocument();
  });

  it("lista ativos primeiro, com a indicação de conta e o aviso de privacidade", async () => {
    const { user } = await renderPage("/admin/security?tab=watchlist");
    await screen.findByRole("table", { name: "Vigiados" });
    await chooseFilter(user, "Estado", "all");
    const rows = bodyRows(watchTable());
    expect(rows.map((row: HTMLElement) => within(row).getByText(/@marca\.com$/).textContent)).toEqual(["sem-conta@marca.com", "novo@marca.com", "antigo@marca.com"]);
    expect(within(rows[0]).getByText("Ativo")).toBeInTheDocument();
    expect(within(rows[1]).getByText("Ativo")).toBeInTheDocument();
    expect(within(rows[2]).getByText("Inativo")).toBeInTheDocument();
    // com conta, a tabela mostra o nome de quem é; sem conta, só o tipo
    expect(within(rows[1]).getByText("E-mail · Caio Teodoro")).toBeInTheDocument();
    expect(within(rows[0]).getByText("E-mail")).toBeInTheDocument();
    // ativo e sem conta: sem Ver conta, com Parar de vigiar
    let detail = await openWatch(user, "sem-conta@marca.com");
    expect(detail.getByRole("heading", { level: 3, name: "Motivo" })).toBeInTheDocument();
    expect(detail.getByText("Pedido do jurídico")).toBeInTheDocument();
    expect(drawer().queryByRole("button", { name: "Ver conta" })).toBeNull();
    expect(drawer().getByRole("button", { name: "Parar de vigiar" })).toBeInTheDocument();
    // encerrado e sem conta: só Reativar vigilância (nada de Ver conta nem Parar de vigiar), e "Parou em"
    detail = await openWatch(user, "antigo@marca.com");
    expect(detail.getByText("Parou em")).toBeInTheDocument();
    expect(drawer().getByRole("button", { name: "Reativar vigilância" })).toBeInTheDocument();
    expect(drawer().queryByRole("button", { name: "Ver conta" })).toBeNull();
    expect(drawer().queryByRole("button", { name: "Parar de vigiar" })).toBeNull();
    // ativo com conta: o nome da conta, Ver conta e Parar de vigiar
    detail = await openWatch(user, "novo@marca.com");
    expect(detail.getByText("Prazo")).toBeInTheDocument();
    expect(drawer().getByText(/Caio Teodoro/)).toBeInTheDocument();
    expect(drawer().getByRole("button", { name: "Ver conta" })).toBeInTheDocument();
    expect(drawer().getByRole("button", { name: "Parar de vigiar" })).toBeInTheDocument();
    expect(screen.getByText("Estas informações são visíveis apenas para administradores da plataforma.")).toBeInTheDocument();
  });

  it("Vigiar e-mail valida o motivo e manda e-mail e motivo", async () => {
    mocks.adminPostPlain.mockResolvedValue({ id: 10, reactivated: false });
    const { user } = await renderPage("/admin/security?tab=watchlist");
    await user.click(await screen.findByRole("button", { name: "Vigiar" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("E-mail ou IP"), "Fulano@Marca.com");
    await user.type(within(dialog).getByLabelText("Motivo"), "abc");
    await user.click(within(dialog).getByRole("button", { name: "Vigiar" }));
    expect(await within(dialog).findByText("Descreva o motivo com pelo menos 5 caracteres.")).toBeInTheDocument();
    expect(mocks.adminPostPlain).not.toHaveBeenCalled();
    await user.type(within(dialog).getByLabelText("Motivo"), "de");
    await user.click(within(dialog).getByRole("button", { name: "Vigiar" }));
    await waitFor(() => expect(mocks.adminPostPlain).toHaveBeenCalledWith("/admin/security/watchlist", { email: "fulano@marca.com", reason: "abcde", days: 7 }));
    expect(mocks.toastSuccess).toHaveBeenCalled();
  });

  it("409 WATCH_ALREADY_ACTIVE mostra que o e-mail já é vigiado e mantém o diálogo aberto", async () => {
    mocks.adminPostPlain.mockRejectedValue(toAdminApiError(409, { statusCode: 409, error: "WATCH_ALREADY_ACTIVE", message: "Esse e-mail já está na lista de vigiados." }));
    const { user } = await renderPage("/admin/security?tab=watchlist");
    await user.click(await screen.findByRole("button", { name: "Vigiar" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("E-mail ou IP"), "novo@marca.com");
    await user.type(within(dialog).getByLabelText("Motivo"), "Suspeita de fraude");
    await user.click(within(dialog).getByRole("button", { name: "Vigiar" }));
    expect(await within(dialog).findByText("Esse e-mail já está na lista de vigiados.")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("409 de variação do e-mail (Gmail com pontos ou +algo) mostra a mensagem da API", async () => {
    mocks.adminPostPlain.mockRejectedValue(toAdminApiError(409, { statusCode: 409, error: "WATCH_ALREADY_ACTIVE", message: "Uma variação desse e-mail já está na lista de vigiados." }));
    const { user } = await renderPage("/admin/security?tab=watchlist");
    await user.click(await screen.findByRole("button", { name: "Vigiar" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("E-mail ou IP"), "no.vo+x@marca.com");
    await user.type(within(dialog).getByLabelText("Motivo"), "Suspeita de fraude");
    await user.click(within(dialog).getByRole("button", { name: "Vigiar" }));
    expect(await within(dialog).findByText("Uma variação desse e-mail já está na lista de vigiados.")).toBeInTheDocument();
  });

  it("Parar de vigiar pede confirmação e chama DELETE", async () => {
    mocks.adminDelete.mockResolvedValue({ id: 3 });
    const { user } = await renderPage("/admin/security?tab=watchlist");
    // o mais recente (sem conta ainda): sem Ver conta, só Parar de vigiar
    await openWatch(user, "sem-conta@marca.com");
    expect(drawer().queryByRole("button", { name: "Ver conta" })).toBeNull();
    await user.click(drawer().getByRole("button", { name: "Parar de vigiar" }));
    const dialog = await screen.findByRole("dialog", { name: "Parar de vigiar" });
    expect(within(dialog).getByText("A conta deixa de gerar alertas. O histórico fica guardado.")).toBeInTheDocument();
    expect(mocks.adminDelete).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Parar de vigiar" }));
    await waitFor(() => expect(mocks.adminDelete).toHaveBeenCalledWith("/admin/security/watchlist/3"));
  });
});

describe("Segurança: prazo da vigilância", () => {
  const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();

  async function openDialog() {
    const { user } = await renderPage("/admin/security?tab=watchlist");
    await user.click(await screen.findByRole("button", { name: "Vigiar" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("E-mail ou IP"), "fulano@marca.com");
    await user.type(within(dialog).getByLabelText("Motivo"), "Suspeita de fraude");
    return { user, dialog };
  }

  it("oferece 7 dias (sugerido), 30, 90 e sem prazo; 7 dias já vem escolhido", async () => {
    const { dialog } = await openDialog();
    const select = within(dialog).getByLabelText("Prazo") as HTMLSelectElement;
    expect(select.tagName).toBe("SELECT");
    expect(within(select).getAllByRole("option").map((option) => option.textContent)).toEqual(["7 dias", "30 dias", "90 dias", "Sem prazo"]);
    expect(select).toHaveValue("7");
    expect(within(dialog).getByText("Depois disso a vigilância termina sozinha.")).toBeInTheDocument();
  });

  it("30 dias envia days: 30; 'Sem prazo' não envia days", async () => {
    mocks.adminPostPlain.mockResolvedValue({ id: 10, reactivated: false, expires_at: null });
    const first = await openDialog();
    await first.user.selectOptions(within(first.dialog).getByLabelText("Prazo"), "30 dias");
    await first.user.click(within(first.dialog).getByRole("button", { name: "Vigiar" }));
    await waitFor(() => expect(mocks.adminPostPlain).toHaveBeenLastCalledWith("/admin/security/watchlist", { email: "fulano@marca.com", reason: "Suspeita de fraude", days: 30 }));
    cleanup();

    const second = await openDialog();
    await second.user.selectOptions(within(second.dialog).getByLabelText("Prazo"), "Sem prazo");
    expect(within(second.dialog).getByText("Fica ativa até alguém parar.")).toBeInTheDocument();
    await second.user.click(within(second.dialog).getByRole("button", { name: "Vigiar" }));
    await waitFor(() => expect(mocks.adminPostPlain).toHaveBeenCalledTimes(2));
    expect(mocks.adminPostPlain).toHaveBeenLastCalledWith("/admin/security/watchlist", { email: "fulano@marca.com", reason: "Suspeita de fraude" });
  });

  it("a tabela e a gaveta mostram 'Até …', 'Sem prazo' e 'Encerrou em'", async () => {
    const watches: SecurityWatch[] = [
      { ...WATCHES[1], id: 21, email: "longe@marca.com", expires_at: inDays(20) },
      { ...WATCHES[2], id: 23, email: "livre@marca.com", expires_at: null },
      { ...WATCHES[0], id: 24, email: "vencido@marca.com", expires_at: inDays(-3) },
    ];
    serve({ watches });
    const { user } = await renderPage("/admin/security?tab=watchlist");
    await chooseFilter(user, "Estado", "all");
    const rowOf = (label: string) => bodyRows(watchTable()).find((row: HTMLElement) => within(row).queryByText(label)) as HTMLElement;
    expect(within(rowOf("longe@marca.com")).getByText(/^Até \d{2}\/\d{2}\/\d{4}$/)).toBeInTheDocument();
    expect(within(rowOf("livre@marca.com")).getByText("Sem prazo")).toBeInTheDocument();
    expect(within(rowOf("vencido@marca.com")).getByText(/^Encerrou em /)).toBeInTheDocument();
    // o prazo também aparece no detalhe de cada vigiado (clique na tabela para abrir)
    const far = await openWatch(user, "longe@marca.com");
    expect(far.getByText("Prazo").nextElementSibling).toHaveTextContent(/^Até /);
    expect((await openWatch(user, "livre@marca.com")).getByText("Prazo").nextElementSibling).toHaveTextContent("Sem prazo");
    // encerrado: "Parou em" no detalhe
    const ended = await openWatch(user, "vencido@marca.com");
    expect(ended.getByText("Parou em")).toBeInTheDocument();
  });

  it("reativar um inativo abre o mesmo formulário com e-mail e motivo e deixa escolher o prazo", async () => {
    mocks.adminPostPlain.mockResolvedValue({ id: 1, reactivated: true, expires_at: inDays(90) });
    const { user } = await renderPage("/admin/security?tab=watchlist");
    await chooseFilter(user, "Estado", "inactive");
    await openWatch(user, "antigo@marca.com");
    await user.click(drawer().getByRole("button", { name: "Reativar vigilância" }));
    const dialog = await screen.findByRole("dialog", { name: "Reativar vigilância" });
    expect(within(dialog).getByLabelText("E-mail")).toHaveValue("antigo@marca.com");
    await user.click(within(dialog).getByRole("radio", { name: "90 dias" }));
    await user.click(within(dialog).getByRole("button", { name: "Reativar" }));
    await waitFor(() => expect(mocks.adminPostPlain).toHaveBeenCalledWith("/admin/security/watchlist", { email: "antigo@marca.com", reason: "Caso encerrado", days: 90 }));
  });
});

describe("Segurança: alerta de comportamento e aviso por e-mail", () => {
  const behavior = (signal: string, count: number, extra: Partial<SecurityAlert> = {}): SecurityAlert =>
    ({
      id: 70,
      kind: "watched_behavior",
      severity: signal === "withdrawal" ? "high" : "medium",
      title: "Conta vigiada fez algo",
      details: {
        signal,
        count,
        window_minutes: 60,
        top_routes: [
          { route: "/app/campaigns/1/join", hits: 9 },
          { route: "/app/campaigns/2/join", hits: 4 },
          { route: "/a", hits: 3 },
          { route: "/b", hits: 2 },
          { route: "/c", hits: 2 },
          { route: "/d-cortada", hits: 1 },
        ],
      },
      created_at: "2026-11-10T01:30:00Z",
      seen_at: null,
      note: null,
      user: { id: 42, name: "Bia Santos", email: "bia@marca.com" },
      ...extra,
    }) as SecurityAlert;

  it.each([
    ["many_joins", 12, "Muitas inscrições · 12 na última hora"],
    ["social_churn", 3, "Mexeu nas redes sociais · 3 vezes na última hora"],
    ["multi_ip", 4, "Acessou de vários IPs · 4 IPs diferentes na última hora"],
    ["withdrawal", 1, "Pediu saque"],
  ])("sinal %s mostra o resumo em português", async (signal, count, text) => {
    serve({ alerts: [behavior(signal, count)] });
    const { user } = await renderPage();
    const detail = await openFirstAlert(user);
    // o resumo fica sob o título; a linha "O que fez" do detalhe pode repetir o rótulo
    expect(detail.getByText(text, { selector: ".adm-td-what" })).toBeInTheDocument();
  });

  it("lista as rotas mais chamadas com a quantidade, no máximo 5 linhas, como texto", async () => {
    serve({ alerts: [behavior("many_joins", 12)] });
    const { user } = await renderPage();
    await openFirstAlert(user);
    const routes = await screen.findByRole("list", { name: "Rotas mais chamadas" });
    const rows = within(routes).getAllByRole("listitem");
    expect(rows).toHaveLength(5);
    expect(rows[0]).toHaveTextContent("/app/campaigns/1/join9×");
    expect(within(routes).queryByText("/d-cortada")).not.toBeInTheDocument();
  });

  it("saque tem severidade alta; sinal desconhecido mostra só o título", async () => {
    serve({ alerts: [behavior("withdrawal", 1), behavior("sinal_novo", 5, { id: 71, title: "Algo que o painel ainda não conhece" })] });
    const { user } = await renderPage();
    await findAlertTable();
    const rowOf = (title: string) => alertRows().find((row: HTMLElement) => within(row).queryByText(title)) as HTMLElement;
    expect(within(rowOf("Conta vigiada fez algo")).getByText("Alta")).toBeInTheDocument();
    expect(within(rowOf("Algo que o painel ainda não conhece")).getByText("Média")).toBeInTheDocument();
    expect((await openAlert(user, "Conta vigiada fez algo")).getByRole("img", { name: "Gravidade Alta, Comportamento vigiado" })).toBeInTheDocument();
    const unknown = await openAlert(user, "Algo que o painel ainda não conhece");
    expect(unknown.queryByRole("list", { name: "Rotas mais chamadas" })).not.toBeInTheDocument();
    expect(unknown.queryByText("Detalhes técnicos")).not.toBeInTheDocument();
    expect(unknown.getByRole("img", { name: "Gravidade Média, Comportamento vigiado" })).toBeInTheDocument();
  });

  it("o atalho para a atividade aparece quando o alerta traz watchlist_id", async () => {
    serve({ alerts: [behavior("many_joins", 12, { watchlist_id: 2 })] });
    const { user } = await renderPage();
    const detail = await openFirstAlert(user);
    await user.click(detail.getByRole("button", { name: "Ver atividade" }));
    await waitFor(() => expect(mocks.adminGetEnvelope).toHaveBeenCalledWith("/admin/security/watchlist/2/activity", { limit: 100, offset: 0 }, expect.anything()));
  });

  it("a página avisa que alertas de severidade alta também saem por e-mail", async () => {
    await renderPage();
    expect(screen.getByText("Alertas de severidade alta também são enviados por e-mail à equipe.")).toBeInTheDocument();
  });
});

/** O jsdom não tem PointerEvent: um MouseEvent com o nome do evento de ponteiro leva o clientX até o React. */
const pointer = (el: Element, type: "pointerdown" | "pointermove" | "pointerup", clientX: number) =>
  fireEvent(el, new MouseEvent(type, { bubbles: true, cancelable: true, clientX }));

describe("Segurança: Operação Escudo", () => {
  const inHours = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();
  const ON = { configured: true, active: true, id: 3, activated_at: new Date().toISOString(), expires_at: inHours(5), reason: "Onda de cadastros falsos", activated_by: { user_id: 1, name: "Marina" } };

  /** O botão é "arrastar para confirmar": no teste, a forma de teclado (Enter) faz o mesmo gesto. */
  async function slide(user: ReturnType<typeof userEvent.setup>, name: string) {
    const thumb = await screen.findByRole("button", { name });
    thumb.focus();
    await user.keyboard("{Enter}");
  }

  async function shieldCard() {
    const ctx = await renderPage("/admin/security?tab=shield");
    // As ações (Ativar/Encerrar) ficam na ilha e os dados no cartão: o escopo é a página inteira.
    return { ...ctx, card: within(document.body) };
  }

  it("sem `configured`: cartão desabilitado com 'Configuração pendente no servidor'", async () => {
    serve({ shield: { ...SHIELD_OFF, configured: false } });
    const { card } = await shieldCard();
    expect((await card.findAllByText("Configuração pendente no servidor.")).length).toBeGreaterThan(0);
    expect(card.queryByRole("button", { name: "Ativar Operação Escudo" })).not.toBeInTheDocument();
  });

  it("desligado: janela com motivo, duração (24 h marcada), lista do que muda e código; envia reason, hours e code", async () => {
    mocks.adminPostPlain.mockResolvedValue({ ...ON });
    const { user } = await shieldCard();
    await slide(user, "Ativar Operação Escudo");
    const dialog = within(await screen.findByRole("dialog"));
    const hoursSelect = dialog.getByLabelText("Duração");
    expect(hoursSelect).toHaveValue("24");
    expect(within(hoursSelect).getAllByRole("option").map((option) => option.textContent)).toEqual(["6 horas", "12 horas", "24 horas", "48 horas", "72 horas"]);
    // as regras ficam recolhidas num <details> da janela e o contador do motivo só aparece depois de digitar; sem erro antes de enviar
    const rules = dialog.getByText(/Vale por 24 horas · 7 regras de segurança/).closest("details") as HTMLDetailsElement;
    expect(rules.open).toBe(false);
    expect(dialog.queryByText(/^0\/\d+$/)).not.toBeInTheDocument();
    expect(dialog.queryByRole("alert")).not.toBeInTheDocument();
    // sem motivo e código, não envia
    await user.click(dialog.getByRole("button", { name: "Ativar Escudo" }));
    expect(mocks.adminPostPlain).not.toHaveBeenCalled();
    await user.type(dialog.getByLabelText("Motivo"), "Onda de cadastros falsos");
    await user.selectOptions(dialog.getByLabelText("Duração"), "48 horas");
    await user.type(dialog.getByLabelText("Código do Authenticator"), "12a34b56");
    await user.click(dialog.getByRole("button", { name: "Ativar Escudo" }));
    await waitFor(() => expect(mocks.adminPostPlain).toHaveBeenCalledWith("/admin/security/shield/activate", { reason: "Onda de cadastros falsos", hours: 48, code: "123456" }));
    expect(mocks.toastSuccess).toHaveBeenCalled();
  });

  it("código errado: mostra a mensagem em português, mantém a janela aberta e limpa o campo", async () => {
    mocks.adminPostPlain.mockRejectedValueOnce(toAdminApiError(403, { message: "x", error: "SHIELD_CODE_INVALID" }));
    const { user } = await shieldCard();
    await slide(user, "Ativar Operação Escudo");
    const dialog = within(await screen.findByRole("dialog"));
    await user.type(dialog.getByLabelText("Motivo"), "Teste de motivo");
    await user.type(dialog.getByLabelText("Código do Authenticator"), "000000");
    await user.click(dialog.getByRole("button", { name: "Ativar Escudo" }));
    expect(await dialog.findByText(/Código inválido ou já usado/)).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(dialog.getByLabelText("Código do Authenticator")).toHaveValue("");
  });

  it("5 erros travam: mostra 'Aguarde 15 minutos' e desabilita o envio", async () => {
    mocks.adminPostPlain.mockRejectedValueOnce(toAdminApiError(403, { message: "x", error: "SHIELD_CODE_LOCKED" }));
    const { user } = await shieldCard();
    await slide(user, "Ativar Operação Escudo");
    const dialog = within(await screen.findByRole("dialog"));
    await user.type(dialog.getByLabelText("Motivo"), "Teste de motivo");
    await user.type(dialog.getByLabelText("Código do Authenticator"), "000000");
    await user.click(dialog.getByRole("button", { name: "Ativar Escudo" }));
    expect(await dialog.findByText("Muitas tentativas. Aguarde 15 minutos.")).toBeInTheDocument();
    expect(dialog.getByRole("button", { name: "Ativar Escudo" })).toBeDisabled();
  });

  it("ligado: mostra motivo, quem ativou e 'Encerrar' (pede o código)", async () => {
    serve({ shield: ON });
    mocks.adminPostPlain.mockResolvedValue({ ...ON, active: false });
    const { user, card } = await shieldCard();
    expect(await card.findByText("Onda de cadastros falsos")).toBeInTheDocument();
    expect(card.getByText("Marina")).toBeInTheDocument();
    expect(card.queryByRole("button", { name: "Ativar Operação Escudo" })).not.toBeInTheDocument();
    await slide(user, "Encerrar Escudo");
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByRole("button", { name: "Encerrar Escudo" })).toBeDisabled();
    await user.type(dialog.getByLabelText("Código do Authenticator"), "654321");
    await user.click(dialog.getByRole("button", { name: "Encerrar Escudo" }));
    await waitFor(() => expect(mocks.adminPostPlain).toHaveBeenCalledWith("/admin/security/shield/deactivate", { code: "654321" }));
  });

  const HELD = {
    accounts: 3,
    withdrawals: 2,
    withdrawals_list: [
      { withdrawal_id: 11, user_id: 7, amount_cents: 15000, status: "pending", held_at: new Date(Date.now() - 3_600_000).toISOString() },
      { withdrawal_id: 12, user_id: 8, amount_cents: 2550, status: "pending", held_at: new Date(Date.now() - 7_200_000).toISOString() },
    ],
  };

  it("'Retido pelo Escudo' não existe sem retenções e aparece com elas, mesmo com o Escudo desligado", async () => {
    await renderPage("/admin/security?tab=shield");
    await screen.findByRole("button", { name: "Ativar Operação Escudo" });
    expect(screen.queryByText("Retido pelo Escudo")).not.toBeInTheDocument();
    cleanup();
    serve({ held: HELD });
    await renderPage("/admin/security?tab=shield");
    expect(await screen.findByText("Retido pelo Escudo")).toBeInTheDocument();
    expect(screen.getByText("contas em análise")).toBeInTheDocument();
    expect(screen.getByText("saques em espera")).toBeInTheDocument();
    expect(screen.getByText("#11")).toBeInTheDocument();
    expect(screen.getByText(/R\$\s?150,00/)).toBeInTheDocument();
  });

  it("'Liberar tudo' avisa do PIX, pede o código e mostra X contas e Y saques liberados", async () => {
    serve({ held: HELD });
    mocks.adminPostPlain.mockResolvedValue({ accounts_released: 3, withdrawals_released: 2 });
    await renderPage("/admin/security?tab=shield");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Liberar tudo" }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText("Liberar um saque dispara o PIX na hora. Não dá para desfazer.")).toBeInTheDocument();
    expect(dialog.getByRole("button", { name: "Liberar tudo" })).toBeDisabled();
    await user.type(dialog.getByLabelText("Código do Authenticator"), "123456");
    await user.click(dialog.getByRole("button", { name: "Liberar tudo" }));
    await waitFor(() => expect(mocks.adminPostPlain).toHaveBeenCalledWith("/admin/security/shield/release", { what: "all", code: "123456" }));
    expect(mocks.toastSuccess).toHaveBeenCalledWith("3 contas e 2 saques liberados.", expect.anything());
  });

  it("liberar só os saques marcados manda withdrawal_ids; contas não levam aviso de PIX", async () => {
    serve({ held: HELD });
    mocks.adminPostPlain.mockResolvedValue({ accounts_released: 0, withdrawals_released: 1 });
    await renderPage("/admin/security?tab=shield");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("checkbox", { name: "Marcar o saque 12" }));
    await user.click(screen.getByRole("button", { name: "Liberar 1 saque marcado" }));
    const dialog = within(await screen.findByRole("dialog"));
    await user.type(dialog.getByLabelText("Código do Authenticator"), "123456");
    await user.click(dialog.getByRole("button", { name: "Liberar saques" }));
    await waitFor(() => expect(mocks.adminPostPlain).toHaveBeenCalledWith("/admin/security/shield/release", { what: "withdrawals", withdrawal_ids: [12], code: "123456" }));
    cleanup();
    await renderPage("/admin/security?tab=shield");
    await userEvent.setup().click(await screen.findByRole("button", { name: "Liberar contas" }));
    const accountsDialog = within(await screen.findByRole("dialog"));
    expect(accountsDialog.queryByText(/dispara o PIX/)).not.toBeInTheDocument();
  });

  it("os alertas do Escudo mostram o título e o que mudou", async () => {
    const shieldAlert = (kind: string, severity: "high" | "medium", title: string, details?: object): SecurityAlert =>
      ({ id: Math.floor(Math.random() * 1e6), kind, severity, title, details, created_at: "2026-11-10T01:30:00Z", seen_at: null, note: null, user: null }) as unknown as SecurityAlert;
    serve({
      alerts: [
        shieldAlert("shield_activated", "high", "Operação Escudo ativada"),
        shieldAlert("shield_ended", "high", "Operação Escudo encerrada", { end_kind: "expired" }),
        shieldAlert("shield_released", "medium", "Retenções liberadas", { accounts: 2, withdrawals: 1 }),
      ],
    });
    const { user } = await renderPage();
    await findAlertTable();
    expect(alertRows().map((row: HTMLElement) => within(row).getByText(/^(Alta|Média|Baixa)$/).textContent)).toEqual(["Alta", "Alta", "Média"]);
    // o que mudou aparece no detalhe de cada alerta, na gaveta
    // (a frase "Segurança reforçada ligada"/"Terminou no prazo" é só `head.secondary`, que a gaveta não mostra mais: ver relatório)
    expect(await openAlert(user, "Operação Escudo ativada")).toBeTruthy();
    expect(drawer().getByRole("heading", { level: 2, name: "Operação Escudo ativada" })).toBeInTheDocument();
    await openAlert(user, "Operação Escudo encerrada");
    expect(drawer().getByRole("heading", { level: 2, name: "Operação Escudo encerrada" })).toBeInTheDocument();
    expect((await openAlert(user, "Retenções liberadas")).getByText("2 contas liberadas e 1 saque liberado")).toBeInTheDocument();
  });

  it("o Escudo é uma aba própria; ligado, aparece o chip nas outras abas e o selo 'ligado' na aba", async () => {
    serve({ shield: ON });
    const { user } = await renderPage();
    const tabs = within(screen.getByRole("group", { name: "Seções de Segurança" }));
    expect(tabs.getAllByRole("button").map((b) => b.textContent?.replace(/ligado|\d+/, "").trim())).toEqual(["Alertas", "Vigiados", "Escudo"]);
    expect(await tabs.findByText("ligado")).toBeInTheDocument();
    expect(screen.queryByRole("progressbar", { name: /Tempo do Escudo/ })).not.toBeInTheDocument();
    await user.click(tabs.getByRole("button", { name: /Escudo/ }));
    expect(await screen.findByRole("progressbar", { name: /Tempo do Escudo/ })).toBeInTheDocument();
  });

  it("abaixo da ilha, o que muda é uma lista simples com o nome da regra e a frase inteira, visível", async () => {
    await renderPage("/admin/security?tab=shield");
    const changes = await screen.findByRole("list", { name: "O que muda com a Operação Escudo" });
    const items = within(changes).getAllByRole("listitem");
    expect(items).toHaveLength(7);
    expect(within(changes).getByText("Código a cada alteração")).toBeInTheDocument();
    expect(within(changes).getByText("Saques em espera")).toBeInTheDocument();
    // a frase inteira é texto visível (sem dica no title)
    const row = within(changes).getByText("Código a cada alteração").closest("li") as HTMLElement;
    expect(within(row).getByText("Toda alteração no Admin pede o código do Authenticator.")).toBeInTheDocument();
    expect(row).not.toHaveAttribute("title");
    expect(screen.getByRole("heading", { name: "O que muda ao ativar" })).toBeInTheDocument();
    expect(document.querySelector(".adm-shield-tiles")).toBeNull();
  });

  it("com o Escudo ligado: 'Em andamento' primeiro e 'Regras em vigor' com a lista recolhida", async () => {
    serve({ shield: ON });
    await renderPage("/admin/security?tab=shield");
    expect(await screen.findByRole("heading", { name: "Em andamento" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "O que está valendo" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Regras em vigor" })).toBeInTheDocument();
    expect(screen.getByText("7 regras valem até o Escudo terminar.")).toBeInTheDocument();
    const rules = screen.getByText("Ver as regras").closest("details") as HTMLDetailsElement;
    expect(rules.open).toBe(false);
    expect(within(rules).getByRole("list", { name: "O que muda com a Operação Escudo", hidden: true })).toBeInTheDocument();
  });

  it("o botão de ativar fica na ilha, ao lado da personagem", async () => {
    const { user } = await renderPage("/admin/security?tab=shield");
    const island = within(screen.getByRole("region", { name: "Segurança" }));
    const button = await island.findByRole("button", { name: "Ativar Operação Escudo" });
    // o botão divide o canto direito com a sentinela
    expect(button.closest(".adm-sec-shield-cta")?.querySelector(".adm-sentinel")).not.toBeNull();
    // só clicar não ativa nada: é preciso arrastar (ou usar o teclado)
    await user.click(button);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    button.focus();
    await user.keyboard("{Enter}");
    expect(await screen.findByRole("dialog", { name: "Ativar Operação Escudo" })).toBeInTheDocument();
  });

  it("arrastar o círculo até o fim abre a janela; soltar antes do fim volta ao início", async () => {
    Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 268 });
    try {
      await renderPage("/admin/security?tab=shield");
      const thumb = await screen.findByRole("button", { name: "Ativar Operação Escudo" });
      // solta no meio do trilho: nada acontece e o círculo volta
      pointer(thumb, "pointerdown", 0);
      pointer(thumb, "pointermove", 80);
      pointer(thumb, "pointerup", 80);
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(thumb.style.transform).toBe("translateX(0px)");
      // leva até o fim: abre a janela do Escudo
      pointer(thumb, "pointerdown", 0);
      pointer(thumb, "pointermove", 300);
      pointer(thumb, "pointerup", 300);
      expect(await screen.findByRole("dialog", { name: "Ativar Operação Escudo" })).toBeInTheDocument();
    } finally {
      delete (HTMLElement.prototype as { clientWidth?: unknown }).clientWidth;
    }
  });

  it("com o Escudo ligado, o título da ilha é o do Escudo em qualquer aba (no lugar de 'Tudo tranquilo')", async () => {
    serve({ shield: ON });
    const { user } = await renderPage("/admin/security?tab=alerts");
    const island = within(screen.getByRole("region", { name: "Segurança" }));
    expect(await island.findByText("Operação Escudo")).toBeInTheDocument();
    expect(island.queryByText("Tudo tranquilo")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Vigiados" }));
    expect(await island.findByText("Operação Escudo")).toBeInTheDocument();
    expect(island.queryByText("Tudo tranquilo")).not.toBeInTheDocument();
  });

  it("desligado, volta a 'Tudo tranquilo' nas abas de alertas e vigiados", async () => {
    serve({ alerts: [] });
    await renderPage();
    expect(await screen.findByText("Tudo tranquilo")).toBeInTheDocument();
  });
});

describe("Segurança: incidente (Sentinela central)", () => {
  const incident = (extra: Record<string, unknown> = {}): SecurityAlert =>
    ({
      id: 90,
      kind: "attack_ip_denied",
      severity: "high",
      title: "IP com muitas tentativas negadas",
      details: { ip: "203.0.113.7", count: 40, window_minutes: 10, last_status: 401, last_path: "/api/backoffice/auth/login" },
      created_at: "2026-11-10T01:30:00Z",
      seen_at: null,
      note: null,
      user: null,
      status: "new",
      occurrences: 12,
      first_at: "2026-11-10T01:00:00Z",
      last_at: "2026-11-10T17:32:00Z",
      explanation: { what: "Um IP errou o login várias vezes.", assessment: "Parece força bruta.", action: "Confira se o IP continua batendo." },
      who: { type: "ip", ip: "203.0.113.7", user: null, other_incidents_30d: 2 },
      how: { top_routes: [{ route: "401 /api/backoffice/auth/login", count: 38 }], by_status: { "401": 38, "429": 2 }, outcome: "blocked" },
      links: [{ label: "Ver sessões", kind: "sessions", user_id: 42 }],
      ...extra,
    }) as unknown as SecurityAlert;

  it("a tabela é só título, quem e gravidade; a gaveta traz O que fazer, Barrado e o técnico recolhido (IP, rotas, status)", async () => {
    serve({ alerts: [incident()] });
    const { user } = await renderPage();
    await findAlertTable();
    const table = alertTable();
    // tabela: título, quem, gravidade e situação; nada de "O que fazer" nem técnico
    expect(table.getByRole("button", { name: /^IP com muitas tentativas negadas/ })).toBeInTheDocument();
    expect(table.getByText("Alta")).toBeInTheDocument();
    expect(table.getByText("Novo")).toBeInTheDocument();
    expect(table.queryByText("O que fazer")).not.toBeInTheDocument();
    expect(table.queryByRole("list", { name: "Rotas mais chamadas" })).not.toBeInTheDocument();
    // gaveta
    const detail = await openFirstAlert(user);
    expect(detail.getByText("Um IP errou o login várias vezes.")).toBeInTheDocument();
    expect(detail.getByRole("img", { name: "Gravidade Alta, IP suspeito" })).toBeInTheDocument();
    expect(detail.getByRole("heading", { level: 3, name: "O que fazer" })).toBeInTheDocument();
    expect(detail.getByText("Parece força bruta.")).toBeInTheDocument();
    expect(detail.getByText("Confira se o IP continua batendo.")).toBeInTheDocument();
    expect(detail.getByText("Barrado")).toBeInTheDocument();
    expect(detail.getByText(/repetiu 12 vezes, última às/)).toBeInTheDocument();
    // o técnico fica num <details> recolhido
    const more = detail.getByText("Detalhes técnicos").closest("details") as HTMLDetailsElement;
    expect(more.open).toBe(false);
    expect(detail.getByText(/2 outros incidentes/)).toBeInTheDocument();
    const routes = detail.getByRole("list", { name: "Rotas mais chamadas" });
    expect(within(routes).getByText("38×")).toBeInTheDocument();
    expect(detail.getByLabelText("Por status")).toHaveTextContent("401 · 38× · 429 · 2×");
    expect(detail.getByRole("heading", { level: 3, name: "Ir para" })).toBeInTheDocument();
    expect(detail.getByRole("button", { name: "Ver sessões" })).toBeInTheDocument();
    expect(drawer().getByRole("button", { name: "Resolver" })).toBeInTheDocument();
    expect(drawer().getByRole("button", { name: "Mudar status" })).toBeInTheDocument();
  });

  it("clicar em outro alerta troca a gaveta: só o alerta aberto aparece", async () => {
    serve({
      alerts: [
        incident({ id: 91 }),
        incident({ id: 92, title: "Outro incidente", explanation: { what: "Outra coisa aconteceu.", assessment: "Avaliação do outro.", action: "Ação do outro." } }),
      ],
    });
    const { user } = await renderPage();
    await findAlertTable();
    // nada abre sozinho: só a tabela
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    const first = await openAlert(user, "IP com muitas tentativas negadas");
    expect(drawer().getByRole("heading", { level: 2, name: "IP com muitas tentativas negadas" })).toBeInTheDocument();
    expect(first.getByText("Um IP errou o login várias vezes.")).toBeInTheDocument();
    const detail = await openAlert(user, "Outro incidente");
    expect(drawer().getByRole("heading", { level: 2, name: "Outro incidente" })).toBeInTheDocument();
    expect(detail.getByText("Outra coisa aconteceu.")).toBeInTheDocument();
    expect(detail.queryByText("Um IP errou o login várias vezes.")).not.toBeInTheDocument();
    expect(screen.queryByRole("article", { name: "Alerta: IP com muitas tentativas negadas" })).not.toBeInTheDocument();
  });

  it("incidente já tratado (resolvido) não oferece Resolver nem O que fazer, mas deixa Mudar status", async () => {
    serve({ alerts: [incident({ status: "resolved" })] });
    const { user } = await renderPage();
    const detail = await openFirstAlert(user);
    expect(drawer().queryByRole("button", { name: "Resolver" })).not.toBeInTheDocument();
    expect(detail.queryByRole("heading", { name: "O que fazer" })).not.toBeInTheDocument();
    expect(drawer().getByRole("button", { name: "Mudar status" })).toBeInTheDocument();
    expect(within(alertRows()[0]).getByText("Resolvido")).toBeInTheDocument();
  });

  it("outcome 'passed' aparece em destaque: CONSEGUIU ENTRAR", async () => {
    serve({ alerts: [incident({ how: { outcome: "passed" } })] });
    const { user } = await renderPage();
    expect(await (await openFirstAlert(user)).findByText("CONSEGUIU ENTRAR")).toBeInTheDocument();
  });

  it("alerta antigo, sem os campos novos, não mostra bloco nem botão de status; Situação diz Novo/Visto", async () => {
    serve({ alerts: [ALERT] });
    const { user } = await renderPage();
    await findAlertTable();
    expect(within(alertRows()[0]).getByText("Novo")).toBeInTheDocument();
    const detail = await openFirstAlert(user);
    expect(drawer().getByRole("heading", { level: 2, name: ALERT.title })).toBeInTheDocument();
    expect(detail.queryByText("O que é")).not.toBeInTheDocument();
    expect(detail.queryByText("Como (onde bateu)")).not.toBeInTheDocument();
    expect(detail.queryByRole("heading", { name: "O que fazer" })).not.toBeInTheDocument();
    expect(detail.queryByRole("heading", { name: "Quem" })).not.toBeInTheDocument();
    expect(detail.queryByRole("heading", { name: "Como" })).not.toBeInTheDocument();
    expect(drawer().queryByRole("button", { name: "Mudar status" })).not.toBeInTheDocument();
    expect(drawer().queryByRole("button", { name: "Resolver" })).not.toBeInTheDocument();
  });

  it("'Mudar status' manda o PATCH com status e anotação", async () => {
    serve({ alerts: [incident()] });
    mocks.adminPatchPlain.mockResolvedValue({ id: 90 });
    const { user } = await renderPage();
    await openFirstAlert(user);
    await user.click(drawer().getByRole("button", { name: "Mudar status" }));
    const dialog = await screen.findByRole("dialog", { name: "Mudar status" });
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Novo status" }), "false_positive");
    await user.type(within(dialog).getByRole("textbox"), "Era o QA");
    await user.click(within(dialog).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(mocks.adminPatchPlain).toHaveBeenCalledWith("/admin/security/alerts/90/status", { status: "false_positive", note: "Era o QA" }));
  });

  it("a faixa 'Precisa de ação agora' e o botão 'Ver agora' saíram, mesmo com needs_action", async () => {
    serve({ alerts: [incident()], summary: { needs_action: 3 } });
    await renderPage();
    await findAlertTable();
    expect(screen.queryByText(/Precisa de ação agora/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ver agora" })).not.toBeInTheDocument();
  });

  it("o filtro Mostrar tem Abertos e Fechados e pede o status à API", async () => {
    serve({ alerts: [incident()] });
    const { user } = await renderPage();
    await findAlertTable();
    await chooseFilter(user, "Mostrar", "open");
    await waitFor(() => expect(mocks.adminGetEnvelope).toHaveBeenCalledWith("/admin/security/alerts", expect.objectContaining({ status: "open" }), expect.anything()));
  });

  it("'Resolver' abre o diálogo já com Resolvido escolhido e manda o PATCH", async () => {
    serve({ alerts: [incident({ severity: "medium" })] });
    mocks.adminPatchPlain.mockReset();
    mocks.adminPatchPlain.mockResolvedValue({ id: 90 });
    const { user } = await renderPage();
    await openFirstAlert(user);
    await user.click(drawer().getByRole("button", { name: "Resolver" }));
    const dialog = await screen.findByRole("dialog", { name: "Mudar status" });
    expect(within(dialog).getByRole("combobox", { name: "Novo status" })).toHaveValue("resolved");
    await user.click(within(dialog).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(mocks.adminPatchPlain).toHaveBeenCalledWith("/admin/security/alerts/90/status", { status: "resolved" }));
  });

  it("o filtro de gravidade pede a gravidade à API", async () => {
    serve({ alerts: [incident()] });
    const { user } = await renderPage();
    await findAlertTable();
    await user.click(screen.getByRole("button", { name: /^Filtros/ }));
    await user.selectOptions(screen.getByRole("combobox", { name: "Gravidade" }), "high");
    await waitFor(() => expect(mocks.adminGetEnvelope).toHaveBeenCalledWith("/admin/security/alerts", expect.objectContaining({ severity: "high" }), expect.anything()));
  });

  it("seleção em massa: marca dois incidentes, muda o status de todos e o resolvido não é selecionável", async () => {
    serve({
      alerts: [incident({ id: 91 }), incident({ id: 92, title: "Outro incidente" }), incident({ id: 93, title: "Já tratado", status: "resolved" })],
    });
    mocks.adminPatchPlain.mockReset();
    mocks.adminPatchPlain.mockResolvedValue({ id: 1 });
    const { user } = await renderPage();
    await user.click(await screen.findByRole("button", { name: "Selecionar" }));
    await user.click(await screen.findByRole("checkbox", { name: "Selecionar IP com muitas tentativas negadas" }));
    await user.click(screen.getByRole("checkbox", { name: "Selecionar Outro incidente" }));
    expect(screen.queryByRole("checkbox", { name: "Selecionar Já tratado" })).not.toBeInTheDocument();
    const bar = screen.getByRole("region", { name: "Seleção de incidentes" });
    expect(within(bar).getByText("2 selecionados")).toBeInTheDocument();
    await user.click(within(bar).getByRole("button", { name: "Mudar status" }));
    const dialog = await screen.findByRole("dialog", { name: "Mudar status dos selecionados" });
    await user.click(within(dialog).getByRole("button", { name: "Aplicar a todos" }));
    await waitFor(() => expect(mocks.adminPatchPlain).toHaveBeenCalledTimes(2));
    expect(mocks.adminPatchPlain).toHaveBeenCalledWith("/admin/security/alerts/91/status", { status: "resolved" });
    expect(mocks.adminPatchPlain).toHaveBeenCalledWith("/admin/security/alerts/92/status", { status: "resolved" });
  });

  it("em massa, se um falha, o erro aparece e só ele continua selecionado", async () => {
    serve({ alerts: [incident({ id: 91 }), incident({ id: 92, title: "Outro incidente" })] });
    mocks.adminPatchPlain.mockImplementation(async (path: string) => {
      if (path.includes("/92/")) throw toAdminApiError(500, { message: "x" });
      return { id: 91 };
    });
    const { user } = await renderPage();
    await user.click(await screen.findByRole("button", { name: "Selecionar" }));
    await user.click(await screen.findByRole("checkbox", { name: "Selecionar IP com muitas tentativas negadas" }));
    await user.click(screen.getByRole("checkbox", { name: "Selecionar Outro incidente" }));
    await user.click(within(screen.getByRole("region", { name: "Seleção de incidentes" })).getByRole("button", { name: "Mudar status" }));
    const dialog = await screen.findByRole("dialog", { name: "Mudar status dos selecionados" });
    await user.click(within(dialog).getByRole("button", { name: "Aplicar a todos" }));
    expect(await within(dialog).findByText(/1 incidente não foi atualizado/)).toBeInTheDocument();
  });

  it("link 'Vigiar este IP' do alerta abre o formulário já com o IP e manda o POST watch-ips", async () => {
    serve({ alerts: [incident({ links: [{ label: "Vigiar este IP", kind: "watch_ip", user_id: null, ip: "203.0.113.7" }] })] });
    mocks.adminPostPlain.mockReset();
    mocks.adminPostPlain.mockResolvedValue({ id: 5, reactivated: false, expires_at: null });
    const { user } = await renderPage();
    const detail = await openFirstAlert(user);
    // "Vigiar este IP" vem do alerta (who.ip) e do link da API: o painel não junta os dois (ver relatório)
    await user.click(detail.getAllByRole("button", { name: "Vigiar este IP" })[0]);
    await waitFor(() => expect(screen.queryByRole("article")).toBeNull());
    const dialog = await screen.findByRole("dialog", { name: "Vigiar" });
    expect(within(dialog).getByRole("textbox", { name: "E-mail ou IP" })).toHaveValue("203.0.113.7");
    await user.type(within(dialog).getByRole("textbox", { name: "Motivo" }), "Tentando entrar sem parar");
    await user.click(within(dialog).getByRole("button", { name: "Vigiar" }));
    await waitFor(() =>
      expect(mocks.adminPostPlain).toHaveBeenCalledWith("/admin/security/watch-ips", { ip: "203.0.113.7", reason: "Tentando entrar sem parar", days: 7 }),
    );
  });
});

describe("Segurança: IPs vigiados", () => {
  const IP = { id: 7, ip: "203.0.113.7", reason: "Varredura de login", active: true, created_at: "2026-11-10T01:30:00Z", deactivated_at: null, expires_at: null, last_activity_at: "2026-11-10T02:00:00Z" };
  /** Os IPs vigiados aparecem na mesma lista de "Vigiados" (sem sub-abas), junto com os e-mails. */
  const IPS_URL = "/admin/security?tab=watchlist";

  it("Vigiados não tem sub-abas E-mails/IPs: e-mails e IPs aparecem juntos numa lista só, com o tipo no subtítulo", async () => {
    serve({ ips: [IP] });
    await renderPage("/admin/security?tab=watchlist");
    const list = within(await screen.findByRole("table", { name: "Vigiados" }));
    expect(screen.queryByRole("tablist", { name: "Tipo de vigilância" })).not.toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "E-mails" })).not.toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "IPs" })).not.toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "E-mails vigiados" })).not.toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "IPs vigiados" })).not.toBeInTheDocument();
    expect(within(screen.getByRole("group", { name: "Seções de Segurança" })).queryByRole("button", { name: /IPs vigiados/ })).not.toBeInTheDocument();
    // o IP (mais recente: 10/11) vem antes dos e-mails ativos (01/11 e 02/11), na mesma lista
    const rows = bodyRows(list);
    expect(rows).toHaveLength(3);
    expect(within(rows[0]).getByText("203.0.113.7")).toBeInTheDocument();
    expect(within(rows[0]).getByText("IP")).toBeInTheDocument();
    expect(within(rows[1]).getByText("sem-conta@marca.com")).toBeInTheDocument();
    expect(within(rows[1]).getByText(/^E-mail/)).toBeInTheDocument();
    expect(within(rows[2]).getByText("novo@marca.com")).toBeInTheDocument();
    expect(within(rows[2]).getByText(/^E-mail/)).toBeInTheDocument();
  });

  it("a busca também filtra IPs", async () => {
    serve({ ips: [IP] });
    const { user } = await renderPage("/admin/security?tab=watchlist");
    await screen.findByRole("table", { name: "Vigiados" });
    await user.type(screen.getByPlaceholderText("Buscar por e-mail, IP, nome ou motivo"), "203.0.113");
    await waitFor(() => expect(bodyRows(watchTable())).toHaveLength(1));
    expect(watchTable().getByText("203.0.113.7")).toBeInTheDocument();
  });

  it("lista os IPs com motivo, prazo e última atividade; o inativo fica fora do filtro padrão", async () => {
    serve({ ips: [IP, { ...IP, id: 8, ip: "2001:db8::1", reason: "Outro", active: false, deactivated_at: "2026-11-11T00:00:00Z" }] });
    const { user } = await renderPage(IPS_URL);
    const list = within(await screen.findByRole("table", { name: "Vigiados" }));
    expect(list.getByText("203.0.113.7")).toBeInTheDocument();
    expect(within(bodyRows(list)[0]).getByTitle("09/11/2026 23:00")).toBeInTheDocument();
    // clicar no IP abre o detalhe: motivo, prazo e última atividade
    const detail = await openWatch(user, "203.0.113.7");
    expect(detail.getByText("Varredura de login")).toBeInTheDocument();
    expect(detail.getByText("Sem prazo")).toBeInTheDocument();
    expect(detail.getByText("Última atividade").nextElementSibling?.querySelector("time")).toHaveAttribute("dateTime", "2026-11-10T02:00:00Z");
    expect(screen.queryByText("2001:db8::1")).not.toBeInTheDocument(); // inativo fica fora do filtro padrão
  });

  it("sem nenhum vigiado (nem e-mail nem IP): estado vazio 'Nenhum vigiado'", async () => {
    serve({ ips: [], watches: [] });
    await renderPage(IPS_URL);
    expect(await screen.findByText("Nenhum vigiado")).toBeInTheDocument();
  });

  it("se a rota watch-ips falhar, os e-mails continuam aparecendo", async () => {
    serve({ ips: [IP] });
    const base = mocks.adminGet.getMockImplementation()!;
    mocks.adminGet.mockImplementation(async (path: string) => {
      if (path === "/admin/security/watch-ips") throw toAdminApiError(404, { message: "x" });
      return base(path);
    });
    await renderPage(IPS_URL);
    const list = within(await screen.findByRole("table", { name: "Vigiados" }));
    expect(list.getByText("novo@marca.com")).toBeInTheDocument();
    expect(list.queryByText("203.0.113.7")).not.toBeInTheDocument();
  });

  async function openVigiar() {
    serve({ ips: [] });
    mocks.adminPostPlain.mockReset();
    mocks.adminPostPlain.mockResolvedValue({ id: 1, reactivated: false, expires_at: null });
    const { user } = await renderPage(IPS_URL);
    await user.click(await screen.findByRole("button", { name: "Vigiar" }));
    const dialog = await screen.findByRole("dialog", { name: "Vigiar" });
    return { user, dialog };
  }

  it("'Vigiar' valida o valor (e-mail ou IP exato, sem faixa) e o motivo", async () => {
    const { user, dialog } = await openVigiar();
    await user.type(within(dialog).getByRole("textbox", { name: "E-mail ou IP" }), "10.0.0.0/8");
    await user.type(within(dialog).getByRole("textbox", { name: "Motivo" }), "abc");
    await user.click(within(dialog).getByRole("button", { name: "Vigiar" }));
    expect(await within(dialog).findByText("Informe um e-mail ou um IP exato (sem faixa).")).toBeInTheDocument();
    expect(within(dialog).getByText(/pelo menos 5 caracteres/)).toBeInTheDocument();
    expect(mocks.adminPostPlain).not.toHaveBeenCalled();
  });

  it("'Vigiar' normaliza ::ffff:1.2.3.4 para 1.2.3.4 e manda o IP para watch-ips", async () => {
    const { user, dialog } = await openVigiar();
    await user.type(within(dialog).getByRole("textbox", { name: "E-mail ou IP" }), "::ffff:1.2.3.4");
    await user.type(within(dialog).getByRole("textbox", { name: "Motivo" }), "Varredura de login");
    await user.click(within(dialog).getByRole("button", { name: "Vigiar" }));
    await waitFor(() => expect(mocks.adminPostPlain).toHaveBeenCalledWith("/admin/security/watch-ips", { ip: "1.2.3.4", reason: "Varredura de login", days: 7 }));
    expect(mocks.adminPostPlain).not.toHaveBeenCalledWith("/admin/security/watchlist", expect.anything());
  });

  it("'Vigiar' manda o e-mail para watchlist e o IP para watch-ips, conforme o que foi digitado", async () => {
    const first = await openVigiar();
    await first.user.type(within(first.dialog).getByRole("textbox", { name: "E-mail ou IP" }), "Fulano@Marca.com");
    await first.user.type(within(first.dialog).getByRole("textbox", { name: "Motivo" }), "Suspeita de fraude");
    await first.user.click(within(first.dialog).getByRole("button", { name: "Vigiar" }));
    await waitFor(() => expect(mocks.adminPostPlain).toHaveBeenCalledWith("/admin/security/watchlist", { email: "fulano@marca.com", reason: "Suspeita de fraude", days: 7 }));
    expect(mocks.adminPostPlain).not.toHaveBeenCalledWith("/admin/security/watch-ips", expect.anything());
    cleanup();

    const second = await openVigiar();
    await second.user.type(within(second.dialog).getByRole("textbox", { name: "E-mail ou IP" }), "198.51.100.4");
    await second.user.type(within(second.dialog).getByRole("textbox", { name: "Motivo" }), "Suspeita de fraude");
    await second.user.click(within(second.dialog).getByRole("button", { name: "Vigiar" }));
    await waitFor(() => expect(mocks.adminPostPlain).toHaveBeenCalledWith("/admin/security/watch-ips", { ip: "198.51.100.4", reason: "Suspeita de fraude", days: 7 }));
    expect(mocks.adminPostPlain).not.toHaveBeenCalledWith("/admin/security/watchlist", expect.anything());
  });

  it("'Vigiar': o erro do campo só aparece depois de digitar algo inválido e sair, ou ao tentar enviar; o selo mostra IP ou E-mail quando válido", async () => {
    const { user, dialog } = await openVigiar();
    const field = within(dialog).getByRole("textbox", { name: "E-mail ou IP" });
    const error = "Informe um e-mail ou um IP exato (sem faixa).";
    // vazio e intocado: sem erro e sem selo
    expect(within(dialog).queryByText(error)).not.toBeInTheDocument();
    expect(within(dialog).queryByText("IP")).not.toBeInTheDocument();
    // digitando algo inválido: ainda sem erro até sair do campo
    await user.type(field, "10.0.0.0/8");
    expect(within(dialog).queryByText(error)).not.toBeInTheDocument();
    await user.tab();
    expect(await within(dialog).findByText(error)).toBeInTheDocument();
    // válido: o erro some e o selo diz o tipo
    await user.clear(field);
    await user.type(field, "198.51.100.4");
    expect(within(dialog).queryByText(error)).not.toBeInTheDocument();
    expect(within(dialog).getByText("IP")).toBeInTheDocument();
    await user.clear(field);
    await user.type(field, "fulano@marca.com");
    expect(within(dialog).getByText("E-mail")).toBeInTheDocument();
    // vazio, tentar enviar mostra o erro
    await user.clear(field);
    await user.click(within(dialog).getByRole("button", { name: "Vigiar" }));
    expect(await within(dialog).findByText(error)).toBeInTheDocument();
    expect(mocks.adminPostPlain).not.toHaveBeenCalled();
  });

  it("'Vigiar': uma sugestão de motivo preenche o campo (e acrescenta ao que já foi escrito); o contador só aparece com texto", async () => {
    const { user, dialog } = await openVigiar();
    const reason = within(dialog).getByRole("textbox", { name: "Motivo" });
    const chips = within(dialog).getByRole("group", { name: "Sugestões de motivo" });
    expect(within(chips).getAllByRole("button").map((button) => button.textContent)).toEqual(["Suspeita de fraude", "Conta suspeita", "Ex-colaborador", "Acompanhamento"]);
    expect(reason).toHaveAttribute("placeholder", "Por que vigiar? Ex.: acompanhamento pós-desligamento");
    expect(within(dialog).queryByText(/^0\/500$/)).not.toBeInTheDocument();
    await user.click(within(chips).getByRole("button", { name: "Suspeita de fraude" }));
    expect(reason).toHaveValue("Suspeita de fraude");
    expect(within(dialog).getByText("18/500")).toBeInTheDocument();
    await user.click(within(chips).getByRole("button", { name: "Acompanhamento" }));
    expect(reason).toHaveValue("Suspeita de fraude. Acompanhamento");
  });

  it("'Parar de vigiar' manda o DELETE do IP", async () => {
    serve({ ips: [IP] });
    mocks.adminDelete.mockReset();
    mocks.adminDelete.mockResolvedValue({ id: 7 });
    const { user } = await renderPage(IPS_URL);
    await openWatch(user, "203.0.113.7");
    await user.click(drawer().getByRole("button", { name: "Parar de vigiar" }));
    const dialog = await screen.findByRole("dialog", { name: "Parar de vigiar" });
    expect(within(dialog).getByText("O IP deixa de gerar alertas. O histórico fica guardado.")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Parar de vigiar" }));
    await waitFor(() => expect(mocks.adminDelete).toHaveBeenCalledWith("/admin/security/watch-ips/7"));
  });

  it("atividade do IP: rota, status, conta ou 'sem login' e o contador, inline no detalhe", async () => {
    serve({
      ips: [IP],
      ipActivity: [
        { id: 1, created_at: "2026-11-10T02:00:00Z", method: "POST", path: "/api/backoffice/auth/login", status: 401, ip: "203.0.113.7", user_agent: null, hits: 9, user: null },
        { id: 2, created_at: "2026-11-10T02:01:00Z", method: "GET", path: "/api/backoffice/me", status: 200, ip: "203.0.113.7", user_agent: null, hits: 1, user: { id: 3, name: "Bia Santos", email: "bia@marca.com" } },
      ],
    });
    const { user } = await renderPage(IPS_URL);
    const detail = await openWatch(user, "203.0.113.7");
    // sem botão "Ver atividade" nem gaveta: a atividade já está no detalhe
    expect(detail.queryByRole("button", { name: "Ver atividade" })).not.toBeInTheDocument();
    expect(await detail.findByText("/api/backoffice/auth/login")).toBeInTheDocument();
    expect(detail.getByText("×9")).toBeInTheDocument();
    expect(detail.getByText("sem login")).toBeInTheDocument();
    expect(detail.getByText("Bia Santos")).toBeInTheDocument();
    // só a gaveta do vigiado está aberta (nenhuma outra gaveta de atividade)
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });
});
