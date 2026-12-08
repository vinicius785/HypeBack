import { AdminEmptyState, AdminFigureCard, AdminFigureGrid, AdminSection } from "@/components/admin/platform";
import { useGrowthActive } from "@/hooks/admin/use-admin-growth";
import { formatCivilDate, formatInt, formatPercent } from "@/lib/admin/format";
import type { GrowthActive } from "@/shared/admin-growth.types";

import { ChartNote, LineChart } from "./growth-charts";
import { GrowthBlock } from "./growth-block";
import { ACTIVE_WINDOW_LABEL, dayLabel, growthFigure } from "./growth-format";

/** O rótulo da janela. Uma janela que a API passe a mandar e que ninguém nomeou (45, digamos) cai no "N dias"
    em vez de virar "janela de undefined" no texto do "i" — o tipo promete cinco chaves, a resposta não.
    (`labelOf` também não serviria: ele recebe `Record<string, string>` e este mapa é indexado por número.) */
const windowLabel = (days: number): string => ACTIVE_WINDOW_LABEL[days] ?? `${days} dias`;

/** O que "ativo" quer dizer aqui, em toda definição do "i": a regra é a mesma, muda só a janela. */
const USO_DO_APP = "Vale só o uso do app — acesso ao Backoffice ou ao site não entra.";

/**
 * As três janelas que vão para o gráfico, das cinco que a API manda.
 *
 * O `LineChart` do projeto só tem desenho para TRÊS séries (`admin-growth.css`, `.adm-gr-line[data-series="1"]` e
 * `="2"`): uma quarta e uma quinta sairiam pretas, iguais à primeira, e o gráfico viraria um emaranhado. Ficam as
 * curtas: 1, 7 e 30 dias são o trio que se olha todo dia (hoje, a semana, o mês), cada um o dobro-e-pouco do
 * anterior, então as três curvas ficam separadas. 15 dias fica entre 7 e 30 e colaria nas duas; 90 quase não se
 * mexe. As duas de fora continuam inteiras nos números acima.
 */
const CHART_WINDOWS = [
  { days: 1, key: "d1", pick: (h: GrowthActive["history"][number]) => h.active_1d },
  { days: 7, key: "d7", pick: (h: GrowthActive["history"][number]) => h.active_7d },
  { days: 30, key: "d30", pick: (h: GrowthActive["history"][number]) => h.active_30d },
] as const;

/** Quantos criadores usaram o app em cada janela, e quem usou em 90 dias mas sumiu nos últimos 30. */
export function ActiveSection() {
  const query = useGrowthActive();

  return (
    <AdminSection title="Base ativa" description="Quantos criadores usaram o app em cada janela de tempo.">
      <GrowthBlock query={query} skeletonHeight={260}>
        {(active) => (
          <>
            <AdminFigureGrid quiet>
              {active.windows.map((w) => (
                <AdminFigureCard
                  key={w.days}
                  variant="plain"
                  label={windowLabel(w.days)}
                  figure={growthFigure(w.count, "count", `Criadores que usaram o app na janela de ${windowLabel(w.days)}. ${USO_DO_APP}`)}
                  hint={`${formatPercent(w.pct_of_accounts)} da base`}
                  hintInfo="A base é o total de contas de criador do app, ativas ou não."
                />
              ))}
              <AdminFigureCard
                variant="plain"
                label="Deixaram de usar"
                figure={growthFigure(active.churned_30_90, "count", `Criadores que usaram o app nos últimos 90 dias, mas não nos últimos 30. Quem nunca usou, e quem usou há mais de 90 dias, não entra aqui. ${USO_DO_APP}`)}
                hint="Usaram em 90 dias, não nos últimos 30"
              />
            </AdminFigureGrid>

            <ChartNote>
              Base de {formatInt(active.accounts)} contas de criador. {USO_DO_APP}
            </ChartNote>

            <div className="adm-gr-block adm-gr-loose">
              <h3 className="adm-gr-sub">Dia a dia</h3>
              {active.history.length === 0 ? (
                <AdminEmptyState
                  compact
                  title="O histórico diário ainda não começou"
                  description="O registro de cada dia é recente; assim que houver dias guardados, a curva aparece aqui. Os números acima não dependem dele."
                />
              ) : (
                <>
                  <LineChart
                    label="Criadores ativos por dia, em três janelas"
                    xLabels={active.history.map((h) => dayLabel(h.date))}
                    xTitles={active.history.map((h) => formatCivilDate(h.date))}
                    series={CHART_WINDOWS.map((w) => ({
                      key: w.key,
                      label: windowLabel(w.days),
                      values: active.history.map(w.pick),
                    }))}
                  />
                  <ChartNote>
                    A série começa em {formatCivilDate(active.history[0].date)}: antes disso não havia registro diário, e não é falha.
                    O gráfico mostra três janelas. Os números acima são de agora; os do gráfico são a foto de cada dia,
                    tirada à meia-noite de São Paulo — por isso não batem exatamente.
                  </ChartNote>
                </>
              )}
            </div>
          </>
        )}
      </GrowthBlock>
    </AdminSection>
  );
}
