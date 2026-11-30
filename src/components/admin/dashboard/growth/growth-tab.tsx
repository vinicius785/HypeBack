import { AdminEmptyState, AdminSection } from "@/components/admin/platform";
import {
  GROWTH_PERIODS_MAX,
  useGrowthTimeline,
} from "@/hooks/admin/use-admin-growth";
import type { AdminDateRange } from "@/shared/admin-platform.types";
import type { GrowthGranularity } from "@/shared/admin-growth.types";

import { LineChart } from "./growth-charts";
import { GrowthBlock } from "./growth-block";
import {
  periodLabel,
  periodTitle,
} from "./growth-format";

/** Dias (contando as duas pontas) de um intervalo `YYYY-MM-DD`. */
function rangeDays(range: AdminDateRange): number {
  const from = Date.parse(`${range.from}T00:00:00Z`);
  const to = Date.parse(`${range.to}T00:00:00Z`);
  if (Number.isNaN(from) || Number.isNaN(to) || to < from) return 30;
  return Math.round((to - from) / 86_400_000) + 1;
}

/**
 * O gráfico não tem filtro próprio: segue o período do topo do Dashboard e agrupa sozinho. Até 31 dias (Hoje, Esta semana, Este
 * mês) mostra as últimas 12 semanas, para haver curva; até 120 dias, as semanas que cobrem o intervalo; acima disso, os meses.
 * O servidor sempre conta para trás a partir de hoje (não aceita datas), então um intervalo no passado mostra o período recente.
 */
export function timelineWindow(range: AdminDateRange): { granularity: GrowthGranularity; periods: number } {
  const days = rangeDays(range);
  if (days <= 31) return { granularity: "week", periods: 12 };
  if (days <= 120) return { granularity: "week", periods: Math.min(GROWTH_PERIODS_MAX, Math.ceil(days / 7) + 1) };
  return { granularity: "month", periods: Math.min(GROWTH_PERIODS_MAX, Math.ceil(days / 30) + 1) };
}

/** Contas novas e contas excluídas ao longo do tempo, no período do topo da página. */
export function TimelineSection({ period }: { period: AdminDateRange }) {
  const { granularity, periods } = timelineWindow(period);
  const query = useGrowthTimeline(granularity, periods);
  const unit = granularity === "month" ? "meses" : "semanas";

  return (
    <AdminSection
      title="Ao longo do tempo"
      description={`${granularity === "month" ? "Últimos" : "Últimas"} ${periods} ${unit}. O último período está em andamento.`}
    >
      <GrowthBlock query={query} skeletonHeight={320}>
        {(timeline) => {
          const g = timeline.granularity ?? granularity;
          if (timeline.periods.length === 0) return <AdminEmptyState compact title="Sem períodos para mostrar" />;
          return (
            <LineChart
              label="Contas novas e excluídas por período"
              xLabels={timeline.periods.map((p) => periodLabel(p.start, g))}
              xTitles={timeline.periods.map((p) => periodTitle(p.start, g))}
              series={[
                { key: "new", label: "Contas novas", tone: "good", values: timeline.periods.map((p) => p.accounts_new) },
                // Servidor sem o campo novo: só a linha verde.
                ...(timeline.periods.every((p) => p.accounts_deleted === undefined)
                  ? []
                  : [{ key: "deleted", label: "Contas excluídas", tone: "bad" as const, values: timeline.periods.map((p) => p.accounts_deleted ?? 0) }]),
              ]}
            />
          );
        }}
      </GrowthBlock>
    </AdminSection>
  );
}
