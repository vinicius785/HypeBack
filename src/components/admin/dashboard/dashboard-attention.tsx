import type { ReactNode } from "react";
import type { UseQueryResult } from "@tanstack/react-query";

import {
  AdminEmptyState,
  AdminErrorState,
  AdminLink,
  AdminListSkeleton,
  AdminSection,
  adminLinkFromContract,
} from "@/components/admin/platform";
import type { DashboardAlerts } from "@/hooks/admin/use-admin-overview";
import { formatInt } from "@/lib/admin/format";
import type { AdminAlert } from "@/shared/admin-platform.types";

import { pickAttentionAlerts } from "./dashboard-model";

import "@/styles/admin-dashboard.css";

const SEVERITY_LABEL: Record<string, string> = { critical: "Crítico", warning: "Atenção", info: "Informativo" };

/** Uma linha: o título e a gravidade em texto pequeno, a quantidade à direita. Com destino, a linha inteira leva à lista. A regra do alerta fica no `title`. */
function AttentionRow({ alert }: { alert: AdminAlert }) {
  const target = alert.link ? adminLinkFromContract(alert.link) : undefined;
  const inner = (
    <>
      <span className="adm-dash-row-main">
        <b>{alert.title}</b>
        <small data-severity={alert.severity}>{SEVERITY_LABEL[alert.severity] ?? alert.severity}</small>
      </span>
      <span className="adm-dash-row-n">{formatInt(alert.count)}</span>
    </>
  );
  return (
    <li title={alert.description || undefined}>
      {target ? (
        <AdminLink to={target} className="adm-dash-row">
          {inner}
        </AdminLink>
      ) : (
        <div className="adm-dash-row">{inner}</div>
      )}
    </li>
  );
}

/**
 * "Precisa de atenção": os alertas de `GET /admin/health/alerts` (fatos antes das sugestões, do mais grave ao menos grave, no
 * máximo 6), numa lista simples. "Ver todos" leva ao Monitoramento. Sem nenhum, "Tudo em ordem"; com falha, "Tentar de novo".
 */
export function DashboardAttention({ query }: { query: UseQueryResult<DashboardAlerts, unknown> }) {
  const { data, isError, error, refetch, isFetching } = query;

  let body: ReactNode;
  if (!data) {
    body = isError ? (
      <AdminErrorState compact error={error} onRetry={() => void refetch()} retrying={isFetching} />
    ) : (
      <AdminListSkeleton variant="rows" rows={3} ariaLabel="Carregando alertas…" />
    );
  } else if (data.alerts.length === 0) {
    body = <AdminEmptyState compact title="Tudo em ordem" description="Nenhum alerta nem sugestão no momento." />;
  } else {
    body = (
      <ul className="adm-dash-rows">
        {pickAttentionAlerts(data.alerts).map((alert) => (
          <AttentionRow key={alert.id} alert={alert} />
        ))}
      </ul>
    );
  }

  return (
    <AdminSection
      title="Precisa de atenção"
      actions={
        <AdminLink to="/admin/activity" className="btn out adm-btn-sm">
          Ver todos
        </AdminLink>
      }
    >
      {body}
    </AdminSection>
  );
}
