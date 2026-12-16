import { useLocation } from "@tanstack/react-router";

import { useAuth } from "@/contexts/auth-context";
import { useWorkspaceContext, useWorkspacePermissions } from "@/contexts/workspace-context";
import { useCampaigns } from "@/hooks/use-campaigns";
import { useFranchiseAccess } from "@/hooks/use-franchise";
import { usePlanGate } from "@/hooks/use-workspace-plan";
import { useIsClientRole } from "@/hooks/use-is-client-role";
import { useOpenReportsCount } from "@/hooks/admin/use-admin-community-reports";
import { useSecuritySummary } from "@/hooks/admin/use-admin-security";
import { isPlatformAdmin, isPlatformStaff } from "@/lib/utils/platform-admin";
import { getCampaignStatusValue } from "@/shared/utils/campaign-status";

import { NAV_BY_SCOPE, PLATFORM_SECTION_GROUPS, type NavBadge, type NavScope, type VisibleNavSection } from "./nav-config";

/**
 * As seções do ambiente já filtradas para o usuário (permissões do workspace, equipe da plataforma) e
 * o "está ativo" por rota. É o único lugar que decide o que aparece; a sidebar e o menu do celular só
 * desenham o resultado.
 */
export function useNavSections(scope: NavScope = "workspace") {
  const permissions = useWorkspacePermissions();
  const { user } = useAuth();
  const { pathname } = useLocation();
  const { selectedWorkspace } = useWorkspaceContext();
  const showPlatformStaff = isPlatformStaff(user);
  const showPlatformAdmin = isPlatformAdmin(user);
  const isAgency = selectedWorkspace?.account_type === "agency";
  const isClient = useIsClientRole();
  const { isFranchisor, isUnit } = useFranchiseAccess();
  // O plano do workspace (configurado em Admin > Planos) decide quais itens aparecem; só vale no workspace do cliente.
  const planAllows = usePlanGate();

  // O número de campanhas ativas é do workspace: no Admin nem se busca (nem com o workspace suspenso, que
  // recusa toda chamada).
  const { data: campaigns = [] } = useCampaigns({
    enabled:
      scope === "workspace" &&
      !!selectedWorkspace &&
      selectedWorkspace.status !== "suspended" &&
      permissions.campaigns_read,
  });
  // Alertas novos da sentinela (selo do item Segurança): só o administrador, só no Admin.
  const security = useSecuritySummary({ enabled: scope === "platform" });
  // Denúncias abertas (selo do item Denúncias): só no Admin. Toda a equipe acompanha a fila, não só quem modera,
  // então não há filtro de papel aqui — o item já aparece para todos.
  const openReports = useOpenReportsCount({ enabled: scope === "platform" });
  const activeCampaigns = campaigns.filter((c: { status?: unknown }) => {
    const v = getCampaignStatusValue(c.status);
    return v === "active" || v === "published";
  }).length;

  // Ativo também nas rotas filhas (`/admin/workspaces/:id` acende "Workspaces").
  const at = (href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`));
  // Uma entrada com abas (Pessoas, Atendimento, Monitoramento) fica acesa em todas as telas do grupo.
  const isOn = (href: string) => {
    const group = Object.values(PLATFORM_SECTION_GROUPS).find((g) => g.tabs[0].href === href);
    return group ? group.tabs.some((tab) => at(tab.href)) : at(href);
  };

  // Um valor por selo, em vez de ternário encadeado: assim o compilador cobra o ramo de cada selo novo. Com o
  // ternário, um selo esquecido caía em `undefined` e simplesmente não aparecia, sem erro nenhum.
  const badgeCounts: Record<NavBadge, number | undefined> = {
    activeCampaigns,
    securityAlerts: security.data?.unseen,
    openReports: openReports.data,
  };

  const sections: VisibleNavSection[] = NAV_BY_SCOPE[scope]
    .map((section) => ({
      id: section.id,
      label: section.label,
      items: section.items
        .filter((item) => {
          if (item.platformStaffOnly && !showPlatformStaff) return false;
          if (item.platformAdminOnly && !showPlatformAdmin) return false;
          if (item.agencyOnly && !isAgency) return false;
          if (item.franchise && !isFranchisor && !isUnit) return false;
          // Franquias só aparece para a marca-mãe quando o plano dela inclui `franquias` (a unidade da rede não depende do próprio plano).
          if (item.franchise && isFranchisor && !isUnit && !planAllows("franquias", { strict: true })) return false;
          if (scope === "workspace" && item.planAnyOf && !item.planAnyOf.some((key) => planAllows(key))) return false;
          if (item.teamOnly && isClient) return false;
          if (item.permission && !permissions[item.permission]) return false;
          return true;
        })
        .map((item) => ({
          ...item,
          // A unidade da rede vê "Minha rede"; a marca-mãe, "Franquias".
          label: item.franchise && isUnit && !isFranchisor ? "Minha rede" : item.label,
          count: item.badge ? badgeCounts[item.badge] : undefined,
        })),
    }))
    // Seção sem nenhum item visível (ex.: "Administração" para um cliente) não deixa título solto.
    .filter((section) => section.items.length > 0);

  return { sections, showPlatformStaff, isOn };
}
