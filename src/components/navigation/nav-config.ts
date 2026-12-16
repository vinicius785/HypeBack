/**
 * Configuração de navegação de cada ambiente. O componente `SidebarNav` (menu lateral) e a `MobileNav` (barra
 * inferior + gaveta) só desenham o que está aqui: itens, ordem, agrupamento, rotas e a regra de visibilidade
 * de cada item moram neste arquivo e em nenhum outro.
 *
 * Os dois ambientes têm configurações independentes de propósito: o Admin da plataforma é a central da equipe
 * Hype; o Workspace é o dia a dia do cliente e não replica a estrutura administrativa.
 */

/** O menu serve a duas áreas: o app do workspace e o Admin da plataforma (`/admin/*`). */
export type NavScope = "workspace" | "platform";

/** Permissões do workspace que decidem a visibilidade de um item (as mesmas de `useWorkspacePermissions`). */
export type NavPermission = "campaigns_read" | "catalog_read" | "community_lives_read" | "financial_read";

/** Os selos com número. Quem acrescentar um aqui é obrigado pelo compilador a dizer de onde vem a contagem. */
export type NavBadge = "activeCampaigns" | "securityAlerts" | "openReports";

export interface NavItem {
  /** Estável: serve de chave e de ponto de apoio nos testes; não muda quando o rótulo muda. */
  id: string;
  label: string;
  /** Nome do mapa `I` (`components/prototype/ui.tsx`). */
  icon: string;
  /** Caminho da rota existente. Nenhum item aponta para uma página que não exista. */
  href: string;
  /** Só aparece quando o usuário tem esta permissão no workspace selecionado. */
  permission?: NavPermission;
  /** Só aparece para a equipe da plataforma (admin, suporte ou somente leitura); o backend segue sendo a barreira real (403). */
  platformStaffOnly?: boolean;
  /** Só aparece para o administrador da plataforma (`platform_role = admin`); suporte e somente leitura não veem. A API segue sendo a barreira (403). */
  platformAdminOnly?: boolean;
  /** Só aparece quando o workspace selecionado é de agência (`account_type = agency`); o backend responde 403 nos demais. */
  agencyOnly?: boolean;
  /**
   * Franquias: aparece para a marca-mãe com vínculo ativo ("Franquias") e para a unidade da rede, com o vínculo ativo ou o convite por
   * responder ("Minha rede", o rótulo muda no `useNavSections`). A flag `FRANCHISE_ENABLED` também precisa estar ligada; a API segue
   * sendo a barreira.
   */
  franchise?: boolean;
  /** Área interna da agência: não aparece para o Cliente (papel `cliente`), que só acompanha as campanhas das marcas dele. */
  teamOnly?: boolean;
  /** Só aparece quando o plano do workspace inclui ao menos uma destas funcionalidades (chaves de Admin > Planos). Sem regra no plano = aparece. */
  planAnyOf?: readonly string[];
  /** Atalho fixo da barra inferior do celular; o resto fica na gaveta "Mais". */
  pinned?: boolean;
  /** Selo com número: campanhas ativas do workspace (`activeCampaigns`) ou alertas novos da sentinela (`securityAlerts`, só administrador). */
  badge?: NavBadge;
}

export interface NavSection {
  id: string;
  label: string;
  items: readonly NavItem[];
}

/**
 * Workspace (clientes). O "Backoffice" é a porta para o Admin da plataforma e só existe para quem é da equipe
 * Hype: sem ele, o cliente nunca vê a palavra. A estrutura do Admin não é replicada aqui.
 *
 * Os ícones são todos distintos entre si, como no Admin. `box` e `navbrands` são o mesmo desenho (Package) no mapa
 * de `ui.tsx`: Marcas usa o nome que a descreve, e Franquias usa `navstore` (a unidade da rede).
 */
export const WORKSPACE_NAV: readonly NavSection[] = [
  {
    id: "workspace",
    label: "Workspace",
    items: [{ id: "home", label: "Início", icon: "grid", href: "/", pinned: true }],
  },
  {
    id: "campanhas",
    label: "Gestão de campanhas",
    items: [
      { id: "brands", label: "Marcas", icon: "navbrands", href: "/brands", permission: "campaigns_read", agencyOnly: true, teamOnly: true },
      // Tarefas e entregas do time da agência; reaproveita as permissões de campanha (ver `docs/agency-projects-spec.md`).
      { id: "projects", label: "Projetos", icon: "navprojects", href: "/projects", permission: "campaigns_read", agencyOnly: true, teamOnly: true },
      { id: "campaigns", label: "Campanhas", icon: "mega", href: "/campaigns", permission: "campaigns_read", pinned: true, badge: "activeCampaigns" },
      { id: "franchise", label: "Franquias", icon: "navstore", href: "/franchise", franchise: true },
      { id: "creators", label: "Criadores", icon: "users", href: "/creators", permission: "catalog_read", pinned: true, teamOnly: true },
      { id: "lives", label: "Comunidade", icon: "navchat", href: "/lives", permission: "community_lives_read", planAnyOf: ["lives_campanha", "comunidade_grupo_campanha"] },
    ],
  },
  {
    id: "financeiro",
    label: "Financeiro",
    items: [{ id: "financial", label: "Financeiro", icon: "wallet", href: "/financial", permission: "financial_read", pinned: true }],
  },
  {
    id: "administracao",
    label: "Administração",
    items: [{ id: "backoffice", label: "Backoffice", icon: "shield", href: "/admin/dashboard", platformStaffOnly: true }],
  },
];

/**
 * Telas do Admin que dividem uma entrada do menu: a entrada leva à primeira aba (`tabs[0]`) e fica acesa em todas
 * as outras. A navegação entre as telas do grupo é a "ilha" no topo de cada lista (`PeopleIsland`), não os detalhes.
 */
export const PLATFORM_SECTION_GROUPS = {
  people: {
    label: "Pessoas",
    tabs: [
      { label: "Usuários", href: "/admin/users" },
      { label: "Criadores", href: "/admin/creators" },
      { label: "Workspaces", href: "/admin/workspaces" },
      { label: "Equipe", href: "/admin/team" },
    ],
  },
} as const;
export type PlatformSectionGroupId = keyof typeof PLATFORM_SECTION_GROUPS;

/** O endereço que acende a entrada do menu de um grupo (o da primeira aba). */
const groupHref = (id: PlatformSectionGroupId): string => PLATFORM_SECTION_GROUPS[id].tabs[0].href;

/**
 * Admin da plataforma. A Comunidade segue em `/admin/groups`. Os ícones são todos distintos entre si.
 * Pessoas junta telas parecidas numa entrada só, com abas (`PLATFORM_SECTION_GROUPS`).
 *
 * `pinned` só alimenta a barra do celular (`mobile-nav.tsx`), não a lateral. No celular ficam Dashboard, Pessoas e
 * Denúncias: a fila de denúncias é a única com contagem, e é o que pede atenção de quem está longe da mesa.
 * Financeiro saiu da barra para a gaveta — é trabalho de mesa, e três é o que a barra comporta: medido a 320px, com
 * um quarto item fixo o rótulo do item aceso sai cortado ("Denú", "Finan"); com três ele cabe inteiro. O
 * `WORKSPACE_NAV` tem quatro e corta "Campanhas" a 320px — é defeito de lá, não licença para repetir aqui.
 */
export const PLATFORM_NAV: readonly NavSection[] = [
  {
    id: "visao-geral",
    label: "Visão geral",
    items: [{ id: "dashboard", label: "Dashboard", icon: "navdash", href: "/admin/dashboard", pinned: true }],
  },
  {
    id: "gestao",
    label: "Gestão da plataforma",
    items: [
      { id: "people", label: "Pessoas", icon: "users", href: groupHref("people"), pinned: true },
      { id: "campaigns", label: "Campanhas", icon: "mega", href: "/admin/campaigns" },
      { id: "community", label: "Comunidade", icon: "navchat", href: "/admin/groups" },
      // Financeiro fecha o grupo: é a consequência do que as três entradas acima movimentam, não um assunto ao lado.
      { id: "financial", label: "Financeiro", icon: "banknote", href: "/admin/financial" },
    ],
  },
  {
    id: "operacao",
    label: "Operação",
    items: [
      { id: "support", label: "Atendimento", icon: "navsupport", href: "/admin/support" },
      // Fila de trabalho, como o Atendimento: a equipe entra, resolve e sai. Por isso em Operação, e não como
      // aba da Comunidade — a denúncia alcança live, mensagem e aula, que não são abas de lá.
      { id: "reports", label: "Denúncias", icon: "flag", href: "/admin/denuncias", pinned: true, badge: "openReports" },
      { id: "notifications", label: "Notificações", icon: "bell", href: "/admin/notifications" },
      { id: "popups", label: "Pop-ups", icon: "navpopup", href: "/admin/popups" },
      { id: "monitoring", label: "Monitoramento", icon: "navmonitor", href: "/admin/activity" },
    ],
  },
  {
    id: "hype-points",
    label: "Hype Points",
    items: [
      { id: "hype-points-summary", label: "Resumo", icon: "chart", href: "/admin/hype-points" },
      { id: "challenges", label: "Desafios", icon: "navtrophy", href: "/admin/desafios" },
      { id: "marketplace", label: "Marketplace", icon: "navstore", href: "/admin/marketplace" },
      { id: "orders", label: "Pedidos", icon: "navorders", href: "/admin/pedidos" },
    ],
  },
  {
    id: "administracao",
    label: "Administração",
    items: [
      { id: "plans", label: "Planos", icon: "navplan", href: "/admin/plans", platformAdminOnly: true },
      { id: "security", label: "Segurança", icon: "navsec", href: "/admin/security", platformAdminOnly: true, badge: "securityAlerts" },
    ],
  },
];

export const NAV_BY_SCOPE: Record<NavScope, readonly NavSection[]> = {
  workspace: WORKSPACE_NAV,
  platform: PLATFORM_NAV,
};

/** Seção já filtrada por permissão, com o selo calculado: o que de fato aparece para este usuário. */
export interface VisibleNavItem extends NavItem {
  /** Número do selo (0 e `undefined` não desenham nada). */
  count?: number;
}

export interface VisibleNavSection {
  id: string;
  label: string;
  items: readonly VisibleNavItem[];
}
