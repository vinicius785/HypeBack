import {
  AdminEntityCell,
  AdminErrorState,
  AdminFigureCard,
  AdminFilterBar,
  AdminFigureGrid,
  AdminPage,
  AdminPageHeader,
  AdminPager,
  AdminSearchInput,
  AdminSection,
  AdminStatusBadge,
  AdminTable,
  type AdminTableColumn,
} from "@/components/admin/platform";
import { FinancialPeriodControl } from "@/components/admin/financial/financial-period-control";
import { useAdminFinancialPeriod } from "@/hooks/admin/use-admin-financial-period";
import { useAdminHypePointsBalances, useAdminHypePointsSummary } from "@/hooks/admin/use-admin-hype-points";
import { useAdminListQueryState, useAdminPageClamp } from "@/hooks/admin/use-admin-list-query-state";
import { formatDateRange, formatDateTime, formatInt } from "@/lib/admin/format";
import { userDetailLink } from "@/components/admin/users/admin-users-links";
import type { AdminHypePointsBalanceRow, AdminHypePointsSource } from "@/shared/admin-platform.types";

import { HYPE_POINTS_GROUPS, HYPE_POINTS_RECONCILIATION, HYPE_POINTS_RECONCILIATION_NOTE } from "./summary-model";

import "@/styles/admin-hype-points.css";

/**
 * Hype Points › Resumo (`/admin/hype-points`): quanto existe em circulação, quem tem mais e quanto foi emitido e
 * gasto no período.
 *
 * Duas consultas independentes (`/admin/hype-points/summary` e `/admin/hype-points/balances`): a que falhar mostra
 * o próprio erro sem derrubar a outra. Enquanto o servidor não tiver as rotas, o 404 vira `ENDPOINT_UNAVAILABLE` e
 * cada bloco diz "Recurso indisponível" — nenhum número é inventado para preencher.
 *
 * O período (dias de São Paulo, na URL) vale só para "Movimento no período": os números de circulação são a posição
 * de agora e não entram em esqueleto quando a pessoa troca o período.
 */
export function AdminHypePointsSummaryPage() {
  const { period, today, preset, setPeriod } = useAdminFinancialPeriod();
  const summaryQuery = useAdminHypePointsSummary(period);
  const list = useAdminListQueryState();
  const balancesQuery = useAdminHypePointsBalances(list.params);

  const summary = summaryQuery.data;
  const figures = summary?.figures;
  // `isPlaceholderData`: o resultado do período anterior segue na tela enquanto o novo chega.
  const periodLoading = summaryQuery.isPlaceholderData;
  const summaryLoading = summaryQuery.isLoading;

  const balances = balancesQuery.data;
  // `?page=99` além do fim mostraria "ninguém tem saldo", que é um vazio mentiroso: volta para a última página.
  useAdminPageClamp(list.page, balances?.meta.total_pages, list.setPage);

  return (
    <AdminPage>
      <AdminPageHeader
        title="Hype Points"
        subtitle="Quanto existe em circulação, quem tem mais e quanto foi emitido e gasto no período."
      />

      <div className="adm-hpr-bar">
        <FinancialPeriodControl period={period} today={today} preset={preset} onChange={setPeriod} />
        {summary ? (
          <span className="adm-hpr-stamp">
            {periodLoading
              ? "Apurando o novo período…"
              : `Período apurado: ${formatDateRange(summary.period)} · gerado em ${formatDateTime(summary.generated_at)}`}
          </span>
        ) : null}
      </div>

      {/* o erro aparece mesmo com dados na tela: uma atualização que falha não pode deixar o número velho
          passando por atual. O carimbo "gerado em" diz de quando é o que está à vista. */}
      {summaryQuery.error ? (
        <AdminErrorState
          boxed
          compact
          error={summaryQuery.error}
          onRetry={() => void summaryQuery.refetch()}
          retrying={summaryQuery.isFetching}
        />
      ) : null}

      {summary || summaryLoading ? (
        <>
          {HYPE_POINTS_GROUPS.map((group) => (
            <AdminSection key={group.id} title={group.title} description={group.description} className={`adm-hpr-group adm-hpr-group-${group.id}`}>
              <AdminFigureGrid quiet>
                {group.figures.map((spec) => (
                  <AdminFigureCard
                    key={spec.key}
                    variant="plain"
                    label={spec.label}
                    figure={figures?.[spec.key]}
                    loading={summaryLoading || (group.periodic && periodLoading)}
                  />
                ))}
              </AdminFigureGrid>
            </AdminSection>
          ))}

          <AdminSection
            title="De onde vem e para onde vai"
            description="Como os pontos do período se repartem por origem. A soma das linhas fecha com Emitidos e Gastos."
            flush
          >
            <AdminTable<AdminHypePointsSource>
              caption="Origens de Hype Points no período"
              columns={sourceColumns(figures?.issued.definition, figures?.spent.definition)}
              rows={summary?.by_source}
              rowKey={(row) => row.action}
              loading={summaryLoading}
              refreshing={periodLoading}
              empty={{ title: "Sem movimento no período", description: "Nenhum ponto foi emitido ou gasto nestes dias." }}
            />
          </AdminSection>
        </>
      ) : null}

      {summary ? (
        <AdminSection title="Conferência" description={HYPE_POINTS_RECONCILIATION_NOTE} className="adm-hpr-group adm-hpr-group-conferencia">
          <AdminFigureGrid quiet>
            {HYPE_POINTS_RECONCILIATION.map((spec) => (
              <AdminFigureCard key={spec.key} variant="plain" label={spec.label} figure={summary.reconciliation[spec.key]} />
            ))}
          </AdminFigureGrid>
        </AdminSection>
      ) : null}

      <AdminSection
        title="Quem tem mais"
        description="Pessoas com saldo agora, do maior para o menor. Não depende do período."
        actions={
          <AdminFilterBar
            compact
            searchLabel="Buscar pessoas"
            search={
              <AdminSearchInput
                value={list.search}
                onSearch={list.setSearch}
                placeholder="Buscar por nome ou usuário"
                label="Buscar pessoas"
              />
            }
          />
        }
        flush
      >
        <AdminTable<AdminHypePointsBalanceRow>
          caption="Pessoas com mais Hype Points"
          columns={BALANCE_COLUMNS}
          rows={balances?.data}
          rowKey={(row) => row.user_id}
          rowLink={(row) => userDetailLink(row.user_id)}
          loading={balancesQuery.isLoading}
          refreshing={balancesQuery.isFetching && !balancesQuery.isLoading}
          error={balancesQuery.error}
          onRetry={() => void balancesQuery.refetch()}
          retrying={balancesQuery.isFetching}
          empty={{
            title: list.search ? "Ninguém encontrado" : "Ninguém tem saldo ainda",
            description: list.search
              ? "Nenhuma pessoa com saldo tem esse nome ou usuário."
              : "Quando alguém juntar Hype Points, aparece aqui.",
          }}
          footer={
            balances ? (
              <AdminPager
                page={balances.meta.page}
                perPage={balances.meta.per_page}
                total={balances.meta.total}
                onPageChange={list.setPage}
                onPerPageChange={list.setPerPage}
                disabled={balancesQuery.isFetching}
              />
            ) : null
          }
        />
      </AdminSection>

    </AdminPage>
  );
}

/**
 * As colunas das origens. A regra de cada coluna é a `definition` que o servidor manda para `issued` e `spent`:
 * a tela não reescreve a regra, só a mostra no "i" do cabeçalho.
 *
 * O rótulo da origem vem pronto da API (`label`). A tela NÃO decide o texto por `action`: o contrato tipa `action`
 * como `AdminHypePointsAction | string` de propósito, para uma origem nova aparecer na tabela em vez de sumir dela
 * e deixar a soma das partes menor que o total, sem ninguém ver.
 */
function sourceColumns(issuedDefinition?: string, spentDefinition?: string): readonly AdminTableColumn<AdminHypePointsSource>[] {
  return [
    { key: "label", header: "Origem", cell: (row) => row.label, primary: true, width: "minmax(0, 2fr)" },
    {
      key: "issued",
      header: "Emitidos",
      cell: (row) => formatInt(row.issued),
      align: "right",
      nowrap: true,
      definition: issuedDefinition,
    },
    {
      key: "spent",
      header: "Gastos",
      cell: (row) => formatInt(row.spent),
      align: "right",
      nowrap: true,
      definition: spentDefinition,
    },
  ];
}

const BALANCE_COLUMNS: readonly AdminTableColumn<AdminHypePointsBalanceRow>[] = [
  {
    key: "person",
    header: "Pessoa",
    cell: (row) => <AdminEntityCell name={row.name} photo={row.photo} subtitle={row.username ? `@${row.username}` : undefined} />,
    primary: true,
    width: "minmax(0, 2fr)",
  },
  {
    key: "status",
    header: "Situação",
    cell: (row) => <AdminStatusBadge kind="user" value={row.status} />,
    hideBelow: "sm",
  },
  {
    key: "hype_points",
    header: "Saldo",
    cell: (row) => formatInt(row.hype_points),
    align: "right",
    nowrap: true,
  },
];
