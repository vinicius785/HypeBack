import type { UseQueryResult } from "@tanstack/react-query";

import { AdminErrorState, AdminFigureCard, AdminSection } from "@/components/admin/platform";
import { I } from "@/components/prototype/ui";
import { useAdminCampaigns } from "@/hooks/admin/use-admin-campaigns";
import { useUsersActivity } from "@/hooks/admin/use-users-activity";
import { figureText } from "@/lib/admin/format";
import { useAdminUsers } from "@/hooks/admin/use-admin-users";
import { campaignApplicationsOf, type AdminDateRange, type AdminOverview } from "@/shared/admin-platform.types";

import { buildDashboardAreas, type DashboardHint } from "./dashboard-model";

import "@/styles/admin-dashboard.css";

interface DashboardStatAreasProps {
  overview: UseQueryResult<AdminOverview, unknown>;
  period: AdminDateRange;
}

/**
 * A definição do número que o texto de apoio cita ("Novos clientes no período"): entra no "i" do rótulo, como mais um
 * parágrafo (`hintInfo`), em vez de o apoio ter um segundo "i". O nome do número vai na frente, porque o "i" é de outro.
 */
function hintDefinition(hint: DashboardHint) {
  if (!hint.label || !hint.definition) return undefined;
  return (
    <>
      <strong>{hint.label}:</strong> {hint.definition}
    </>
  );
}

/**
 * O resumo do Dashboard: UM cartão com quatro números lado a lado (Clientes, Criadores, Usuários, Campanhas), só o principal de
 * cada área. Cada número leva à sua lista; o tipo e a regra ficam no "i". Tudo vem de UMA consulta (`/admin/overview`). Carregando mostra os mesmos rótulos em esqueleto; falha mostra
 * um só estado de erro com "Tentar de novo".
 */
export function DashboardStatAreas({ overview, period }: DashboardStatAreasProps) {
  const { data, isPending, isError, isPlaceholderData, isFetching, error, refetch } = overview;

  const usersActivity = useUsersActivity();
  const campaigns = useAdminCampaigns({ page: 1, per_page: 1 }, { refetchInterval: 60_000 });
  const creatorsActive = useAdminUsers({ page: 1, per_page: 1, status: "active", kind: "creator" });

  if (isError && !data) {
    return (
      <AdminSection title="Resumo">
        <AdminErrorState compact error={error} onRetry={() => void refetch()} retrying={isFetching} />
      </AdminSection>
    );
  }

  const areas = buildDashboardAreas(data, period, {
    activeToday: usersActivity.activeToday === null ? null : { value: usersActivity.activeToday, capped: usersActivity.capped },
    applications: campaignApplicationsOf(campaigns.data?.meta),
    creatorsActive: creatorsActive.data?.meta.total ?? null,
  });
  const loading = isPending && !data;
  const periodLoading = isPlaceholderData;

  return (
    <section className="adm-sum" aria-label="Resumo">
      {[areas.workspaces, areas.creators, areas.users, areas.campaigns].map((area) => {
        const [main, ...rest] = area.stats;
        if (!main) return null;
        const hint = main.hint && !(main.hint.periodic && periodLoading) ? main.hint : undefined;
        return (
          <div key={area.id} className="adm-sum-card" role="region" aria-label={area.title}>
            <span className="adm-sum-ic" aria-hidden="true">
              <I n={AREA_ICON[area.id]} />
            </span>
            <AdminFigureCard
              variant="plain"
              label={main.label}
              figure={main.figure}
              to={main.to}
              showKind={false}
              hint={hint?.text}
              hintInfo={hint ? hintDefinition(hint) : undefined}
              loading={loading || (periodLoading && main.periodic === true) || main.figure === undefined}
            />
            {/* o que mais conta nessa área, em linhas pequenas (rótulo e valor), sem virar outro número grande */}
            <dl className="adm-sum-more">
              {rest.map((stat) => (
                <div key={stat.id}>
                  <dt>{stat.label}</dt>
                  <dd>{stat.figure && !(periodLoading && stat.periodic) ? figureText(stat.figure) : "—"}</dd>
                </div>
              ))}
            </dl>
          </div>
        );
      })}
    </section>
  );
}

const AREA_ICON: Record<string, string> = { workspaces: "box", creators: "user", users: "user", campaigns: "mega" };
