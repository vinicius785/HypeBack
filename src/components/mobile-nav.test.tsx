/** Menu do celular: no layout do Admin a barra e a gaveta levam as áreas do Admin e nada de workspace. */
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const ctx = vi.hoisted(() => ({
  pathname: "/admin/dashboard",
  navigate: vi.fn(),
  selectWorkspace: vi.fn(),
  user: { name: "Vini", email: "vini@hype.com", is_platform_admin: true } as Record<string, unknown>,
  accountType: "brand" as string,
  openReports: undefined as number | undefined,
  securityAlerts: undefined as number | undefined,
  campaigns: [] as { status: string }[],
}));

vi.mock("@tanstack/react-router", () => ({
  useLocation: () => ({ pathname: ctx.pathname }),
  useNavigate: () => ctx.navigate,
}));
vi.mock("@tanstack/react-query", () => ({ useMutation: () => ({ mutate: vi.fn() }), useQueryClient: () => ({ clear: vi.fn() }) }));
vi.mock("@/contexts/auth-context", () => ({ useAuth: () => ({ user: ctx.user, setUser: vi.fn() }) }));
vi.mock("@/contexts/workspace-context", () => {
  const ws = { id: "w1", name: "Acme", role: "owner", photo: null };
  return {
    useWorkspaceContext: () => ({ workspaces: [ws], selectedWorkspace: { ...ws, account_type: ctx.accountType }, selectWorkspace: ctx.selectWorkspace }),
    useWorkspacePermissions: () => ({ campaigns_read: true, catalog_read: true, community_lives_read: true, financial_read: true }),
  };
});
vi.mock("@/hooks/admin/use-admin-security", () => ({ useSecuritySummary: () => ({ data: ctx.securityAlerts === undefined ? undefined : { unseen: ctx.securityAlerts } }) }));
vi.mock("@/hooks/admin/use-admin-community-reports", () => ({ useOpenReportsCount: () => ({ data: ctx.openReports }) }));
vi.mock("@/hooks/use-campaigns", () => ({ useCampaigns: () => ({ data: ctx.campaigns }) }));
vi.mock("@/shared/services/auth", () => ({ logout: vi.fn() }));

import { MobileNav } from "./mobile-nav";

beforeEach(() => {
  ctx.pathname = "/admin/dashboard";
  ctx.navigate.mockReset();
  ctx.selectWorkspace.mockReset();
  ctx.user = { name: "Vini", email: "vini@hype.com", is_platform_admin: true };
  ctx.accountType = "brand";
  ctx.openReports = undefined;
  ctx.securityAlerts = undefined;
  ctx.campaigns = [];
});

describe("MobileNav no escopo da plataforma", () => {
  it("a barra leva Dashboard, Pessoas e Denúncias (mais o 'Mais'): a fila vem antes do Financeiro, que é de mesa", () => {
    render(<MobileNav scope="platform" />);
    const bar = within(screen.getByRole("navigation", { name: "Navegação principal" }));
    expect(bar.getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual([
      "Dashboard",
      "Pessoas",
      "Denúncias",
      "Mais opções",
    ]);
    expect(bar.getByRole("button", { name: "Dashboard" })).toHaveAttribute("aria-current", "page");
  });

  it("a gaveta 'Mais' tem os grupos de Operação e Monitoramento, só com o que a barra não mostra, sem workspaces e com 'Voltar ao app'", async () => {
    render(<MobileNav scope="platform" />);
    await userEvent.click(screen.getByRole("button", { name: "Mais opções" }));
    const sheet = within(screen.getByRole("dialog", { name: "Mais opções" }));

    expect(sheet.getByText("Operação")).toBeInTheDocument();
    expect(sheet.getByText("Administração")).toBeInTheDocument();
    // grupos cujos itens estão todos na barra não aparecem vazios
    expect(sheet.queryByText("Visão geral")).not.toBeInTheDocument();
    expect(sheet.getByText("Gestão da plataforma")).toBeInTheDocument();
    // a Equipe é uma aba de Pessoas (que está na barra): não tem item próprio na gaveta
    expect(sheet.queryByRole("button", { name: "Equipe" })).not.toBeInTheDocument();
    for (const label of ["Campanhas", "Comunidade", "Financeiro", "Atendimento", "Monitoramento"]) {
      expect(sheet.getByRole("button", { name: label })).toBeInTheDocument();
    }
    // o que está na barra não repete na gaveta
    for (const label of ["Dashboard", "Pessoas", "Denúncias"]) {
      expect(sheet.queryByRole("button", { name: label })).not.toBeInTheDocument();
    }
    // nada de workspace: escolher um mexeria no workspaceId guardado
    expect(sheet.queryByText("Workspace")).not.toBeInTheDocument();
    expect(sheet.queryByRole("button", { name: /Acme/ })).not.toBeInTheDocument();
    expect(sheet.queryByRole("button", { name: "Novo workspace" })).not.toBeInTheDocument();
    expect(sheet.getByRole("button", { name: "Voltar ao app" })).toBeInTheDocument();
    expect(sheet.getByRole("button", { name: "Meu perfil" })).toBeInTheDocument();
    expect(sheet.getByRole("button", { name: "Sair" })).toBeInTheDocument();
    expect(ctx.selectWorkspace).not.toHaveBeenCalled();
  });

  it("'Voltar ao app' e os itens da gaveta navegam", async () => {
    render(<MobileNav scope="platform" />);
    await userEvent.click(screen.getByRole("button", { name: "Mais opções" }));
    const sheet = within(screen.getByRole("dialog", { name: "Mais opções" }));
    await userEvent.click(sheet.getByRole("button", { name: "Monitoramento" }));
    expect(ctx.navigate).toHaveBeenCalledWith({ to: "/admin/activity" });
    await userEvent.click(sheet.getByRole("button", { name: "Voltar ao app" }));
    expect(ctx.navigate).toHaveBeenLastCalledWith({ to: "/" });
  });

  it("estando numa página que só existe na gaveta, o 'Mais' fica ativo", () => {
    ctx.pathname = "/admin/notifications";
    render(<MobileNav scope="platform" />);
    expect(screen.getByRole("button", { name: "Mais opções" })).toHaveClass("on");
  });

  it("rota filha de uma tela do grupo acende o item da barra (Pessoas)", () => {
    ctx.pathname = "/admin/workspaces/abc";
    render(<MobileNav scope="platform" />);
    expect(screen.getByRole("button", { name: "Pessoas" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("button", { name: "Mais opções" })).not.toHaveClass("on");
  });
});

describe("MobileNav no escopo do workspace (app)", () => {
  it("mantém a barra do app, a lista de workspaces e, na gaveta, só o que a barra não mostra (com o Backoffice)", async () => {
    ctx.pathname = "/";
    render(<MobileNav />);
    const bar = within(screen.getByRole("navigation", { name: "Navegação principal" }));
    expect(bar.getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual(["Início", "Campanhas", "Criadores", "Financeiro", "Mais opções"]);

    await userEvent.click(screen.getByRole("button", { name: "Mais opções" }));
    const sheet = within(screen.getByRole("dialog", { name: "Mais opções" }));
    // rótulo da lista de workspaces (o botão "Workspace" da conta tem o mesmo texto)
    expect(sheet.getAllByText("Workspace").some((el) => el.tagName === "SMALL")).toBe(true);
    expect(sheet.getByRole("button", { name: /Acme/ })).toBeInTheDocument();
    expect(sheet.getByText("Gestão de campanhas")).toBeInTheDocument();
    expect(sheet.getByRole("button", { name: "Comunidade" })).toBeInTheDocument();
    expect(sheet.getByText("Administração")).toBeInTheDocument();
    expect(sheet.getByRole("button", { name: "Backoffice" })).toBeInTheDocument();
    // a estrutura do Admin não se replica no ambiente do cliente
    for (const label of ["Pessoas", "Atendimento", "Monitoramento"]) {
      expect(sheet.queryByRole("button", { name: label })).not.toBeInTheDocument();
    }
    // cadastro de marca fechado por enquanto: sem "Novo workspace"
    expect(sheet.queryByRole("button", { name: "Novo workspace" })).not.toBeInTheDocument();
    expect(sheet.queryByRole("button", { name: "Voltar ao app" })).not.toBeInTheDocument();
  });

  it("Projetos só existe para agência e vai para a gaveta (fora da barra)", async () => {
    ctx.pathname = "/";
    const { unmount } = render(<MobileNav />);
    await userEvent.click(screen.getByRole("button", { name: "Mais opções" }));
    expect(within(screen.getByRole("dialog", { name: "Mais opções" })).queryByRole("button", { name: "Projetos" })).not.toBeInTheDocument();
    unmount();

    ctx.accountType = "agency";
    render(<MobileNav />);
    const bar = within(screen.getByRole("navigation", { name: "Navegação principal" }));
    expect(bar.queryByRole("button", { name: "Projetos" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Mais opções" }));
    const sheet = within(screen.getByRole("dialog", { name: "Mais opções" }));
    await userEvent.click(sheet.getByRole("button", { name: "Projetos" }));
    expect(ctx.navigate).toHaveBeenCalledWith({ to: "/projects" });
  });

  it("estando em Projetos, o 'Mais' fica ativo (a página só existe na gaveta)", () => {
    ctx.pathname = "/projects/abc";
    ctx.accountType = "agency";
    render(<MobileNav />);
    expect(screen.getByRole("button", { name: "Mais opções" })).toHaveClass("on");
  });

  it("'Backoffice' na gaveta leva ao Admin", async () => {
    ctx.pathname = "/";
    render(<MobileNav />);
    await userEvent.click(screen.getByRole("button", { name: "Mais opções" }));
    await userEvent.click(within(screen.getByRole("dialog", { name: "Mais opções" })).getByRole("button", { name: "Backoffice" }));
    expect(ctx.navigate).toHaveBeenCalledWith({ to: "/admin/dashboard" });
  });

  it("quem não é admin da plataforma não vê o Admin na gaveta", async () => {
    ctx.pathname = "/";
    ctx.user = { name: "Cliente", email: "c@m.com" };
    render(<MobileNav />);
    await userEvent.click(screen.getByRole("button", { name: "Mais opções" }));
    expect(screen.queryByText("Administração")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Backoffice" })).not.toBeInTheDocument();
  });
});

describe("MobileNav: a gaveta 'Mais' se comporta como diálogo modal", () => {
  const sheetEl = () => document.querySelector<HTMLElement>(".bms")!;
  const firstNavButton = () => document.querySelector<HTMLElement>(".bms-sc button")!;

  it("fechada, a gaveta está inerte e oculta da leitura de tela (nada dela entra na ordem de tabulação)", () => {
    render(<MobileNav scope="platform" />);
    expect(sheetEl()).toHaveAttribute("inert");
    expect(sheetEl()).toHaveAttribute("aria-hidden", "true");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("aberta, deixa de ser inerte e o foco vai para o primeiro item de navegação", async () => {
    render(<MobileNav scope="platform" />);
    await userEvent.click(screen.getByRole("button", { name: "Mais opções" }));
    expect(sheetEl()).not.toHaveAttribute("inert");
    expect(sheetEl()).not.toHaveAttribute("aria-hidden");
    expect(screen.getByRole("dialog", { name: "Mais opções" })).toBeInTheDocument();
    expect(document.activeElement).toBe(firstNavButton());
  });

  it("no app do cliente o foco inicial não cai no seletor de workspace", async () => {
    ctx.pathname = "/";
    render(<MobileNav />);
    await userEvent.click(screen.getByRole("button", { name: "Mais opções" }));
    const active = document.activeElement as HTMLElement;
    expect(active.closest(".bms-ws")).toBeNull();
    expect(active).toBe(firstNavButton());
    expect(active).toHaveAttribute("data-adm-autofocus");
  });

  it("Tab e Shift+Tab ficam presos dentro da gaveta", async () => {
    render(<MobileNav scope="platform" />);
    await userEvent.click(screen.getByRole("button", { name: "Mais opções" }));
    const buttons = within(screen.getByRole("dialog", { name: "Mais opções" })).getAllByRole("button");
    const first = buttons[0];
    const last = buttons[buttons.length - 1];

    expect(last).toHaveAccessibleName("Sair");
    last.focus();
    await userEvent.tab();
    expect(document.activeElement).toBe(first);
    await userEvent.tab({ shift: true });
    expect(document.activeElement).toBe(last);
    expect(sheetEl().contains(document.activeElement)).toBe(true);
  });

  it("Escape fecha a gaveta e devolve o foco ao botão 'Mais'", async () => {
    render(<MobileNav scope="platform" />);
    const more = screen.getByRole("button", { name: "Mais opções" });
    await userEvent.click(more);
    expect(more).toHaveAttribute("aria-expanded", "true");
    await userEvent.keyboard("{Escape}");
    expect(more).toHaveAttribute("aria-expanded", "false");
    expect(sheetEl()).toHaveAttribute("inert");
    expect(document.activeElement).toBe(more);
  });

  it("fechar pelo fundo escurecido também devolve o foco ao botão 'Mais'", async () => {
    render(<MobileNav scope="platform" />);
    const more = screen.getByRole("button", { name: "Mais opções" });
    await userEvent.click(more);
    await userEvent.click(document.querySelector<HTMLElement>(".bms-bd")!);
    expect(more).toHaveAttribute("aria-expanded", "false");
    expect(document.activeElement).toBe(more);
  });

  it("travar a rolagem da página só enquanto a gaveta está aberta", async () => {
    render(<MobileNav scope="platform" />);
    await userEvent.click(screen.getByRole("button", { name: "Mais opções" }));
    expect(document.body.style.overflow).toBe("hidden");
    await userEvent.keyboard("{Escape}");
    expect(document.body.style.overflow).not.toBe("hidden");
  });

  it("montar a barra não rouba o foco da página (o foco só volta ao 'Mais' depois de ter aberto a gaveta)", () => {
    render(<MobileNav scope="platform" />);
    expect(document.activeElement).toBe(document.body);
  });
});

describe("o selo com número no celular", () => {
  it("o item da gaveta leva o número, e o 'Mais' avisa que há algo lá dentro", async () => {
    // Segurança fica na gaveta (Administração); Denúncias subiu para a barra.
    ctx.securityAlerts = 3;
    render(<MobileNav scope="platform" />);

    // Antes de abrir: o aviso está no próprio botão, senão só se descobre a fila abrindo a gaveta.
    expect(screen.getByRole("button", { name: "Mais opções (há itens esperando)" })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Mais opções (há itens esperando)" }));
    const sheet = within(screen.getByRole("dialog", { name: "Mais opções" }));
    const seguranca = sheet.getByRole("button", { name: "Segurança (3)" });
    expect(within(seguranca).getByText("3")).toBeInTheDocument();
  });

  it("sem fila, nem ponto no 'Mais' nem número no item", async () => {
    render(<MobileNav scope="platform" />);
    expect(screen.getByRole("button", { name: "Mais opções" })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Mais opções" }));
    const sheet = within(screen.getByRole("dialog", { name: "Mais opções" }));
    expect(sheet.getByRole("button", { name: "Segurança" })).toBeInTheDocument();
  });

  it("quem é da equipe mas não administra não vê o ponto: nada escondido tem contagem para essa pessoa", async () => {
    // Segurança é o único item escondido com contagem, e só o administrador a enxerga. Sem ela, o "Mais" não avisa.
    ctx.user = { name: "Vini", email: "vini@hype.com", is_platform_admin: false, is_platform_staff: true };
    ctx.securityAlerts = 5;
    render(<MobileNav scope="platform" />);

    expect(screen.getByRole("button", { name: "Mais opções" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Mais opções" }));
    const sheet = within(screen.getByRole("dialog", { name: "Mais opções" }));
    expect(sheet.queryByRole("button", { name: /Segurança/ })).not.toBeInTheDocument();
  });

  it("a fila de denúncias leva o número na própria barra do Admin", () => {
    ctx.openReports = 4;
    render(<MobileNav scope="platform" />);
    const bar = within(screen.getByRole("navigation", { name: "Navegação principal" }));
    const denuncias = bar.getByRole("button", { name: "Denúncias (4)" });
    expect(within(denuncias).getByText("4")).toBeInTheDocument();
    // a contagem da barra não acende o aviso do "Mais": não há nada escondido esperando
    expect(bar.getByRole("button", { name: "Mais opções" })).toBeInTheDocument();
  });

  it("um item fixo na barra também leva o número", () => {
    ctx.campaigns = [{ status: "active" }, { status: "published" }];
    render(<MobileNav scope="workspace" />);
    const bar = within(screen.getByRole("navigation", { name: "Navegação principal" }));
    const campanhas = bar.getByRole("button", { name: "Campanhas (2)" });
    expect(within(campanhas).getByText("2")).toBeInTheDocument();
  });
});
