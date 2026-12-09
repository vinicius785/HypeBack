import { AdminEmptyState, AdminSection } from "@/components/admin/platform";
import {
  GROWTH_PERIODS_MAX,
  useGrowthTimeline,
} from "@/hooks/admin/use-admin-growth";
import { formatInt } from "@/lib/admin/format";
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

          /* Os totais somam TODOS os períodos do gráfico, o que está em andamento inclusive — por
             isso a observação embaixo. Somar só os fechados daria um número que não corresponde à
             curva ao lado, que é o defeito pior: dois números diferentes para a mesma coisa na
             mesma tela. */
          const novas = timeline.periods.reduce((t, p) => t + p.accounts_new, 0);
          const temExcluidas = !timeline.periods.every((p) => p.accounts_deleted === undefined);
          const excluidas = timeline.periods.reduce((t, p) => t + (p.accounts_deleted ?? 0), 0);

          return (
            <div className="adm-gr-tl">
              {/* Dois terços para a curva, um terço para os números: é o que o design system manda
                  em tela larga (§6, "lg: 2/3 + 1/3"). A curva ocupando a largura inteira ficava
                  3,5 para 1 — e levá-la a 2 para 1 em 1105px pediria 500px de altura. */}
              <LineChart
                label="Contas novas por período"
                xLabels={timeline.periods.map((p) => periodLabel(p.start, g))}
                xTitles={timeline.periods.map((p) => periodTitle(p.start, g))}
                series={[
                  /* Uma linha só, na cor do painel. Eram duas: a vermelha das excluídas ia no
                     máximo a 54 contra 417 da outra, então vivia colada no eixo, onde não se lê.
                     Ela não sumiu — virou número aqui do lado, que é onde 54 se lê. */
                  { key: "new", label: "Contas novas", values: timeline.periods.map((p) => p.accounts_new) },
                ]}
              />

              <div className="adm-gr-tl-nums">
                <div className="adm-gr-kpi-cell">
                  <span className="adm-gr-kpi-k">Contas novas</span>
                  <b>{formatInt(novas)}</b>
                  <small>No período inteiro do gráfico</small>
                </div>
                {temExcluidas ? (
                  <>
                    <div className="adm-gr-kpi-cell">
                      <span className="adm-gr-kpi-k">Contas excluídas</span>
                      <b>{formatInt(excluidas)}</b>
                    </div>
                    <div className="adm-gr-kpi-cell">
                      <span className="adm-gr-kpi-k">Crescimento líquido</span>
                      <b>{formatInt(novas - excluidas)}</b>
                      <small>Novas menos excluídas</small>
                    </div>
                  </>
                ) : null}
              </div>
            </div>
          );
        }}
      </GrowthBlock>
    </AdminSection>
  );
}
