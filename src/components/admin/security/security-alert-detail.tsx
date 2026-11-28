import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";

import { I } from "@/components/prototype/ui";
import { formatDateTime, formatInt, formatRelativeTime } from "@/lib/admin/format";
import { isWatchedLoginAlert, type SecurityAlert, type SecurityIncidentLink, type SecurityRouteHit } from "@/shared/admin-platform.types";

import { describeAlert } from "./security-alert-view";
import { incidentRoutes, isClosedIncident, repeatText, StatusDialog } from "./security-incident";
import { channelLabel, INCIDENT_STATUS_LABEL, kindLabel, OUTCOME_LABEL, routeCount, SEVERITY_LABEL } from "./security-labels";
import { timeOfDay, URGENCY_LABEL } from "./security-triage";
import { WatchActivityDrawer } from "./security-watch-activity";

import "@/styles/admin-security.css";

/** Quem aparece no topo do detalhe: a conta, o IP ou o texto do tipo. */
function whoHeading(alert: SecurityAlert): { primary: string; secondary?: string; mono?: boolean } | null {
  const view = describeAlert(alert);
  const user = alert.user;
  const name = user?.name?.trim();
  if (view?.person) {
    const who = user ? name || user.email || `Conta #${user.id}` : view.person.fallback;
    return { primary: `${view.person.label} ${who}`.trim(), secondary: user && name ? (user.email ?? undefined) : undefined };
  }
  if (view?.head) return { primary: view.head.primary, secondary: view.head.secondary, mono: view.head.mono };
  if (user) return { primary: user.email || name || `Conta #${user.id}`, secondary: user.email && name ? name : undefined };
  return null;
}

/**
 * O detalhe de um alerta, na coluna da direita. Serve para o incidente novo (explicação, quem, como, o que fazer, status) e para o
 * alerta antigo (resumo, etiquetas e linhas de detalhe do tipo): o que não vem, não aparece. Tudo é texto: o React escapa.
 */
export function AlertDetail({
  alert,
  onMarkSeen,
  onWatchIp,
  onBack,
}: {
  alert: SecurityAlert;
  onMarkSeen: (alert: SecurityAlert) => void;
  onWatchIp?: (ip: string) => void;
  onBack: () => void;
}) {
  const navigate = useNavigate();
  const [changing, setChanging] = useState<"resolved" | "any" | null>(null);
  const [activity, setActivity] = useState<{ id: number; email: string } | null>(null);
  const view = describeAlert(alert);
  const seen = alert.seen_at !== null;
  const closed = isClosedIncident(alert);
  const isIncident = alert.status !== undefined;
  const { explanation, who, how } = alert;
  const heading = whoHeading(alert);
  const when = alert.last_at ?? alert.created_at;
  const channel = isWatchedLoginAlert(alert) ? channelLabel(alert.details?.channel) : null;
  const routes: SecurityRouteHit[] = incidentRoutes(alert, view?.routes);
  const statuses = Object.entries(how?.by_status ?? {}).filter(([, count]) => typeof count === "number");
  const outcome = how?.outcome === "blocked" ? "blocked" : how?.outcome === "passed" ? "passed" : null;
  const whoLine = [who?.ip ? `IP ${who.ip}` : null, who?.user ? who.user.name?.trim() || who.user.email || `Conta #${who.user.id}` : null].filter(Boolean) as string[];
  const others = who?.other_incidents_30d ?? 0;
  const links = (alert.links ?? []).filter((link) => link?.label && (link.kind !== "watch_ip" || (onWatchIp !== undefined && Boolean(link.ip))));
  const todo = [explanation?.assessment, explanation?.action].filter(Boolean) as string[];
  const chips = view?.chips ?? [];
  const rows = view?.details ?? [];
  const user = alert.user;
  const kind = kindLabel(alert.kind);

  const openLink = (link: SecurityIncidentLink) => {
    const userId = link.user_id ?? who?.user?.id ?? alert.user?.id;
    if (link.kind === "watch_ip") {
      if (link.ip) onWatchIp?.(link.ip);
    } else if (link.kind === "shield") void navigate({ to: "/admin/security", search: { tab: "shield" } } as never);
    else if (userId) {
      void navigate(
        link.kind === "sessions"
          ? ({ to: "/admin/users/$userId", params: { userId: String(userId) }, search: { tab: "sessions" } } as never)
          : ({ to: "/admin/users/$userId", params: { userId: String(userId) } } as never),
      );
    }
  };

  return (
    <article className="adm-td" data-severity={alert.severity} data-critical={view?.critical && !seen ? "true" : undefined} aria-label={`Alerta: ${alert.title}`}>
      <button type="button" className="adm-td-back" onClick={onBack}>
        <I n="chev" cls="sm" />
        Voltar
      </button>

      <header className="adm-td-head">
        <span className="adm-td-ico" aria-hidden="true">
          <I n={view?.icon ?? view?.tagIcon ?? "shield"} />
        </span>
        <div className="adm-td-title">
          <h2>{alert.title}</h2>
          {heading ? (
            <p>
              <b className={heading.mono ? "adm-sec-mono" : undefined}>{heading.primary}</b>
              {heading.secondary ? <span>{heading.secondary}</span> : null}
            </p>
          ) : null}
        </div>
        <span className="adm-td-urgency" role="img" aria-label={`Gravidade ${SEVERITY_LABEL[alert.severity] ?? alert.severity}${kind ? `, ${kind}` : ""}`}>
          {URGENCY_LABEL[alert.severity] ?? alert.severity}
        </span>
      </header>

      <p className="adm-td-meta">
        <time dateTime={when} title={formatDateTime(when)}>
          {timeOfDay(when)} · {formatRelativeTime(when)}
        </time>
        {kind ? <span>{kind}</span> : null}
        {channel ? <span>{channel}</span> : null}
        {repeatText(alert) ? <span>{repeatText(alert)}</span> : null}
        {alert.status && alert.status !== "new" ? <b>{INCIDENT_STATUS_LABEL[alert.status]}</b> : null}
        {outcome ? (
          <span className="adm-td-outcome" data-outcome={outcome}>
            {OUTCOME_LABEL[outcome]}
          </span>
        ) : null}
        {seen ? <span>Visto em {formatDateTime(alert.seen_at)}</span> : null}
      </p>

      {explanation?.what ? <p className="adm-td-what">{explanation.what}</p> : null}
      {!explanation?.what && view?.summary ? <p className="adm-td-what">{view.summary}</p> : null}
      {chips.length > 0 ? (
        <p className="adm-td-chips">
          {chips.map((chip) => (
            <span key={chip.text} data-tone={chip.tone}>
              {chip.text}
            </span>
          ))}
        </p>
      ) : null}

      {todo.length > 0 && !closed ? (
        <section className="adm-td-todo" data-urgent={alert.severity === "high" ? "true" : undefined}>
          <h3>O que fazer</h3>
          {todo.map((text) => (
            <p key={text}>{text}</p>
          ))}
        </section>
      ) : null}

      {rows.length > 0 ? (
        <section className="adm-td-sec">
          <h3>Detalhes</h3>
          <dl className="adm-td-rows">
            {rows.map((row) => (
              <div key={row.label} data-wide={row.wide ? "true" : undefined}>
                <dt>{row.label}</dt>
                <dd className={`${row.mono ? "adm-sec-mono" : ""}${row.pre ? " adm-sec-details-reason" : ""}`.trim() || undefined}>{row.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      {whoLine.length > 0 || others > 0 ? (
        <section className="adm-td-sec">
          <h3>Quem</h3>
          {whoLine.length > 0 ? <p className="adm-sec-mono">{whoLine.join(" · ")}</p> : null}
          {others > 0 ? <p>{others === 1 ? "1 outro incidente" : `${formatInt(others)} outros incidentes`} do mesmo autor nos últimos 30 dias.</p> : null}
        </section>
      ) : null}

      {routes.length > 0 || statuses.length > 0 ? (
        <section className="adm-td-sec">
          <h3>Como</h3>
          {routes.length > 0 ? (
            <ul className="adm-sec-routes" aria-label="Rotas mais chamadas">
              {routes.map((hit, index) => (
                <li key={`${index}-${hit.route}`}>
                  <code>{hit.route}</code>
                  <span>{formatInt(routeCount(hit))}×</span>
                </li>
              ))}
            </ul>
          ) : null}
          {statuses.length > 0 ? (
            <p className="adm-td-chips" aria-label="Por status">
              {statuses.map(([code, count]) => (
                <span key={code}>
                  {code} · {formatInt(count)}×
                </span>
              ))}
            </p>
          ) : null}
        </section>
      ) : null}

      {alert.note ? <p className="adm-td-note">“{alert.note}”</p> : null}

      <div className="adm-td-actions">
        {isIncident && !closed ? (
          <button type="button" className="adm-td-primary" onClick={() => setChanging("resolved")}>
            <I n="check" cls="sm" />
            Resolver
          </button>
        ) : null}
        {!seen ? (
          <button type="button" className="adm-td-ghost" onClick={() => onMarkSeen(alert)}>
            Marcar como visto
          </button>
        ) : null}
        {isIncident ? (
          <button type="button" className="adm-td-ghost" onClick={() => setChanging("any")}>
            Mudar status
          </button>
        ) : null}
        {view?.action ? (
          <button type="button" className="adm-td-ghost" onClick={() => void navigate({ to: view.action!.to, search: view.action!.search } as never)}>
            {view.action.label}
          </button>
        ) : null}
        {alert.watchlist_id ? (
          <button type="button" className="adm-td-ghost" onClick={() => setActivity({ id: alert.watchlist_id as number, email: user?.email ?? "Conta vigiada" })}>
            Ver atividade
          </button>
        ) : null}
        {user ? (
          <button type="button" className="adm-td-ghost" onClick={() => void navigate({ to: "/admin/users/$userId", params: { userId: String(user.id) } } as never)}>
            Ver conta
          </button>
        ) : null}
        {links.map((link, index) => (
          <button key={`${index}-${link.label}`} type="button" className="adm-td-ghost" onClick={() => openLink(link)}>
            {link.label}
          </button>
        ))}
      </div>

      {changing ? <StatusDialog alert={alert} initial={changing === "resolved" ? "resolved" : undefined} onClose={() => setChanging(null)} /> : null}
      {activity ? <WatchActivityDrawer watch={activity} onClose={() => setActivity(null)} /> : null}
    </article>
  );
}

/** Avisa quando não há nada escolhido (lista vazia no filtro atual). */
export function AlertDetailEmpty() {
  return (
    <div className="adm-td adm-td-empty">
      <I n="shield" />
      <p>Escolha um alerta na lista para ver o que aconteceu e o que fazer.</p>
    </div>
  );
}

