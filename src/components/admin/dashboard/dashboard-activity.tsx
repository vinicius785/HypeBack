import type { ReactNode } from "react";
import type { UseQueryResult } from "@tanstack/react-query";

import {
  AdminEmptyState,
  AdminErrorState,
  AdminLink,
  AdminListSkeleton,
  AdminSection,
} from "@/components/admin/platform";
import { RECENT_ACTIVITY_LIMIT } from "@/hooks/admin/use-admin-overview";
import type { AdminFeedResult } from "@/lib/admin/admin-client";
import { formatDateTime, formatRelativeTime } from "@/lib/admin/format";
import { ACTIVITY_KIND_LABEL } from "@/lib/admin/labels";
import type { AdminActivityEvent } from "@/shared/admin-platform.types";

import { activityLink } from "./dashboard-model";

import "@/styles/admin-dashboard.css";

/** Só as últimas: o resto está em "Ver tudo". */
const LATEST = 5;

/** Uma linha: a frase pronta do servidor (com link quando há para onde ir), quem fez e o tipo embaixo; o motivo fica em "Ver tudo", a hora à direita. */
function ActivityRow({ event }: { event: AdminActivityEvent }) {
  const target = activityLink(event);
  const meta = [event.kind === "admin_action" ? event.actor?.name : null, ACTIVITY_KIND_LABEL[event.kind] ?? event.kind]
    .filter(Boolean)
    .join(" · ");
  return (
    <li className="adm-dash-row">
      <span className="adm-dash-row-main">
        <b>{target ? <AdminLink to={target}>{event.title}</AdminLink> : event.title}</b>
        <small>{meta}</small>
      </span>
      <time dateTime={event.occurred_at} title={formatDateTime(event.occurred_at)}>
        {formatRelativeTime(event.occurred_at)}
      </time>
    </li>
  );
}

/** "Atividade recente": as últimas 5 de `GET /admin/activity`, numa lista simples. "Ver tudo" leva à tela de atividade. */
export function DashboardActivity({ query }: { query: UseQueryResult<AdminFeedResult<AdminActivityEvent>, unknown> }) {
  const { data, isError, error, refetch, isFetching } = query;

  let body: ReactNode;
  if (!data) {
    body = isError ? (
      <AdminErrorState compact error={error} onRetry={() => void refetch()} retrying={isFetching} />
    ) : (
      <AdminListSkeleton variant="rows" rows={5} ariaLabel="Carregando atividade…" />
    );
  } else if (data.data.length === 0) {
    body = (
      <AdminEmptyState
        compact
        title="Nenhuma atividade ainda"
        description="Ações da equipe e fatos da plataforma aparecem aqui assim que acontecerem."
      />
    );
  } else {
    body = (
      <ul className="adm-dash-rows" aria-label="Atividade recente">
        {data.data.slice(0, Math.min(LATEST, RECENT_ACTIVITY_LIMIT)).map((event) => (
          <ActivityRow key={event.id} event={event} />
        ))}
      </ul>
    );
  }

  return (
    <AdminSection
      title="Atividade recente"
      actions={
        <AdminLink to="/admin/activity" className="btn out adm-btn-sm">
          Ver tudo
        </AdminLink>
      }
    >
      {body}
    </AdminSection>
  );
}
